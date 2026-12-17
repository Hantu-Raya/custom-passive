// /removal: take a Custom Passive build and add the selected removals to the same VPK.
// Layout mirrors the Shop: the left panel sits where the Shop's build panel sits (same grid),
// so the SHOP · REMOVAL switch is in the same place on both pages. Styles: src/styles/removal.css.
import { useEffect, useRef, useState } from 'preact/hooks';
import { describeAge, forgetGameFolder, loadGameFolder, loadLastBuild, saveGameFolder } from '../lib/buildHandoff.js';
import { sha256Hex } from '../lib/bytes.js';
import { downloadBytes } from '../lib/download.js';
import { blocksWithOwnGame, cardGameFiles, gameAvailabilityOnce, useDownloadFreshness, useGameAvailability } from '../lib/gameStatus.js';
import { ABILITIES_TARGET, BUILD_INFO_PATH, buildInfoFile, downloadRecord, downloadTargets, freshnessText, parseBuildInfoTargets, readmeMember, saveLastDownload, withGameBuild } from '../lib/downloadInfo.js';
import { ABILITIES_PATH, abilitiesEditsFor, bulletTrailText, buildRemovalFiles, describeFilePaths, DORMANT_REMOVALS, dormantPicksText, keptHeroesWithBlankTrailIn, mergeIntoCustomPassiveVpk, patchAbilitiesInFiles, releasedHeroes, REMOVAL_EDITS, REMOVAL_ID_ALIASES } from '../lib/removalEdits.js';
import { loadKeptHeroes, loadRemovalSelection, saveKeptHeroes, saveRemovalSelection } from '../lib/removalSelection.js';
import { readVpk } from '../lib/vpkReader.js';
import PageSwitch from './PageSwitch.jsx';
import CatalogSupportFooter from './SupportFooter.jsx';
import TemplateGate from './TemplateGate.jsx';
import { REQUIRED_GAMEBANANA_TEMPLATE } from '../lib/presetTemplates.js';
import { loadShopPicks } from '../lib/shopStorage.js';
import { isRequiredTemplateSha256, loadStoredTemplateVerification, storeTemplateVerification } from '../lib/templateVerification.js';
import { WEB_VERSION, fetchDeployedWebVersion, formatBatch, isNewerWebVersion } from '../lib/webVersion.js';
import { createTemplateGateFlow } from '../lib/templateGateFlow.js';

const KNOWN_IDS = new Set(REMOVAL_EDITS.map((edit) => edit.id));
const HEROES = releasedHeroes();
const HERO_IDS = new Set(HEROES.map((hero) => hero.id));
const TRAIL_GONE_NOTE = 'This build already has Bullet trails removed, so Kept heroes need a fresh Shop build.';
const CARD_IDS = [...KNOWN_IDS];
const DORMANT_IDS = new Set(DORMANT_REMOVALS.map((card) => card.id));
const NPC_UNITS_PATH = REMOVAL_EDITS.find((edit) => edit.target)?.target.vpkPath;

// A download built from the player's own files records their CRCs, not the site's: npc_units for the unit cards,
// and (folder pick) the clips, materials and empty particle the picked cards ship.
function withOwnFiles(targets, pickedCards, own) {
  if (!own) return { targets, ownFiles: [] };
  const shipped = new Set(pickedCards.flatMap(cardGameFiles));
  const mine = Object.entries(own.files || {}).filter(([filePath]) => shipped.has(filePath) && filePath in targets);
  const npc = pickedCards.some((card) => card.target) ? [[NPC_UNITS_PATH, own.crc]] : [];
  const entries = [...npc, ...mine.map(([filePath, file]) => [filePath, file.crc])];
  return { targets: { ...targets, ...Object.fromEntries(entries) }, ownFiles: entries.map(([filePath]) => filePath) };
}
// "Removals only" (no passive filter): its own VPK number so it never replaces a filter's pak03-pak05.
const REMOVALS_ONLY = Object.freeze({ archiveName: withGameBuild(`removal_trooper_effects_${WEB_VERSION.batch}.7z`), memberName: 'pak06_dir.vpk' });
const withoutInfo = (paths) => paths.filter((filePath) => filePath !== BUILD_INFO_PATH);

// No Shop build yet, template verified: Removal builds abilities.vdata_c itself from the Shop's saved picks
// on the Shop's saved preset (its template carries that preset's behavior). Without saved picks it warns, uses
// the Passive Only defaults and offers "Removals only".
async function createAutoSource() {
  const picks = loadShopPicks();
  const { preset } = picks;
  return {
    origin: 'auto',
    picks,
    preset,
    presetLabel: preset.label,
    archiveName: preset.archiveOutputFileName,
    fileName: preset.archiveOutputFileName,
    memberName: preset.outputFileName
  };
}

