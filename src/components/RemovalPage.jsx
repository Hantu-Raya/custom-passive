// /removal: take a Custom Passive build and add the selected removals to the same VPK.
// Look: the Observer HUD editor (variant B) in the base game's painted language; styles in src/styles/removal.css.
import { useEffect, useState } from 'preact/hooks';
import { downloadBytes } from '../lib/download.js';
import { buildRemovalFiles, mergeIntoCustomPassiveVpk, REMOVAL_EDITS } from '../lib/removalEdits.js';
import { readVpk } from '../lib/vpkReader.js';

const BASE = import.meta.env.BASE_URL;
const SELECTION_KEY = 'custom-passive:removal-edits:v1';
const KNOWN_IDS = new Set(REMOVAL_EDITS.map((edit) => edit.id));

function hasAbilities(vpkBytes) {
  try {
    return readVpk(vpkBytes).some((file) => file.path.toLowerCase() === 'scripts/abilities.vdata_c');
  } catch {
    return false;
  }
}

async function readUpload(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.name.toLowerCase().endsWith('.vpk')) return { archiveName: null, memberName: file.name, vpkBytes: bytes };
  const { extractArchiveVpks } = await import('../lib/archiveExtractor.js');
  const vpks = (await extractArchiveVpks(bytes, file.name)).filter((vpk) => hasAbilities(vpk.bytes));
  if (vpks.length === 0) throw new Error(`${file.name} has no VPK with scripts/abilities.vdata_c`);
  if (vpks.length > 1) throw new Error(`${file.name} has ${vpks.length} Custom Passive VPKs (${vpks.map((vpk) => vpk.name).join(', ')}); upload one`);
  return { archiveName: file.name, memberName: vpks[0].name, vpkBytes: vpks[0].bytes };
}

function loadSelection() {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(SELECTION_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((id) => KNOWN_IDS.has(id)) : [];
  } catch {
    return [];
  }
}

function saveSelection(ids) {
  try {
    globalThis.localStorage?.setItem(SELECTION_KEY, JSON.stringify([...ids].sort()));
  } catch {
    // Selection still works for this visit.
  }
}

function buildBlocker(source, selected, busy) {
  if (busy) return 'Building...';
  if (!source) return 'Add your build first.';
  if (selected.size === 0) return 'Pick at least one removal.';
  return null;
}

