// /removal: take a Custom Passive build and add the selected removals to the same VPK.
// Layout mirrors the Shop: the left panel sits where the Shop's build panel sits (same grid),
// so the SHOP · REMOVAL switch is in the same place on both pages. Styles: src/styles/removal.css.
import { useEffect, useRef, useState } from 'preact/hooks';
import { describeAge, loadLastBuild } from '../lib/buildHandoff.js';
import { downloadBytes } from '../lib/download.js';
import { abilitiesEditsFor, buildRemovalFiles, describeFilePaths, mergeIntoCustomPassiveVpk, patchAbilitiesInFiles, REMOVAL_EDITS, REMOVAL_ID_ALIASES } from '../lib/removalEdits.js';
import { loadRemovalSelection, saveRemovalSelection } from '../lib/removalSelection.js';
import { readVpk } from '../lib/vpkReader.js';
import PageSwitch from './PageSwitch.jsx';
import CatalogSupportFooter from './SupportFooter.jsx';
import TemplateGate, { isWebCheckBusy } from './TemplateGate.jsx';
import { REQUIRED_GAMEBANANA_TEMPLATE } from '../lib/presetTemplates.js';
import { isRequiredTemplateSha256, loadStoredTemplateVerification, storeTemplateVerification } from '../lib/templateVerification.js';
import { WEB_VERSION, fetchDeployedWebVersion, formatBatch, isNewerWebVersion } from '../lib/webVersion.js';

const KNOWN_IDS = new Set(REMOVAL_EDITS.map((edit) => edit.id));
// "Removals only" (no passive filter): its own VPK number so it never replaces a filter's pak03-pak05.
const REMOVALS_ONLY = Object.freeze({ archiveName: `removal_trooper_effects_${WEB_VERSION.batch}.7z`, memberName: 'pak06_dir.vpk' });

