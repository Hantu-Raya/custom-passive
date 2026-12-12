// Prototype for /removal (unstyled on purpose): take a Custom Passive build and
// add a trooper-tracer-removal npc_units.vdata_c to the same VPK.
import { useState } from 'preact/hooks';
import { TROOPER_TRACER_REMOVAL } from '../data/trooperTracerRemoval.generated.js';
import { downloadBytes } from '../lib/download.js';
import { buildTracerRemovalVdata, loadTracerRemovalTemplate, mergeIntoCustomPassiveVpk } from '../lib/trooperTracerRemoval.js';
import { readVpk } from '../lib/vpkReader.js';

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

export default function RemovalPage() {
  const [source, setSource] = useState(null);
  const [status, setStatus] = useState('Upload the .7z or .vpk you built on the Custom Passive page.');
  const [busy, setBusy] = useState(false);

  async function onFile(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    setSource(null);
    setStatus(`Reading ${file.name}...`);
    try {
      const upload = await readUpload(file);
      const paths = readVpk(upload.vpkBytes).map((entry) => entry.path);
      setSource({ ...upload, fileName: file.name, paths });
      setStatus(`Loaded ${upload.memberName} (${paths.length} file${paths.length === 1 ? '' : 's'}).`);
    } catch (error) {
      setStatus(error?.message || String(error));
    }
  }

  async function onBuild() {
    if (!source) return;
    setBusy(true);
    try {
      setStatus('Loading npc_units.vdata_c template...');
      const [templateBytes, { compressSource2Resource }, { writeVpk }, { writeSevenZipArchive }] = await Promise.all([
        loadTracerRemovalTemplate(),
        import('../lib/source2ResourceCompression.js'),
        import('../lib/vpkWriter.js'),
        import('../lib/archiveWriter.js')
      ]);
      setStatus('Patching trooper tracers...');
      const vdataBytes = await compressSource2Resource(buildTracerRemovalVdata({ templateBytes }));
      const merged = mergeIntoCustomPassiveVpk({ vpkBytes: source.vpkBytes, vdataBytes });
      const pak = writeVpk(merged.files);
      // Keep the uploaded file name so the result drops in where the original went.
      const outputFileName = source.fileName;
      const outputBytes = source.archiveName
        ? await writeSevenZipArchive({ archiveFileName: outputFileName, memberFileName: source.memberName, memberBytes: pak })
        : pak;
      downloadBytes(outputFileName, outputBytes);
      const placement = source.archiveName ? `Extract ${source.memberName} into addons.` : 'Put it in addons.';
      setStatus(`Built ${outputFileName}: ${source.memberName} keeps ${merged.keptPaths.join(', ')} and ${merged.replaced ? 'replaces' : 'adds'} ${TROOPER_TRACER_REMOVAL.vpkPath} (${outputBytes.byteLength.toLocaleString()} bytes). ${placement}`);
    } catch (error) {
      setStatus(error?.message || String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Removal (prototype)</h1>
      <p><a href={import.meta.env.BASE_URL}>Back to Custom Passive</a></p>
      <p>
        <label>
          Your Custom Passive build:{' '}
          <input data-testid="removal-file" type="file" accept=".7z,.vpk,application/x-7z-compressed" onChange={onFile} />
        </label>
      </p>
      {source && (
        <section data-testid="removal-source">
          <p>{source.fileName} → {source.memberName}</p>
          <ul>{source.paths.map((entry) => <li key={entry}>{entry}</li>)}</ul>
        </section>
      )}
      <section>
        <h2>Edit: remove trooper bullet tracers</h2>
        <p>Adds {TROOPER_TRACER_REMOVAL.vpkPath} with these tracers set to empty:</p>
        <ul data-testid="removal-slots">
          {TROOPER_TRACER_REMOVAL.slots.map((slot) => (
            <li key={`${slot.record}/${slot.weapon}`}>{slot.record} / {slot.weapon}: {slot.value}</li>
          ))}
        </ul>
      </section>
      <p>
        <button data-testid="removal-build" type="button" disabled={!source || busy} onClick={onBuild}>Build and download</button>
      </p>
      <p data-testid="removal-status" role="status">{status}</p>
    </main>
  );
}
