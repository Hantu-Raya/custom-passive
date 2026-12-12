// /removal: take a Custom Passive build and add the selected removals to the same VPK.
// Layout mirrors the Shop: the left panel sits where the Shop's build panel sits (same grid),
// so the SHOP · REMOVAL switch is in the same place on both pages. Styles: src/styles/removal.css.
import { useEffect, useRef, useState } from 'preact/hooks';
import { describeAge, loadLastBuild } from '../lib/buildHandoff.js';
import { downloadBytes } from '../lib/download.js';
import { buildRemovalFiles, mergeIntoCustomPassiveVpk, REMOVAL_EDITS, REMOVAL_GROUPS, removalsInGroup } from '../lib/removalEdits.js';
import { loadRemovalSelection, saveRemovalSelection } from '../lib/removalSelection.js';
import { readVpk } from '../lib/vpkReader.js';
import PageSwitch from './PageSwitch.jsx';
import CatalogSupportFooter from './SupportFooter.jsx';

const KNOWN_IDS = new Set(REMOVAL_EDITS.map((edit) => edit.id));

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

function buildBlocker(source, selected, busy) {
  if (busy) return 'Building...';
  if (!source) return 'Add your build first.';
  if (selected.size === 0) return 'Pick at least one removal.';
  return null;
}

function BuildSource({ source, lookedUp, onFile, onDrop }) {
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
        <span class="rmSourceLabel">{source.origin === 'shop' ? 'Your last Shop build' : 'Your file'}</span>
        <span class="rmSourceName rmMono">{source.fileName}</span>
        <span class="rmSourceMeta">
          {source.origin === 'shop'
            ? `${source.presetLabel} · ${source.selectedCount} items · ${describeAge(source.builtAt)}`
            : source.archiveName ? source.memberName : 'VPK'}
        </span>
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

export default function RemovalPage() {
  const [source, setSource] = useState(null);
  const [lookedUp, setLookedUp] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [status, setStatus] = useState({ tone: 'quiet', text: 'Your files stay in this browser.' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSelected(new Set(loadRemovalSelection(KNOWN_IDS)));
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
      const files = await Promise.all(built.map(async (file) => ({ path: file.path, bytes: await compressSource2Resource(file.bytes) })));
      const merged = mergeIntoCustomPassiveVpk({ vpkBytes: source.vpkBytes, files });
      const pak = writeVpk(merged.files);
      // Keep the Shop's file name so the result drops in where the original went.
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
  const pickedEdits = REMOVAL_EDITS.filter((edit) => selected.has(edit.id));

  return (
    <div class="rmShell">
      <aside class="rmPanel" aria-label="Removal build">
        <PageSwitch current="removal" />
        <h1 class="rmTitle">Removal</h1>
        <p class="rmDesc">Add removals to a Custom Passive build you already made.</p>

        <section class="rmBlock" aria-labelledby="rm-build-title">
          <h2 class="rmBlockTitle" id="rm-build-title">Your build</h2>
          <BuildSource source={source} lookedUp={lookedUp} onFile={takeFile} onDrop={takeFile} />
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
          {REMOVAL_GROUPS.map((group) => {
            const edits = removalsInGroup(group.id);
            const onCount = edits.filter((edit) => selected.has(edit.id)).length;
            return (
              <section key={group.id} class={`rmEdit${onCount ? ' is-on' : ''}`} data-testid={`removal-group-${group.id}`} aria-labelledby={`rm-group-${group.id}`}>
                <span class="rmEditArt" aria-hidden="true">
                  <img src={`${import.meta.env.BASE_URL}${group.icon}`} alt="" width="128" height="128" />
                </span>
                <div class="rmEditText">
                  <div class="rmEditHead">
                    <h3 class="rmEditTitle" id={`rm-group-${group.id}`}>{group.title}</h3>
                    <span class="rmEditMark">{onCount ? `${onCount} of ${edits.length} on` : 'Off'}</span>
                  </div>
                  <p class="rmEditSummary">{group.summary}</p>
                  <div class="rmToggles" role="group" aria-label={`${group.title}: what to remove`}>
                    {edits.map((edit) => {
                      const isOn = selected.has(edit.id);
                      return (
                        <button
                          type="button"
                          key={edit.id}
                          class={`rmToggle${isOn ? ' is-on' : ''}`}
                          data-testid={`removal-edit-${edit.id}`}
                          aria-pressed={isOn}
                          title={edit.change}
                          onClick={() => toggle(edit.id)}
                        >
                          {edit.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
        <details class="rmDetails">
          <summary>What changes</summary>
          <ul data-testid="removal-slots">
            {pickedEdits.map((edit) => (
              <li key={edit.id}><b>{edit.label}.</b> {edit.change}</li>
            ))}
          </ul>
          {REMOVAL_GROUPS.filter((group) => pickedEdits.some((edit) => edit.group === group.id)).map((group) => (
            <p class="rmDetailsNote" key={group.id}>{group.note}</p>
          ))}
        </details>
        <CatalogSupportFooter />
      </main>
    </div>
  );
}
