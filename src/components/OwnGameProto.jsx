// Gate G2 prototype (not merged): build npc_units.vdata_c from the player's own pak01 files.
import { useState } from 'preact/hooks';
import PINS from '../../scripts/removalPins.json';
import { NPC_REMOVAL_META as NPC_REMOVAL } from '../data/npcRemovalMeta.generated.js';
import { sha256Hex } from '../lib/bytes.js';
import { archiveFileName, parseVpkDirectoryEntries, readPakEntry } from '../lib/gamePak.js';
import { decompressLz4Block } from '../lib/lz4Block.js';
import { REMOVAL_EDITS, blankStringSlots, buildRemovalFiles, loadRemovalUnits } from '../lib/removalEdits.js';
import { collectUnitSlots, unitsMatchingPins } from '../lib/removalRules.js';
import { uncompressSource2Resource } from '../lib/source2BinaryKv3.js';

const MEMBER = 'scripts/npc_units.vdata_c';
const UNIT_CARDS = REMOVAL_EDITS.filter((edit) => edit.target).map((edit) => edit.id);
const slotKey = (unit, effect, slot) => `${unit}.${effect}|${slot.record}|${slot.field}|${slot.offset}|${slot.stringId}|${slot.value}`;

export default function OwnGameProto() {
  const [entry, setEntry] = useState(null);
  const [message, setMessage] = useState('Pick pak01_dir.vpk from Deadlock\\game\\citadel.');
  const [result, setResult] = useState(null);

  async function onDirectory(event) {
    const file = event.currentTarget.files[0];
    if (!file) return;
    try {
      const entries = parseVpkDirectoryEntries(new Uint8Array(await file.arrayBuffer()));
      const found = entries.get(MEMBER);
      if (!found) throw new Error(`${MEMBER} is not in this directory`);
      setEntry({ ...found, directory: file });
      setMessage(found.archive === null ? 'Found in the directory itself.' : `Now pick ${archiveFileName(found.archive)} from the same folder.`);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function onArchive(event) {
    const file = event.currentTarget.files[0];
    if (!file || !entry) return;
    try {
      const expected = entry.archive === null ? 'pak01_dir.vpk' : archiveFileName(entry.archive);
      if (file.name.toLowerCase() !== expected) throw new Error(`That is ${file.name}; pick ${expected}.`);
      const started = performance.now();
      const stock = await readPakEntry(entry, file);
      const own = uncompressSource2Resource(stock, { decompressLz4: decompressLz4Block });
      const { slots, pins } = collectUnitSlots(own);
      const matching = unitsMatchingPins(pins, PINS);

      await loadRemovalUnits();
      const { NPC_REMOVAL_UNITS: committed } = await import('../data/npcRemovalUnits.generated.js');
      const keys = (all) => Object.entries(all).flatMap(([unit, effects]) => Object.entries(effects).flatMap(([effect, list]) => list.map((slot) => slotKey(unit, effect, slot)))).sort();
      const mine = keys(slots);
      const theirs = keys(committed);

      const ownBlanked = blankStringSlots(new Uint8Array(own), Object.values(slots).flatMap((effects) => Object.values(effects).flat()));
      const templateBuilt = (await buildRemovalFiles(UNIT_CARDS)).find((built) => built.path === MEMBER).bytes;
      setResult({
        archive: file.name,
        crcOk: true,
        sliceBytes: entry.length,
        archiveBytes: file.size,
        ownSha256: await sha256Hex(own),
        sameAsTemplate: (await sha256Hex(own)) === NPC_REMOVAL.templateSha256,
        slotCount: mine.length,
        committedSlotCount: theirs.length,
        slotsMatch: mine.length === theirs.length && mine.every((key, index) => key === theirs[index]),
        unitsMatchingPins: matching,
        blankedEqualsTemplateBuild: (await sha256Hex(ownBlanked)) === (await sha256Hex(templateBuilt)),
        ms: Math.round(performance.now() - started)
      });
      setMessage('Done.');
    } catch (error) {
      setMessage(error.message);
      setResult({ error: error.message });
    }
  }

  return (
    <main style="padding: 24px; font: 14px sans-serif; color: #eee; background: #111; min-height: 100vh">
      <h1>Own-game prototype (G2)</h1>
      <p><label>1. pak01_dir.vpk <input type="file" data-testid="proto-dir" accept=".vpk" onChange={onDirectory} /></label></p>
      <p><label>2. archive <input type="file" data-testid="proto-archive" accept=".vpk" onChange={onArchive} disabled={!entry} /></label></p>
      <p data-testid="proto-message">{message}</p>
      {result && <pre data-testid="proto-result">{JSON.stringify(result, null, 2)}</pre>}
    </main>
  );
}