function vpkPaths(vpkBytes) {
  return readVpk(vpkBytes).map((entry) => entry.path);
}

function hasAbilities(paths) {
  return paths.some((filePath) => filePath.toLowerCase() === 'scripts/abilities.vdata_c');
}

async function readUpload(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.name.toLowerCase().endsWith('.vpk')) return { archiveName: null, memberName: file.name, vpkBytes: bytes };
  const { extractArchiveVpks } = await import('../lib/archiveExtractor.js');
  const vpks = (await extractArchiveVpks(bytes, file.name)).filter((vpk) => {
    try { return hasAbilities(vpkPaths(vpk.bytes)); } catch { return false; }
  });
  if (vpks.length === 0) throw new Error(`${file.name} has no VPK with scripts/abilities.vdata_c`);
  if (vpks.length > 1) throw new Error(`${file.name} has ${vpks.length} Custom Passive VPKs (${vpks.map((vpk) => vpk.name).join(', ')}); upload one`);
  return { archiveName: file.name, memberName: vpks[0].name, vpkBytes: vpks[0].bytes };
}

// A saved Shop build becomes the same source shape as an uploaded .7z.
function sourceFromHandoff(record) {
  const paths = vpkPaths(record.vpkBytes);
  if (!hasAbilities(paths)) return null;
  return {
    origin: 'shop',
    archiveName: record.archiveFileName,
    fileName: record.archiveFileName,
    memberName: record.memberFileName,
    vpkBytes: record.vpkBytes,
    paths,
    presetLabel: record.presetLabel,
    selectedCount: record.selectedCount,
    builtAt: record.builtAt
  };
}

// The Shop's "Template required" gate, without its preset rows: a direct visit needs the same
// verified template, and a verification from either page counts for 12 hours on both.
function useTemplateGate() {
  const [flow] = useState(() => createTemplateGateFlow({
    requiredFileName: REQUIRED_GAMEBANANA_TEMPLATE.fileName,
    currentVersion: WEB_VERSION,
    sha256Hex,
    isRequiredSha256: isRequiredTemplateSha256,
    fetchDeployedWebVersion,
    isNewerWebVersion,
    storeVerification: storeTemplateVerification,
    hasVerification: loadStoredTemplateVerification,
    reload: () => window.location.reload(),
    formatBatch,
    onChange: (next) => setGate(next)
  }));
  const [gate, setGate] = useState(flow.getState);
  return { ...gate, onTemplateFile: flow.onTemplateFile, onRefresh: flow.onRefresh };
}

// Optional: the unit cards built from the player's own game files instead of the site's copy.
function OwnGameFiles({ step, own, message, folderPick, savedFolder, onFolder, onReuseFolder, onTwoFiles, onDirectory, onArchive, onClear }) {
  const mismatched = own ? REMOVAL_EDITS.filter((edit) => (edit.target && own.units[edit.unit] !== true) || cardGameFiles(edit).some((file) => own.failed && file in own.failed)) : [];
  return (
    <section class="rmBlock rmOwn" aria-labelledby="rm-own-title" data-testid="own-game">
      <h2 class="rmBlockTitle" id="rm-own-title">Your game files <span class="rmOptional">Optional</span></h2>
      {own ? (
        <>
          <p class="rmOwnText" data-testid="own-game-state">
            {own.fromFolder
              ? 'Removals are built from the files in your Deadlock folder: unit data, death animations and snow.'
              : `Unit removals are built from your game's unit data (${own.archiveName}).`}
          </p>
          {mismatched.length > 0 && (
            <p class="rmOwnText is-warn" data-testid="own-game-mismatch">Your game changed {mismatched.map((edit) => edit.title).join(', ')} in a way this site does not know yet, so {mismatched.length === 1 ? 'it is' : 'they are'} off until an update.</p>
          )}
          <button type="button" class="rmOwnButton" data-testid="own-game-clear" onClick={onClear}>Stop using them</button>
        </>
      ) : folderPick && !step ? (
        <>
          <p class="rmOwnText" data-testid="own-game-step">
            Build the unit removals from your own game, so they match it even right after a Deadlock update. Pick your <b>Deadlock</b> folder; only the unit data is read. Files stay in this browser.
          </p>
          {savedFolder && <button type="button" class="rmOwnButton" data-testid="own-game-reuse" onClick={onReuseFolder}>Use your Deadlock folder again</button>}
          <button type="button" class="rmOwnButton" data-testid="own-game-folder" onClick={onFolder}>{savedFolder ? 'Pick another folder' : 'Pick your Deadlock folder'}</button>
          <button type="button" class="rmOwnLink" data-testid="own-game-two-files" onClick={onTwoFiles}>or pick the two files</button>
        </>
      ) : (
        <>
          <p class="rmOwnText" data-testid="own-game-step">
            {step
              ? <>Now pick <b>{step.archiveName}</b> from the same folder. Only the unit data is read from it.</>
              : <>Build the unit removals from your own game, so they match it even right after a Deadlock update. Pick <b>pak01_dir.vpk</b> from <b>Deadlock\game\citadel</b>. Files stay in this browser.</>}
          </p>
          <label class="rmOwnButton">
            <input type="file" accept=".vpk" data-testid={step ? 'own-game-archive' : 'own-game-dir'} onChange={(event) => { const file = event.currentTarget.files[0]; event.currentTarget.value = ''; (step ? onArchive : onDirectory)(file); }} />
            {step ? `Pick ${step.archiveName}` : 'Pick pak01_dir.vpk'}
          </label>
          {step && <button type="button" class="rmOwnLink" onClick={onClear}>Start over</button>}
        </>
      )}
      {message && <p class="rmOwnText is-error" data-testid="own-game-error" role="alert">{message}</p>}
    </section>
  );
}