// No Shop build yet, template verified: Removal builds abilities.vdata_c itself from the Shop's saved picks
// on the Shop's saved preset (its template carries that preset's behavior). Without saved picks it warns, uses
// the Passive Only defaults and offers "Removals only".
async function createAutoSource() {
  const { loadShopPicks } = await import('../lib/shopBuild.js');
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

async function sha256Hex(bytes) {
  const digest = await globalThis.crypto?.subtle?.digest('SHA-256', bytes);
  if (!digest) throw new Error('SHA-256 verification is unavailable in this browser');
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// The Shop's "Template required" gate, without its preset rows: a direct visit needs the same
// verified template, and a verification from either page counts for 12 hours on both.
function useTemplateGate() {
  const [open, setOpen] = useState(() => !loadStoredTemplateVerification());
  const [webCheck, setWebCheck] = useState({ status: 'idle', error: '' });
  const [status, setStatus] = useState(`Template required. Upload ${REQUIRED_GAMEBANANA_TEMPLATE.fileName} to continue.`);
  const actionSeq = useRef(0);

  async function checkWebVersion() {
    setWebCheck({ status: 'checking', error: '' });
    try {
      const deployed = await fetchDeployedWebVersion();
      const isNewer = isNewerWebVersion(WEB_VERSION, deployed);
      setWebCheck({ status: isNewer ? 'outdated' : 'current', error: '' });
      return isNewer ? deployed : null;
    } catch (error) {
      const reason = error?.message || String(error);
      setWebCheck({ status: 'error', error: reason });
      throw new Error(reason.startsWith('Version check') ? reason : `Version check failed: ${reason}`);
    }
  }

  async function onTemplateFile(file) {
    if (!file) return;
    const seq = ++actionSeq.current;
    setStatus(`Checking ${file.name || 'template'} SHA-256...`);
    try {
      const hash = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
      if (seq !== actionSeq.current) return;
      if (isRequiredTemplateSha256(hash)) {
        storeTemplateVerification();
        setOpen(false);
        return;
      }
      const mismatch = `SHA-256 of ${file.name || 'this archive'} does not match ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}.`;
      // A template that fails the check is often newer than a cached page, so look for an update.
      setStatus(`${mismatch} Checking for a newer web version...`);
      const deployed = await checkWebVersion();
      if (seq !== actionSeq.current) return;
      setStatus(deployed
        ? `${mismatch} A newer web version (batch ${formatBatch(deployed.batch)}) is live; press Update to load it, then link the template again.`
        : `${mismatch} This page is current; download ${REQUIRED_GAMEBANANA_TEMPLATE.fileName} from GameBanana.`);
    } catch (error) {
      if (seq === actionSeq.current) setStatus(error?.message || String(error));
    }
  }

  async function onRefresh() {
    if (isWebCheckBusy(webCheck)) return;
    const seq = ++actionSeq.current;
    if (webCheck.status === 'outdated') {
      setWebCheck({ status: 'reloading', error: '' });
      window.location.reload();
      return;
    }
    setStatus('Checking for a newer web version...');
    try {
      const deployed = await checkWebVersion();
      if (seq !== actionSeq.current) return;
      if (deployed) {
        setWebCheck({ status: 'reloading', error: '' });
        setStatus(`Newer web version found (batch ${formatBatch(deployed.batch)}, build ${deployed.commit}). Reloading.`);
        window.location.reload();
        return;
      }
      setOpen(!loadStoredTemplateVerification());
      setStatus(`Web version is up to date (batch ${formatBatch(WEB_VERSION.batch)}). Upload ${REQUIRED_GAMEBANANA_TEMPLATE.fileName} to continue.`);
    } catch (error) {
      if (seq === actionSeq.current) setStatus(error?.message || String(error));
    }
  }

  return { open, webCheck, status, onTemplateFile, onRefresh };
}

function buildBlocker(source, selected, busy) {
  if (busy) return 'Building...';
  if (!source) return 'Add your build first.';
  if (selected.size === 0) return 'Pick at least one removal.';
  return null;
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

// "The Walker's" / "The Walker's and the Patron's": whose gun an abilities edit covers, for the status line.
const GUN_OWNERS = Object.freeze({ citadel_weapon_bosstier2_set: "the Walker's", citadel_weapon_bosstier3_set: "the Patron's" });
function gunOwners(abilityEdits) {
  const owners = abilityEdits.map((edit) => GUN_OWNERS[edit.record] || 'Some');
  const text = owners.length > 1 ? `${owners.slice(0, -1).join(', ')} and ${owners.at(-1)}` : owners[0];
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function RemovalPage() {
  const [source, setSource] = useState(null);
  const [lookedUp, setLookedUp] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [status, setStatus] = useState({ tone: 'quiet', text: 'Your files stay in this browser.' });
  const [busy, setBusy] = useState(false);
  const [autoMode, setAutoMode] = useState('filter');
  const gate = useTemplateGate();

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
    let cancelled = false;
    loadLastBuild().then((record) => {
      if (cancelled) return;
      const handoff = record && sourceFromHandoff(record);
      if (handoff) setSource((current) => current || handoff);
      setLookedUp(true);
    });
    return () => { cancelled = true; };
  }, []);

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveRemovalSelection(next);
      return next;
    });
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
    if (buildBlocker(source, selected, busy)) return;
    setBusy(true);
    try {
      setStatus({ tone: 'quiet', text: 'Applying removals...' });
      const [{ compressSource2Resource }, { writeVpk }, { writeSevenZipArchive }] = await Promise.all([
        import('../lib/source2ResourceCompression.js'),
        import('../lib/vpkWriter.js'),
        import('../lib/archiveWriter.js')
      ]);
      const built = await buildRemovalFiles([...selected]);
      // Override particles are stock compiled files already; only npc_units.vdata_c needs compressing.
      const files = await Promise.all(built.map(async (file) => ({ path: file.path, bytes: file.compiled ? file.bytes : await compressSource2Resource(file.bytes) })));
      const abilityEdits = abilitiesEditsFor([...selected]);
      if (source.origin === 'auto') {
        await buildAutomatic({ files, abilityEdits, writeVpk, writeSevenZipArchive });
        return;
      }
      // Effects set in abilities.vdata_c (the Walker's gun) are blanked in the user's own copy, which then replaces it.
      if (abilityEdits.length > 0) {
        const { readVpk } = await import('../lib/vpkReader.js');
        files.push(await patchAbilitiesInFiles(readVpk(source.vpkBytes), abilityEdits));
      }
      const merged = mergeIntoCustomPassiveVpk({ vpkBytes: source.vpkBytes, files });
      const pak = writeVpk(merged.files);
      // Keep the Shop's file name so the result drops in where the original went.
      const outputFileName = source.fileName;
      const outputBytes = source.archiveName
        ? await writeSevenZipArchive({ archiveFileName: outputFileName, memberFileName: source.memberName, memberBytes: pak })
        : pak;
      downloadBytes(outputFileName, outputBytes);
      const added = files.map((file) => file.path).filter((filePath) => !merged.replaced.includes(filePath));
      const changes = [added.length && `adds ${describeFilePaths(added)}`, merged.replaced.length && `replaces ${describeFilePaths(merged.replaced)}`].filter(Boolean).join(' and ');
      const kept = merged.keptPaths.length > 0 ? ` keeps ${describeFilePaths(merged.keptPaths)} and` : '';
      const placement = source.archiveName ? `Extract ${source.memberName} into addons.` : 'Put it in addons.';
      setStatus({ tone: 'done', text: `Built ${outputFileName}: ${source.memberName}${kept} ${changes} (${outputBytes.byteLength.toLocaleString()} bytes). ${placement}` });
    } catch (error) {
      setStatus({ tone: 'error', text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  }

  // The automatic build: the Shop's abilities.vdata_c for the saved picks plus the removals, or the removals only.
  async function buildAutomatic({ files, abilityEdits, writeVpk, writeSevenZipArchive }) {
    const removalsOnly = autoMode === 'removalsOnly' && !source.picks.saved;
    let vpkFiles = files;
    if (!removalsOnly) {
      setStatus({ tone: 'quiet', text: `Building ${source.presetLabel} with ${source.picks.ids.length} items...` });
      const { buildShopAbilitiesFiles } = await import('../lib/shopBuild.js');
      const shopFiles = await buildShopAbilitiesFiles(source.picks.ids, source.preset);
      if (abilityEdits.length > 0) {
        const patched = await patchAbilitiesInFiles(shopFiles, abilityEdits);
        vpkFiles = [...shopFiles.map((file) => (file.path === patched.path ? patched : file)), ...files];
      } else {
        vpkFiles = [...shopFiles, ...files];
      }
    }
    const archiveName = removalsOnly ? REMOVALS_ONLY.archiveName : source.archiveName;
    const memberName = removalsOnly ? REMOVALS_ONLY.memberName : source.memberName;
    const archive = await writeSevenZipArchive({ archiveFileName: archiveName, memberFileName: memberName, memberBytes: writeVpk(vpkFiles) });
    downloadBytes(archiveName, archive);
    const contents = removalsOnly
      ? `${describeFilePaths(files.map((file) => file.path))} only, no passive filter`
      : `the ${source.presetLabel} filter (${source.picks.ids.length} items) and ${describeFilePaths(files.map((file) => file.path))}`;
    // Without the filter there is no abilities.vdata_c to edit, and shipping a stock one would replace the user's filter.
    const skipped = removalsOnly && abilityEdits.length > 0 ? ` ${gunOwners(abilityEdits)} gun effects need the passive filter, so this download leaves them out.` : '';
    setStatus({ tone: 'done', text: `Built ${archiveName}: ${memberName} with ${contents} (${archive.byteLength.toLocaleString()} bytes). Extract ${memberName} into addons.${skipped}` });
  }

  const blocker = buildBlocker(source, selected, busy);
  const pickedEdits = REMOVAL_EDITS.filter((edit) => selected.has(edit.id));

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

        <div class="rmAction">
          <span class="rmPicked"><b>{selected.size}</b> removal{selected.size === 1 ? '' : 's'} picked</span>
          <button data-testid="removal-build" class="rmBuild" type="button" disabled={Boolean(blocker)} onClick={onBuild}>Build &amp; download</button>
          <span class="rmWhy">{blocker && !busy ? blocker : ''}</span>
        </div>
        <p data-testid="removal-status" role="status" class={`rmStatus is-${status.tone}`}>
          {status.tone === 'done' && <b class="rmDone">Done</b>}
          {status.text}
        </p>
        <p class="rmCredits">Unofficial. Not affiliated with Valve. Files stay in this browser.</p>
      </aside>

      <main class="rmMain">
        <div class="rmMainHead">
          <h2 class="rmSectionTitle" id="rm-edits-title">Removals</h2>
          <span class="rmScope">{selected.size} of {REMOVAL_EDITS.length} picked</span>
        </div>
        <div class="rmGrid">
          {REMOVAL_EDITS.map((edit) => {
            const isOn = selected.has(edit.id);
            return (
              <button
                type="button"
                key={edit.id}
                class={`rmEdit${isOn ? ' is-on' : ''}`}
                data-testid={`removal-edit-${edit.id}`}
                aria-pressed={isOn}
                onClick={() => toggle(edit.id)}
              >
                <span class="rmEditArt" aria-hidden="true">
                  <img src={`${import.meta.env.BASE_URL}${edit.icon}`} alt="" width="128" height="128" />
                </span>
                <span class="rmEditText">
                  <span class="rmEditHead">
                    <span class="rmEditTitle">{edit.title}</span>
                    <span class="rmEditMark">{isOn ? 'Picked' : 'Pick'}</span>
                  </span>
                  <span class="rmEditSummary">{edit.summary}</span>
                  <span class="rmEditScope">{edit.scope}</span>
                </span>
              </button>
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
                  {edit.changes.map((change) => <li key={change.label}><b>{change.label}.</b> {change.text}</li>)}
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
