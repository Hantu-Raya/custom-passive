import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CHANGED_VALUE, RENAMED_KEY, TEMPLATE, ownGamePak } from '../e2e/helpers/ownGamePak.js';
import { NPC_REMOVAL_META as NPC_REMOVAL } from '../src/data/npcRemovalMeta.generated.js';
import { OWN_FILES_HINT, OWN_MISMATCH_REASON, STALE_REASON, blocksWithOwnGame } from '../src/lib/gameStatus.js';
import { parseVpkDirectoryEntries } from '../src/lib/gamePak.js';
import { readOwnDirectory, readOwnNpcUnits } from '../src/lib/ownGame.js';
import { REMOVAL_EDITS, buildRemovalFiles } from '../src/lib/removalEdits.js';

const UNIT_CARDS = REMOVAL_EDITS.filter((edit) => edit.target);
const loadFromDisk = async (target) => readFileSync(new URL(`../public/${target.templatePath}`, import.meta.url));

async function own(npcUnits) {
  const pak = ownGamePak(npcUnits);
  const step = await readOwnDirectory(new File([pak.directory], 'pak01_dir.vpk'));
  assert.equal(step.archiveName, 'pak01_000.vpk');
  return readOwnNpcUnits(step, new File([pak.archive], 'pak01_000.vpk'));
}

test('the directory reader gives the archive, offset, length and CRC the game would', () => {
  const pak = ownGamePak();
  const entry = parseVpkDirectoryEntries(pak.directory).get('scripts/npc_units.vdata_c');
  assert.deepEqual({ archive: entry.archive, offset: entry.offset, length: entry.length, crc: entry.crc }, { archive: 0, offset: 0, length: TEMPLATE.byteLength, crc: pak.crc });
});

test('from a file equal to the template, all seven unit cards build byte-identical to template mode', async () => {
  const mine = await own(TEMPLATE);
  assert.ok(Object.values(mine.units).every((value) => value === true));
  const ids = UNIT_CARDS.map((card) => card.id);
  const fromOwn = (await buildRemovalFiles(ids, loadFromDisk, { ownNpcUnits: mine })).find((file) => file.path === NPC_REMOVAL.vpkPath);
  const fromTemplate = (await buildRemovalFiles(ids, loadFromDisk)).find((file) => file.path === NPC_REMOVAL.vpkPath);
  assert.ok(Buffer.from(fromOwn.bytes).equals(Buffer.from(fromTemplate.bytes)));
});

test('a newer file the rules accept builds from that file and blanks the same records and fields', async () => {
  const changed = CHANGED_VALUE();
  const mine = await own(changed);
  assert.ok(Object.values(mine.units).every((value) => value === true));
  const built = (await buildRemovalFiles(['trooper-effects'], loadFromDisk, { ownNpcUnits: mine })).find((file) => file.path === NPC_REMOVAL.vpkPath);
  const template = (await buildRemovalFiles(['trooper-effects'], loadFromDisk)).find((file) => file.path === NPC_REMOVAL.vpkPath);
  assert.ok(!Buffer.from(built.bytes).equals(Buffer.from(template.bytes)), 'built from the changed file');
  const where = (slots) => slots.troopers && Object.values(slots.troopers).flat().map((slot) => `${slot.record}/${slot.field}`).sort();
  const { NPC_REMOVAL_UNITS } = await import('../src/data/npcRemovalUnits.generated.js');
  assert.deepEqual(where(mine.slots), where(NPC_REMOVAL_UNITS));
});

test('a renamed key stops the affected units; the others still build', async () => {
  const mine = await own(RENAMED_KEY());
  assert.deepEqual(Object.entries(mine.units).filter(([, value]) => value !== true).map(([unit]) => unit).sort(), ['guardians', 'jungle', 'midBoss', 'troopers']);
  const blocked = blocksWithOwnGame({ blocked: {}, staleFiles: {} }, REMOVAL_EDITS, mine);
  assert.equal(blocked['trooper-effects'], OWN_MISMATCH_REASON);
  assert.equal(blocked['walker-effects'], undefined);
  const walker = (await buildRemovalFiles(['walker-effects'], loadFromDisk, { ownNpcUnits: mine })).find((file) => file.path === NPC_REMOVAL.vpkPath);
  assert.ok(walker.bytes.byteLength > 0);
});