export default function RemovalPage() {
  const [source, setSource] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [status, setStatus] = useState({ tone: 'quiet', text: 'Your files stay in this browser.' });
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => setSelected(new Set(loadSelection())), []);

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveSelection(next);
      return next;
    });
  }

  async function takeFile(file) {
    if (!file) return;
    setSource(null);
    setStatus({ tone: 'quiet', text: `Reading ${file.name}...` });
    try {
      const upload = await readUpload(file);
      const paths = readVpk(upload.vpkBytes).map((entry) => entry.path);
      setSource({ ...upload, fileName: file.name, paths });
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
      const files = await Promise.all(built.map(async (file) => ({ path: file.path, bytes: await compressSource2Resource(file.bytes) })));
      const merged = mergeIntoCustomPassiveVpk({ vpkBytes: source.vpkBytes, files });
      const pak = writeVpk(merged.files);
      // Keep the uploaded file name so the result drops in where the original went.
      const outputFileName = source.fileName;
      const outputBytes = source.archiveName
        ? await writeSevenZipArchive({ archiveFileName: outputFileName, memberFileName: source.memberName, memberBytes: pak })
        : pak;
      downloadBytes(outputFileName, outputBytes);
      const added = files.map((file) => file.path).filter((filePath) => !merged.replaced.includes(filePath));
      const changes = [added.length && `adds ${added.join(', ')}`, merged.replaced.length && `replaces ${merged.replaced.join(', ')}`].filter(Boolean).join(' and ');
      const placement = source.archiveName ? `Extract ${source.memberName} into addons.` : 'Put it in addons.';
      setStatus({ tone: 'done', text: `Built ${outputFileName}: ${source.memberName} keeps ${merged.keptPaths.join(', ')} and ${changes} (${outputBytes.byteLength.toLocaleString()} bytes). ${placement}` });
    } catch (error) {
      setStatus({ tone: 'error', text: error?.message || String(error) });
    } finally {
      setBusy(false);
    }
  }

  const blocker = buildBlocker(source, selected, busy);

  return (
    <div class="rmShell">
      <nav class="rmRail" aria-label="Custom Passive">
        <p class="rmKicker">Custom Passive</p>
        <p class="rmRailNote">Always show passive items</p>
        <a class="rmNav" href={BASE}>Shop</a>
        <a class="rmNav is-current" href={`${BASE}removal/`} aria-current="page">Removal</a>
        <p class="rmCredits">Unofficial. Not affiliated with Valve.<b>by Hantu-Raya</b></p>
      </nav>

      <main class="rmContent">
        <h1 class="rmTitle">Removal</h1>
        <p class="rmDesc">Add removals to a Custom Passive build you already made.</p>

        <section class="rmCard" aria-labelledby="rm-build-title">
          <div class="rmHead">
            <h2 class="rmCardTitle" id="rm-build-title">Your build</h2>
            <span class="rmHint">The .7z or .vpk from the Shop page</span>
          </div>
          <label
            class={`rmDrop${dragging ? ' is-dragging' : ''}${source ? ' is-loaded' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); takeFile(event.dataTransfer?.files?.[0]); }}
          >
            <input data-testid="removal-file" class="rmFileInput" type="file" accept=".7z,.vpk,application/x-7z-compressed" onChange={(event) => takeFile(event.currentTarget.files?.[0])} />
            {source ? (
              <span class="rmDropBody" data-testid="removal-source">
                <span class="rmDropName rmMono">{source.fileName}</span>
                <span class="rmDropMeta">
                  {source.archiveName && <span class="rmMono">{source.memberName}</span>}
                  {source.paths.map((entry) => <span class="rmChip rmMono" key={entry}>{entry}</span>)}
                </span>
                <span class="rmPill">Change</span>
              </span>
            ) : (
              <span class="rmDropBody">
                <span class="rmDropName">Choose your build</span>
                <span class="rmDropMeta">or drop it here</span>
              </span>
            )}
          </label>
        </section>

        <section class="rmCard" aria-labelledby="rm-edits-title">
          <div class="rmHead">
            <h2 class="rmCardTitle" id="rm-edits-title">Removals</h2>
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
                    <img src={`${BASE}${edit.icon}`} alt="" width="128" height="128" />
                  </span>
                  <span class="rmEditText">
                    <span class="rmEditTitle">{edit.title}</span>
                    <span class="rmEditSummary">{edit.summary}</span>
                    <span class="rmEditScope">{edit.scope}</span>
                  </span>
                  <span class="rmEditMark">{isOn ? 'Picked' : 'Pick'}</span>
                </button>
              );
            })}
          </div>
          <details class="rmDetails">
            <summary>What changes</summary>
            <ul data-testid="removal-slots">
              {REMOVAL_EDITS.filter((edit) => selected.has(edit.id)).flatMap((edit) => edit.changes.map((change) => (
                <li class="rmMono" key={`${edit.id}:${change}`}>{edit.target.vpkPath}: {change}</li>
              )))}
            </ul>
          </details>
        </section>

        <footer class="rmFooter">
          <p data-testid="removal-status" role="status" class={`rmStatus is-${status.tone}`}>
            {status.tone === 'done' && <b class="rmDone">Done</b>}
            {status.text}
          </p>
          <span class="rmWhy">{blocker && !busy ? blocker : ''}</span>
          <button data-testid="removal-build" class="rmBuild" type="button" disabled={Boolean(blocker)} onClick={onBuild}>Build &amp; download</button>
        </footer>
      </main>
    </div>
  );
}
