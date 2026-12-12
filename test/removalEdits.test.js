import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { TROOPER_REMOVAL } from '../src/data/trooperRemoval.generated.js';
import { buildCustomPassivePackage, OUTPUT_VDATA_PATH } from '../src/lib/packageBuilder.js';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { KV3_EMPTY_STRING_ID, walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { compressSource2Resource } from '../src/lib/source2ResourceCompression.js';
import { buildRemovalFiles, buildTracerRemovalVdata, mergeIntoCustomPassiveVpk, REMOVAL_EDITS, REMOVAL_ID_ALIASES } from '../src/lib/removalEdits.js';
import { loadRemovalSelection, pickRemovalsForYes, REMOVAL_SELECTION_KEY } from '../src/lib/removalSelection.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { writeVpk } from '../src/lib/vpkWriter.js';

const TEMPLATE_URL = new URL(`../public/${TROOPER_REMOVAL.templatePath}`, import.meta.url);
const ABILITIES_URL = new URL('fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);
const TROOPERS = ['trooper_base', 'trooper_zipline_container', 'trooper_normal', 'trooper_medic', 'trooper_melee'];
const ALL_IDS = REMOVAL_EDITS.map((edit) => edit.id);

// Independent reading of the template: which trooper string nodes each effect means.
const EFFECT_KEYS = {
  tracers: (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === 'm_szBulletTravelTracerParticle',
  muzzleFlash: (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === 'm_szMuzzleFlashEffectName',
  meleeSwing: (p) => p.length === 2 && p[1] === 'm_MeleeSwingParticle'
};

function effectNodes(bytes, effect) {
  const nodes = [];
  walkBinaryKv3Strings(bytes, (node) => {
    if (/^trooper_/.test(node.path[0]) && EFFECT_KEYS[effect](node.path)) nodes.push(node);
  });
  return nodes;
}

function allStrings(bytes) {
  const nodes = [];
  walkBinaryKv3Strings(bytes, (node) => nodes.push(`${node.path.join('/')}=${node.value}`));
  return nodes;
}

async function template() {
  return new Uint8Array(await readFile(TEMPLATE_URL));
}

test('removal template matches its metadata for every trooper effect', async () => {
  const bytes = await template();
  assert.equal(createHash('sha256').update(bytes).digest('hex'), TROOPER_REMOVAL.templateSha256);
  for (const effect of Object.keys(EFFECT_KEYS)) {
    const found = effectNodes(bytes, effect)
      .filter((node) => node.value !== '')
      .map((node) => ({ record: node.path[0], weapon: node.path.length === 4 ? node.path[2] : null, offset: node.slotOffset, stringId: node.stringId, value: node.value }));
    assert.deepEqual(found, TROOPER_REMOVAL.effects[effect].map((slot) => ({ ...slot })), effect);
  }
  for (const effect of ['tracers', 'muzzleFlash']) {
    assert.deepEqual([...new Set(TROOPER_REMOVAL.effects[effect].map((slot) => slot.record))], TROOPERS, effect);
    assert.deepEqual(new Set(TROOPER_REMOVAL.effects[effect].map((slot) => slot.weapon)), new Set(['primary', 'boss']), effect);
  }
  // Only the melee trooper swings; the others already have an empty swing.
  assert.deepEqual(TROOPER_REMOVAL.effects.meleeSwing.map((slot) => slot.record), ['trooper_melee']);
  assert.ok(effectNodes(bytes, 'meleeSwing').filter((node) => node.path[0] !== 'trooper_melee').every((node) => node.value === ''));
});

test('each removal blanks only its own values', async () => {
  const bytes = await template();
  const before = allStrings(bytes);
  for (const edit of REMOVAL_EDITS) {
    const patched = edit.patch(new Uint8Array(bytes));
    const after = allStrings(patched);
    const differing = before.filter((entry, index) => entry !== after[index]);
    assert.equal(differing.length, edit.slots.length, edit.id);
    const allowed = new Set(edit.slots.flatMap((slot) => [0, 1, 2, 3].map((delta) => slot.offset + delta)));
    for (let index = 0; index < bytes.byteLength; index += 1) {
      if (bytes[index] !== patched[index]) assert.ok(allowed.has(index), `${edit.id} changed byte ${index}`);
    }
  }
});

test('the trooper removal blanks all three effects, 21 values and nothing else', async () => {
  const bytes = await template();
  const [file] = await buildRemovalFiles(ALL_IDS, async () => bytes);
  for (const effect of Object.keys(EFFECT_KEYS)) {
    const nodes = effectNodes(file.bytes, effect);
    assert.ok(nodes.every((node) => node.value === '' && (node.stringId === KV3_EMPTY_STRING_ID)), effect);
  }
  const after = allStrings(file.bytes);
  const differing = allStrings(bytes).filter((entry, index) => entry !== after[index]);
  assert.equal(differing.length, 21);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), TROOPER_REMOVAL.templateSha256, 'the loaded template must not be patched in place');
});

test('patching a template that does not match the recorded string ids fails', async () => {
  const once = buildTracerRemovalVdata({ templateBytes: await template() });
  assert.throws(() => buildTracerRemovalVdata({ templateBytes: once }), /expected 86|expected 93/);
});

test('compressed patch round-trips through zstd with every effect still empty', async () => {
  const bytes = await template();
  const [file] = await buildRemovalFiles(ALL_IDS, async () => bytes);
  const compressed = await compressSource2Resource(file.bytes);
  assert.ok(compressed.byteLength < bytes.byteLength);
  const restored = uncompressSource2Resource(compressed, { decompressZstd: zstdDecompressSync });
  for (const effect of Object.keys(EFFECT_KEYS)) assert.ok(effectNodes(restored, effect).every((node) => node.value === ''), effect);
});

test('merge keeps the user abilities.vdata_c byte-for-byte and adds npc_units.vdata_c', async () => {
  const abilities = buildCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_URL)),
    selectedItemIds: ['upgrade_headshot_booster']
  });
  const userPak = writeVpk(abilities.files);
  const npcUnits = buildTracerRemovalVdata({ templateBytes: await template() });
  const merged = mergeIntoCustomPassiveVpk({ vpkBytes: userPak, files: [{ path: TROOPER_REMOVAL.vpkPath, bytes: npcUnits }] });
  assert.deepEqual(merged.replaced, []);
  const byPath = new Map(readVpk(writeVpk(merged.files)).map((file) => [file.path, file.bytes]));
  assert.deepEqual([...byPath.keys()].sort(), [OUTPUT_VDATA_PATH, TROOPER_REMOVAL.vpkPath].sort());
  assert.deepEqual(byPath.get(OUTPUT_VDATA_PATH), abilities.vdataBytes);
  assert.deepEqual(byPath.get(TROOPER_REMOVAL.vpkPath), npcUnits);

  const again = mergeIntoCustomPassiveVpk({ vpkBytes: writeVpk(merged.files), files: [{ path: TROOPER_REMOVAL.vpkPath, bytes: npcUnits }] });
  assert.deepEqual(again.replaced, [TROOPER_REMOVAL.vpkPath]);
  assert.equal(again.files.length, 2);
});