test('a wrong file or a CRC mismatch is refused, naming the right file', async () => {
  const pak = ownGamePak();
  await assert.rejects(readOwnDirectory(new File([pak.directory], 'pak01_001.vpk')), /Pick pak01_dir\.vpk from Deadlock\\game\\citadel/);
  const step = await readOwnDirectory(new File([pak.directory], 'pak01_dir.vpk'));
  await assert.rejects(readOwnNpcUnits(step, new File([pak.archive], 'pak01_001.vpk')), /That is pak01_001\.vpk\. Pick pak01_000\.vpk/);
  const broken = new Uint8Array(pak.archive);
  broken[100] ^= 0xff;
  await assert.rejects(readOwnNpcUnits(step, new File([broken], 'pak01_000.vpk')), /does not match pak01_dir\.vpk/);
});

test('blocks: own files lift a block that only npc_units caused; other changes and the kill switch stay', () => {
  const units = Object.fromEntries(UNIT_CARDS.map((card) => [card.unit, true]));
  const availability = {
    blocked: { 'trooper-effects': STALE_REASON, 'guardian-effects': STALE_REASON, 'walker-effects': 'Crashes the Hideout.' },
    staleFiles: { 'trooper-effects': ['scripts/npc_units.vdata_c'], 'guardian-effects': ['scripts/npc_units.vdata_c', 'models/npc/boss_tier_01_brazier_guardian/clips/t1_death_01.vnmclip_c'], 'walker-effects': ['scripts/npc_units.vdata_c'] }
  };
  assert.equal(blocksWithOwnGame(availability, REMOVAL_EDITS, null)['trooper-effects'], OWN_FILES_HINT);
  const withOwn = blocksWithOwnGame(availability, REMOVAL_EDITS, { units });
  assert.equal(withOwn['trooper-effects'], undefined);
  assert.equal(withOwn['guardian-effects'], STALE_REASON, 'its death clip changed too');
  assert.equal(withOwn['walker-effects'], 'Crashes the Hideout.');
});

test('the folder pick finds citadel from Deadlock, game or citadel, opening names only', async () => {
  const pak = ownGamePak();
  const file = (name, bytes) => ({ kind: 'file', name, getFile: async () => new File([bytes], name) });
  const folder = (name, children) => ({
    kind: 'directory',
    name,
    getDirectoryHandle: async (child) => { if (children[child]?.kind !== 'directory') throw new Error('NotFound'); return children[child]; },
    getFileHandle: async (child) => { if (children[child]?.kind !== 'file') throw new Error('NotFound'); return children[child]; },
    values: () => { throw new Error('listed'); }
  });
  const { citadelFolder, readOwnFromFolder } = await import('../src/lib/ownGame.js');
  const citadel = folder('citadel', { 'pak01_dir.vpk': file('pak01_dir.vpk', pak.directory), 'pak01_000.vpk': file('pak01_000.vpk', pak.archive) });
  const game = folder('game', { citadel });
  const deadlock = folder('Deadlock', { game });
  for (const picked of [deadlock, game, citadel]) assert.equal(await citadelFolder(picked), citadel);
  await assert.rejects(citadelFolder(folder('Downloads', {})), /That folder has no pak01_dir\.vpk/);
  const result = await readOwnFromFolder(deadlock);
  assert.equal(result.folder, citadel);
  assert.ok(Object.values(result.units).every((value) => value === true));
  await assert.rejects(readOwnFromFolder(folder('citadel', { 'pak01_dir.vpk': file('pak01_dir.vpk', pak.directory) })), /pak01_000\.vpk is missing from that folder/);
});