function buildBlocker(source, selected, busy, blocked = {}) {
  if (busy) return 'Building...';
  if (!source) return 'Add your build first.';
  if (selected.size === 0) return 'Pick at least one removal.';
  if ([...selected].every((id) => blocked[id])) return 'The removals you picked are off for now.';
  return null;
}

function removalsOnlyBuild(source, autoMode) {
  return source?.origin === 'auto' && autoMode === 'removalsOnly' && !source.picks.saved;
}

function AutoSourceBody({ source, autoMode, onAutoMode }) {
  const removalsOnly = autoMode === 'removalsOnly';
  const count = source.picks.ids.length;
  return (
    <>
      <span class="rmSourceLabel">{source.picks.saved ? 'Built from your Shop picks' : 'No Shop build yet'}</span>
      <span class="rmSourceName rmMono">{removalsOnly ? REMOVALS_ONLY.archiveName : source.fileName}</span>
      <span class="rmSourceMeta">
        {removalsOnly ? 'Removals only, no passive filter' : `${source.presetLabel} · ${count} item${count === 1 ? '' : 's'} · builds when you download`}
      </span>
      {!source.picks.saved && (
        <div class="rmWarn" data-testid="removal-auto-warning">
          <p>You haven't picked items in the Shop. {removalsOnly ? 'This download has no passive filter.' : `This build includes the ${source.presetLabel} filter (${count} items).`}</p>
          <div class="rmSeg" role="radiogroup" aria-label="Passive filter">
            <button type="button" role="radio" aria-checked={!removalsOnly} class={`rmSegCell${removalsOnly ? '' : ' is-on'}`} data-testid="removal-auto-filter" onClick={() => onAutoMode('filter')}>With passive filter</button>
            <button type="button" role="radio" aria-checked={removalsOnly} class={`rmSegCell${removalsOnly ? ' is-on' : ''}`} data-testid="removal-auto-removals-only" onClick={() => onAutoMode('removalsOnly')}>Removals only</button>
          </div>
        </div>
      )}
    </>
  );
}

function BuildSource({ source, lookedUp, onFile, onDrop, autoMode, onAutoMode }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);
  const dropProps = {
    onDragOver: (event) => { event.preventDefault(); setDragging(true); },
    onDragLeave: () => setDragging(false),
    onDrop: (event) => { event.preventDefault(); setDragging(false); onDrop(event.dataTransfer?.files?.[0]); }
  };
  const fileInput = (
    <input ref={inputRef} data-testid="removal-file" class="rmFileInput" type="file" accept=".7z,.vpk,application/x-7z-compressed" onChange={(event) => onFile(event.currentTarget.files?.[0])} />
  );

  if (source) {
    return (
      <div class={`rmSource${dragging ? ' is-dragging' : ''}`} data-testid="removal-source" data-origin={source.origin} {...dropProps}>
        {source.origin === 'auto' ? <AutoSourceBody source={source} autoMode={autoMode} onAutoMode={onAutoMode} /> : (
          <>
            <span class="rmSourceLabel">{source.origin === 'shop' ? 'Your last Shop build' : 'Your file'}</span>
            <span class="rmSourceName rmMono">{source.fileName}</span>
            <span class="rmSourceMeta">
              {source.origin === 'shop'
                ? `${source.presetLabel} · ${source.selectedCount} items · ${describeAge(source.builtAt)}`
                : source.archiveName ? source.memberName : 'VPK'}
            </span>
          </>
        )}
        <label class="rmSwap">
          {fileInput}
          <span data-testid="removal-use-another">Use another build</span>
        </label>
      </div>
    );
  }

  return (
    <label class={`rmDrop${dragging ? ' is-dragging' : ''}`} {...dropProps}>
      {fileInput}
      <span class="rmDropName">Choose your build</span>
      <span class="rmDropMeta">{lookedUp ? 'or drop it here. Builds you make on the Shop page show up here.' : 'or drop it here'}</span>
    </label>
  );
}