test('merge rejects a VPK that is not a Custom Passive build', () => {
  const pak = writeVpk([{ path: 'scripts/heroes.vdata_c', bytes: new Uint8Array([1, 2, 3]) }]);
  assert.throws(() => mergeIntoCustomPassiveVpk({ vpkBytes: pak, files: [] }), /no scripts\/abilities\.vdata_c/);
});

test('buildRemovalFiles loads each target once and rejects an empty or unknown selection', async () => {
  const bytes = await template();
  const loads = [];
  const files = await buildRemovalFiles(ALL_IDS, async (target) => { loads.push(target.vpkPath); return bytes; });
  assert.deepEqual(loads, [TROOPER_REMOVAL.vpkPath]);
  assert.equal(files.length, 1);
  await assert.rejects(buildRemovalFiles([], async () => new Uint8Array()), /Pick at least one removal/);
  await assert.rejects(buildRemovalFiles(['nope'], async () => new Uint8Array()), /Unknown removal: nope/);
});

test('every removal names a shipped base-game icon and one plain sentence per effect', async () => {
  for (const edit of REMOVAL_EDITS) {
    const icon = await readFile(new URL(`../public/${edit.icon}`, import.meta.url));
    assert.ok(icon.byteLength > 0, edit.id);
    assert.ok(edit.changes.length > 0, edit.id);
  }
  const trooper = REMOVAL_EDITS.find((edit) => edit.id === 'trooper-effects');
  assert.deepEqual(trooper.changes.map((change) => change.label), ['Bullet trail', 'Muzzle flash', 'Melee swing']);
  assert.equal(trooper.slots.length, 21);
});

test('player-facing removal text uses no file, key or record names', () => {
  const devWords = /m_[A-Za-z]|vdata|vpcf|npc_units|trooper_[a-z]|\.vpk|\bprimary\b|\bboss\b|particle|slot/i;
  const texts = REMOVAL_EDITS.flatMap((edit) => [edit.title, edit.question, edit.summary, edit.scope, edit.note, ...edit.changes.flatMap((change) => [change.label, change.text])]);
  for (const text of texts) assert.doesNotMatch(text, devWords, text);
});

test('picks saved by earlier versions of the page map to the trooper removal', () => {
  const store = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, String(value)) };
  try {
    const known = new Set(ALL_IDS);
    for (const legacy of [['trooper-tracers'], ['trooper-muzzle-flash', 'trooper-melee-swing'], ['trooper-tracers', 'gone-removal']]) {
      store.set(REMOVAL_SELECTION_KEY, JSON.stringify(legacy));
      assert.deepEqual(loadRemovalSelection(known, REMOVAL_ID_ALIASES), ['trooper-effects'], legacy.join(','));
      assert.deepEqual(pickRemovalsForYes(ALL_IDS, known, REMOVAL_ID_ALIASES), ['trooper-effects'], legacy.join(','));
    }
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('Yes keeps the saved picks, and picks every removal only when nothing was saved', () => {
  const store = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, String(value)) };
  try {
    const known = new Set(ALL_IDS);
    assert.deepEqual(pickRemovalsForYes(ALL_IDS, known), ALL_IDS);
    assert.deepEqual(JSON.parse(store.get(REMOVAL_SELECTION_KEY)), [...ALL_IDS].sort());
    store.set(REMOVAL_SELECTION_KEY, JSON.stringify(['trooper-effects']));
    assert.deepEqual(pickRemovalsForYes(ALL_IDS, known), ['trooper-effects']);
    store.set(REMOVAL_SELECTION_KEY, '[]');
    assert.deepEqual(pickRemovalsForYes(ALL_IDS, known), []);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});