// "The Walker's gun" / "The Walker's gun and hero gun, melee and zipline": whose abilities.vdata_c effects the picked
// cards cover, for the status line.
function abilitiesOwners(edits) {
  const owners = edits.filter((edit) => edit.abilities.length > 0).map((edit) => edit.abilitiesLabel || 'some');
  const text = owners.length > 1 ? `${owners.slice(0, -1).join(', ')} and ${owners.at(-1)}` : owners[0] || 'some';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function RemovalPage() {
  const [source, setSource] = useState(null);
  const [lookedUp, setLookedUp] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  // Kept heroes (unticked in the Hero list) keep their Bullet trail when the Hero effects card is picked.
  const [keptHeroes, setKeptHeroes] = useState(() => new Set());
  const [heroListOpen, setHeroListOpen] = useState(false);
  // Heroes whose Bullet trail is already blank in the build being patched (read from its abilities file).
  const [trailGone, setTrailGone] = useState(() => new Set());
  const [dormantPicks, setDormantPicks] = useState([]);
  const [status, setStatus] = useState({ tone: 'quiet', text: 'Your files stay in this browser.' });
  const [busy, setBusy] = useState(false);
  const [autoMode, setAutoMode] = useState('filter');
  const gate = useTemplateGate();
  const availability = useGameAvailability(CARD_IDS);
  const freshness = useDownloadFreshness(CARD_IDS);
  // Own-game mode: npc_units.vdata_c from the player's pak01 (src/lib/ownGame.js). `ownStep`: the directory read,
  // waiting for the archive; `own`: the checked file.
  const [ownStep, setOwnStep] = useState(null);
  const [own, setOwn] = useState(null);
  const [ownMessage, setOwnMessage] = useState(null);
  // Chromium: the Deadlock folder, picked once; `savedFolder` is one kept from an earlier visit.
  const [folderPick] = useState(() => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function');
  const [savedFolder, setSavedFolder] = useState(null);
  const [twoFiles, setTwoFiles] = useState(false);
  const blocked = blocksWithOwnGame(availability, REMOVAL_EDITS, own, { folderPick });

  // Once the handoff lookup found no Shop build and the template is verified, start from the automatic build.
  useEffect(() => {
    if (!lookedUp || gate.open || source) return undefined;
    let cancelled = false;
    createAutoSource().then((auto) => {
      if (!cancelled) setSource((current) => current || auto);
    }).catch((error) => {
      if (!cancelled) setStatus({ tone: 'error', text: error?.message || String(error) });
    });
    return () => { cancelled = true; };
  }, [lookedUp, gate.open, source]);

  useEffect(() => {
    setSelected(new Set(loadRemovalSelection(KNOWN_IDS, REMOVAL_ID_ALIASES)));
    setDormantPicks(loadRemovalSelection(DORMANT_IDS, REMOVAL_ID_ALIASES));
    setKeptHeroes(new Set(loadKeptHeroes(HERO_IDS)));
    let cancelled = false;
    loadLastBuild().then((record) => {
      if (cancelled) return;
      const handoff = record && sourceFromHandoff(record);
      if (handoff) setSource((current) => current || handoff);
      setLookedUp(true);
    });
    return () => { cancelled = true; };
  }, []);

  // A build patched with Hero effects before cannot give a Kept hero its trail back; read that from the bytes.
  useEffect(() => {
    setTrailGone(new Set());
    if (!source || source.origin === 'auto' || !source.vpkBytes) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const file = readVpk(source.vpkBytes).find((entry) => entry.path.replace(/\\/g, '/') === ABILITIES_PATH);
        if (!file) return;
        const gone = await keptHeroesWithBlankTrailIn(file.bytes, [...HERO_IDS]);
        if (!cancelled) setTrailGone(new Set(gone));
      } catch {
        // An unreadable build is reported when it is built.
      }
    })();
    return () => { cancelled = true; };
  }, [source]);

  function toggle(id) {
    if (blocked[id]) return;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      // Picks of out-of-season cards stay saved for when the season returns.
      saveRemovalSelection([...next, ...dormantPicks]);
      return next;
    });
  }

  // A ticked hero is not kept: the card removes its effects. Unticking keeps its Bullet trail.
  function toggleHero(id) {
    setKeptHeroes((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveKeptHeroes([...next], HERO_IDS);
      return next;
    });
  }

  // ALL clears the Kept heroes, NONE keeps every listed hero; both are saved like a single tick.
  function setAllHeroes(keepAll) {
    const next = new Set(keepAll ? HEROES.map((hero) => hero.id) : []);
    setKeptHeroes(next);
    saveKeptHeroes([...next], HERO_IDS);
  }

  async function takeOwnDirectory(file) {
    if (!file) return;
    setOwnMessage(null);
    try {
      const { readOwnDirectory } = await import('../lib/ownGame.js');
      const step = await readOwnDirectory(file);
      setOwn(null);
      setOwnStep(step);
    } catch (error) {
      setOwnMessage(error?.message || String(error));
    }
  }

  async function takeOwnArchive(file) {
    if (!file || !ownStep) return;
    setOwnMessage(null);
    try {
      const { readOwnNpcUnits } = await import('../lib/ownGame.js');
      setOwn(await readOwnNpcUnits(ownStep, file));
      setOwnStep(null);
    } catch (error) {
      setOwnMessage(error?.message || String(error));
    }
  }

  async function useFolder(handle) {
    setOwnMessage(null);
    try {
      const { readOwnFromFolder } = await import('../lib/ownGame.js');
      const result = await readOwnFromFolder(handle);
      setOwn({ ...result, fromFolder: true });
      setOwnStep(null);
      setSavedFolder(result.folder);
      await saveGameFolder(result.folder);
    } catch (error) {
      setOwnMessage(error?.message || String(error));
    }
  }

  async function pickFolder() {
    let handle;
    try {
      handle = await window.showDirectoryPicker({ id: 'deadlock-game', mode: 'read' });
    } catch (error) {
      if (error?.name !== 'AbortError') setOwnMessage(error?.message || String(error));
      return;
    }
    await useFolder(handle);
  }

  // A folder kept from an earlier visit needs the player's yes again unless the browser kept the permission.
  async function reuseFolder() {
    if (!savedFolder) return;
    const permission = await savedFolder.requestPermission?.({ mode: 'read' }).catch(() => 'denied');
    if (permission && permission !== 'granted') {
      setOwnMessage('The browser did not allow reading the folder. Pick it again.');
      return;
    }
    await useFolder(savedFolder);
  }

  useEffect(() => {
    if (!folderPick) return undefined;
    let cancelled = false;
    loadGameFolder().then(async (handle) => {
      if (cancelled || !handle) return;
      setSavedFolder(handle);
      if ((await handle.queryPermission?.({ mode: 'read' }).catch(() => 'prompt')) === 'granted' && !cancelled) await useFolder(handle);
    });
    return () => { cancelled = true; };
  }, []);

  function clearOwn() {
    setOwn(null);
    setOwnStep(null);
    setOwnMessage(null);
    setTwoFiles(false);
    if (savedFolder) {
      setSavedFolder(null);
      forgetGameFolder();
    }
  }

  async function takeFile(file) {
    if (!file) return;
    setStatus({ tone: 'quiet', text: `Reading ${file.name}...` });
    try {
      const upload = await readUpload(file);
      const paths = vpkPaths(upload.vpkBytes);
      setSource({ ...upload, origin: 'file', fileName: file.name, paths });
      setStatus({ tone: 'quiet', text: `Loaded ${upload.memberName} (${paths.length} file${paths.length === 1 ? '' : 's'}).` });
    } catch (error) {
      setStatus({ tone: 'error', text: error?.message || String(error) });
    }
  }

  async function onBuild() {
    if (buildBlocker(source, selected, busy, blocked)) return;
    setBusy(true);
    try {
      // The build waits for the game check, so a card blocked by it is never built, even if the page was quick.
      const off = blocksWithOwnGame(await gameAvailabilityOnce(CARD_IDS), REMOVAL_EDITS, own, { folderPick });
      const picked = [...selected].filter((id) => !off[id]);
      if (picked.length === 0) throw new Error('The removals you picked are off for now.');
      setStatus({ tone: 'quiet', text: 'Applying removals...' });
      const [{ compressSource2Resource }, { writeVpk }, { writeSevenZipArchive }] = await Promise.all([
        import('../lib/source2ResourceCompression.js'),
        import('../lib/vpkWriter.js'),
        import('../lib/archiveWriter.js')
      ]);
      const built = await buildRemovalFiles(picked, undefined, { ownNpcUnits: own });
      // Override particles are stock compiled files already; only npc_units.vdata_c needs compressing.
      const files = await Promise.all(built.map(async (file) => ({ path: file.path, bytes: file.compiled ? file.bytes : await compressSource2Resource(file.bytes) })));
      const abilityEdits = abilitiesEditsFor(picked, [...keptHeroes]);
      const pickedCards = REMOVAL_EDITS.filter((edit) => picked.includes(edit.id));
      if (source.origin === 'auto') {
        await buildAutomatic({ files, abilityEdits, pickedCards, writeVpk, writeSevenZipArchive });
        return;
      }
      // Effects set in abilities.vdata_c (the Walker's gun) are blanked in the user's own copy, which then replaces it.
      if (abilityEdits.length > 0) {
        const { readVpk } = await import('../lib/vpkReader.js');
        files.push(await patchAbilitiesInFiles(readVpk(source.vpkBytes), abilityEdits));
      }
      // The upload's own build file names the game files its filter came from; keep that, the rest is ours.
      const { readVpk: readUploaded } = await import('../lib/vpkReader.js');
      const uploadedInfo = readUploaded(source.vpkBytes).find((file) => file.path === BUILD_INFO_PATH);
      const uploadedFilter = uploadedInfo ? parseBuildInfoTargets(uploadedInfo.bytes)[ABILITIES_TARGET] : undefined;
      const record = downloadRecord({
        filter: source.presetLabel || 'your own build',
        items: source.selectedCount || 0,
        cards: pickedCards,
        ...withOwnFiles({ ...downloadTargets({ cards: pickedCards }), ...(uploadedFilter ? { [ABILITIES_TARGET]: uploadedFilter } : {}) }, pickedCards, own),
        fileName: source.fileName,
        site: WEB_VERSION.commit,
        batch: WEB_VERSION.batch
      });
      const merged = mergeIntoCustomPassiveVpk({ vpkBytes: source.vpkBytes, files: [...files, buildInfoFile(record)] });
      const pak = writeVpk(merged.files);
      // Keep the Shop's file name so the result drops in where the original went.
      const outputFileName = source.fileName;
      const outputBytes = source.archiveName
        ? await writeSevenZipArchive({ archiveFileName: outputFileName, memberFileName: source.memberName, memberBytes: pak, extraMembers: [readmeMember(record, source.memberName)] })
        : pak;
      downloadBytes(outputFileName, outputBytes);
      saveLastDownload(record);
      const replaced = withoutInfo(merged.replaced);
      const keptPaths = withoutInfo(merged.keptPaths);
      const added = files.map((file) => file.path).filter((filePath) => !merged.replaced.includes(filePath));
      const changes = [added.length && `adds ${describeFilePaths(added)}`, replaced.length && `replaces ${describeFilePaths(replaced)}`].filter(Boolean).join(' and ');
      const kept = keptPaths.length > 0 ? ` keeps ${describeFilePaths(keptPaths)} and` : '';
      const placement = source.archiveName ? `Extract ${source.memberName} into addons.` : 'Put it in addons.';
      setStatus({ tone: 'done', text: `Built ${outputFileName}: ${source.memberName}${kept} ${changes} (${outputBytes.byteLength.toLocaleString()} bytes). ${placement}` });
    } catch (error) {
      setStatus({ tone: 'error', text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  }

  // The automatic build: the Shop's abilities.vdata_c for the saved picks plus the removals, or the removals only.
  async function buildAutomatic({ files, abilityEdits, pickedCards, writeVpk, writeSevenZipArchive }) {
    const removalsOnly = removalsOnlyBuild(source, autoMode);
    let vpkFiles = files;
    if (!removalsOnly) {
      setStatus({ tone: 'quiet', text: `Building ${source.presetLabel} with ${source.picks.ids.length} items...` });
      const { buildShopAbilitiesFiles } = await import('../lib/shopBuild.js');
      // The abilities edits are applied before the single compression.
      const shopFiles = await buildShopAbilitiesFiles(source.picks.ids, source.preset, abilityEdits);
      vpkFiles = [...shopFiles, ...files];
    }
    const archiveName = removalsOnly ? REMOVALS_ONLY.archiveName : source.archiveName;
    const memberName = removalsOnly ? REMOVALS_ONLY.memberName : source.memberName;
    // Removals only: the hero card's abilities edits are left out, so it doesn't depend on that file.
    const cards = removalsOnly ? pickedCards.map((card) => ({ ...card, abilities: [] })) : pickedCards;
    const record = downloadRecord({
      filter: removalsOnly ? null : source.presetLabel,
      items: removalsOnly ? 0 : source.picks.ids.length,
      cards: pickedCards,
      ...withOwnFiles(downloadTargets({ filter: !removalsOnly, cards }), pickedCards, own),
      fileName: archiveName,
      site: WEB_VERSION.commit,
      batch: WEB_VERSION.batch
    });
    const archive = await writeSevenZipArchive({
      archiveFileName: archiveName,
      memberFileName: memberName,
      memberBytes: writeVpk([...vpkFiles, buildInfoFile(record)]),
      extraMembers: [readmeMember(record, memberName)]
    });
    downloadBytes(archiveName, archive);
    saveLastDownload(record);
    const contents = removalsOnly
      ? `${describeFilePaths(files.map((file) => file.path))} only, no passive filter`
      : `the ${source.presetLabel} filter (${source.picks.ids.length} items)${files.length > 0 ? ` and ${describeFilePaths(files.map((file) => file.path))}` : ''}`;
    // Without the filter there is no abilities.vdata_c to edit, and shipping a stock one would replace the user's filter.
    const pickedWithAbilities = REMOVAL_EDITS.filter((edit) => selected.has(edit.id) && !blocked[edit.id] && edit.abilities.length > 0);
    const skipped = removalsOnly && abilityEdits.length > 0 ? ` ${abilitiesOwners(pickedWithAbilities)} effects need the passive filter, so this download leaves them out.` : '';
    setStatus({ tone: 'done', text: `Built ${archiveName}: ${memberName} with ${contents} (${archive.byteLength.toLocaleString()} bytes). Extract ${memberName} into addons.${skipped}` });
  }

  const blocker = buildBlocker(source, selected, busy, blocked);
  const heroTotal = HEROES.length;
  const heroTicked = HEROES.filter((hero) => !keptHeroes.has(hero.id)).length;
  const heroDisabled = removalsOnlyBuild(source, autoMode);
  const trailGoneNote = !heroDisabled && [...keptHeroes].some((id) => trailGone.has(id));
  const pickedCount = [...selected].filter((id) => !blocked[id]).length;
  const pickedEdits = REMOVAL_EDITS.filter((edit) => selected.has(edit.id) && !blocked[edit.id]);

  return (
    <div class="rmShell">
      {gate.open && <TemplateGate onTemplateFile={gate.onTemplateFile} webCheck={gate.webCheck} onRefresh={gate.onRefresh} status={gate.status} />}
      <aside class="rmPanel" aria-label="Removal build">
        <PageSwitch current="removal" />
        <h1 class="rmTitle">Removal</h1>
        <p class="rmDesc">Add removals to a Custom Passive build you already made.</p>

        <section class="rmBlock" aria-labelledby="rm-build-title">
          <h2 class="rmBlockTitle" id="rm-build-title">Your build</h2>
          <BuildSource source={source} lookedUp={lookedUp} onFile={takeFile} onDrop={takeFile} autoMode={autoMode} onAutoMode={setAutoMode} />
        </section>

        <OwnGameFiles
          step={ownStep}
          own={own}
          message={ownMessage}
          folderPick={folderPick && !twoFiles}
          savedFolder={Boolean(savedFolder)}
          onFolder={pickFolder}
          onReuseFolder={reuseFolder}
          onTwoFiles={() => setTwoFiles(true)}
          onDirectory={takeOwnDirectory}
          onArchive={takeOwnArchive}
          onClear={clearOwn}
        />

        <div class="rmAction">
          <span class="rmPicked"><b>{pickedCount}</b> removal{pickedCount === 1 ? '' : 's'} picked</span>
          <button data-testid="removal-build" class="rmBuild" type="button" disabled={Boolean(blocker)} onClick={onBuild}>Build &amp; download</button>
          <span class="rmWhy">{blocker && !busy ? blocker : ''}</span>
        </div>
        {freshnessText(freshness) && (
          <p class="rmFreshness" data-testid="download-freshness">
            {freshnessText(freshness)}
            {freshness.state === 'rebuild' && (
              <button type="button" data-testid="download-rebuild" disabled={Boolean(blocker)} onClick={onBuild}>Rebuild</button>
            )}
          </p>
        )}
        <p data-testid="removal-status" role="status" class={`rmStatus is-${status.tone}`}>
          {status.tone === 'done' && <b class="rmDone">Done</b>}
          {status.text}
        </p>
        <p class="rmCredits">Unofficial. Not affiliated with Valve. Files stay in this browser.</p>
      </aside>

      <main class="rmMain">
        <div class="rmMainHead">
          <h2 class="rmSectionTitle" id="rm-edits-title">Removals</h2>
          <span class="rmScope">{pickedCount} of {REMOVAL_EDITS.length} picked</span>
        </div>
        {availability?.notice && <p class="rmNotice" data-testid="game-status-notice" role="status">{availability.notice}</p>}
        {dormantPicks.length > 0 && (
          <p class="rmNotice" data-testid="dormant-picks">
            {dormantPicksText(DORMANT_REMOVALS.filter((card) => dormantPicks.includes(card.id)).map((card) => card.title))}
          </p>
        )}
        <div class="rmGrid">
          {REMOVAL_EDITS.map((edit) => {
            const off = blocked[edit.id];
            const isOn = selected.has(edit.id) && !off;
            const isHeroCard = edit.id === 'hero-effects';
            const card = (
              <button
                type="button"
                key={edit.id}
                class={`rmEdit${isOn ? ' is-on' : ''}${off ? ' is-off' : ''}`}
                data-testid={`removal-edit-${edit.id}`}
                aria-pressed={isOn}
                aria-disabled={off ? 'true' : undefined}
                onClick={() => toggle(edit.id)}
              >
                <span class="rmEditArt" aria-hidden="true">
                  <img src={`${import.meta.env.BASE_URL}${edit.icon}`} alt="" width="128" height="128" />
                </span>
                <span class="rmEditText">
                  <span class="rmEditHead">
                    <span class="rmEditTitle">{edit.title}</span>
                    <span class="rmEditMark">{off ? 'Off' : isOn ? 'Picked' : 'Pick'}</span>
                  </span>
                  <span class="rmEditSummary">{edit.summary}</span>
                  <span class="rmEditScope">
                    {edit.scope}
                    {isHeroCard && <span class="rmHeroCount" data-testid="removal-hero-count">{`Bullet trail: ${heroTicked} of ${heroTotal} heroes`}</span>}
                  </span>
                  {off && <span class="rmEditOff" data-testid={`removal-off-${edit.id}`}>{off}</span>}
                </span>
              </button>
            );
            if (!isHeroCard) return card;
            return (
              <div class="rmEditGroup" key={edit.id}>
                {card}
                <div class="rmHeroBar">
                  <button
                    type="button"
                    class="rmHeroToggle"
                    data-testid="removal-hero-list-toggle"
                    aria-expanded={heroListOpen}
                    aria-controls="rm-hero-region"
                    onClick={() => setHeroListOpen((open) => !open)}
                  >
                    {heroListOpen ? 'Hide heroes' : 'Choose heroes'}
                  </button>
                  {heroDisabled && <span class="rmHeroNote" id="rm-hero-note" data-testid="removal-hero-note">Bullet trails need a build with the passive filter.</span>}
                  {trailGoneNote && <span class="rmHeroNote" id="rm-hero-trail-note" data-testid="removal-hero-trail-note">{TRAIL_GONE_NOTE}</span>}
                </div>
                {heroListOpen && (
                  <div id="rm-hero-region">
                  <div class="rmHeroHead">
                    <span class="rmHeroHeadText" id="rm-hero-head" data-testid="removal-hero-head">{`BULLET TRAIL · ${heroTicked} OF ${heroTotal} HEROES`}</span>
                    <button type="button" class="rmHeroPill" data-testid="removal-hero-all" aria-label="Remove every hero's Bullet trail" aria-describedby={heroDisabled ? 'rm-hero-note' : undefined} disabled={heroDisabled} onClick={() => setAllHeroes(false)}>ALL</button>
                    <button type="button" class="rmHeroPill" data-testid="removal-hero-none" aria-label="Keep every hero's Bullet trail" aria-describedby={heroDisabled ? 'rm-hero-note' : undefined} disabled={heroDisabled} onClick={() => setAllHeroes(true)}>NONE</button>
                  </div>
                  <ul class={`rmHeroList${heroDisabled ? ' is-disabled' : ''}`} role="group" aria-labelledby="rm-hero-head" aria-describedby={heroDisabled ? 'rm-hero-note' : trailGoneNote ? 'rm-hero-trail-note' : undefined} data-testid="removal-hero-list">
                    {HEROES.map((hero) => {
                      const kept = keptHeroes.has(hero.id);
                      return (
                        <li key={hero.id}>
                          <label class={`rmHero${kept ? ' is-kept' : ' is-on'}`} data-testid={`removal-hero-${hero.id}`}>
                            <input type="checkbox" class="rmHeroBox" checked={!kept} disabled={heroDisabled} onChange={() => toggleHero(hero.id)} />
                            <img class="rmHeroArt" src={`${import.meta.env.BASE_URL}${hero.portrait}`} alt="" width="48" height="48" loading="lazy" />
                            <span class="rmHeroName">{hero.name}</span>
                            {kept && <span class="rmHeroKept">Kept</span>}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <details class="rmDetails">
          <summary>What changes</summary>
          {/* One group per picked card; its title shows once several cards share labels like "Bullet trail". */}
          <div class="rmDetailsList" data-testid="removal-slots">
            {pickedEdits.map((edit) => (
              <section class="rmDetailsGroup" key={edit.id}>
                {pickedEdits.length > 1 && <h3 class="rmDetailsUnit">{edit.title}</h3>}
                <ul>
                  {edit.changes.map((change) => <li key={change.label}><b>{change.label}.</b> {edit.id === 'hero-effects' && change.label === 'Bullet trail' ? bulletTrailText([...keptHeroes]) : change.text}</li>)}
                  {edit.id === 'hero-effects' && trailGoneNote && <li data-testid="removal-trail-gone-note">{TRAIL_GONE_NOTE}</li>}
                </ul>
                <p class="rmDetailsNote">{edit.note}</p>
              </section>
            ))}
          </div>
        </details>
        <CatalogSupportFooter />
      </main>
    </div>
  );
}
