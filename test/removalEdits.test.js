import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { TROOPER_TRACER_REMOVAL } from '../src/data/trooperTracerRemoval.generated.js';
import { buildCustomPassivePackage, OUTPUT_VDATA_PATH } from '../src/lib/packageBuilder.js';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { KV3_EMPTY_STRING_ID, walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { compressSource2Resource } from '../src/lib/source2ResourceCompression.js';
import { buildRemovalFiles, buildTracerRemovalVdata, mergeIntoCustomPassiveVpk, REMOVAL_EDITS } from '../src/lib/removalEdits.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { writeVpk } from '../src/lib/vpkWriter.js';

const TEMPLATE_URL = new URL(`../public/${TROOPER_TRACER_REMOVAL.templatePath}`, import.meta.url);
const ABILITIES_URL = new URL('fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);
const TRACER_KEY = 'm_szBulletTravelTracerParticle';

function tracerNodes(bytes) {
  const nodes = [];
  walkBinaryKv3Strings(bytes, (node) => {
    if (node.path.length === 4 && /^trooper_/.test(node.path[0]) && node.path[1] === 'm_mapWeaponInfos' && node.path[3] === TRACER_KEY) nodes.push(node);
  });
  return nodes;
}

function allStrings(bytes) {
  const nodes = [];
  walkBinaryKv3Strings(bytes, (node) => nodes.push(`${node.path.join('/')}=${node.value}`));
  return nodes;
}

test('removal template matches its metadata and every recorded tracer slot', async () => {
  const template = new Uint8Array(await readFile(TEMPLATE_URL));
  assert.equal(createHash('sha256').update(template).digest('hex'), TROOPER_TRACER_REMOVAL.templateSha256);
  const nodes = tracerNodes(template);
  assert.deepEqual(
    nodes.map((node) => ({ record: node.path[0], weapon: node.path[2], offset: node.slotOffset, stringId: node.stringId, value: node.value })),
    TROOPER_TRACER_REMOVAL.slots.map((slot) => ({ ...slot }))
  );
  assert.deepEqual(new Set(nodes.map((node) => node.path[2])), new Set(['primary', 'boss']));
});

test('patched npc_units blanks only the trooper tracers', async () => {
  const template = new Uint8Array(await readFile(TEMPLATE_URL));
  const patched = buildTracerRemovalVdata({ templateBytes: template });
  assert.notEqual(patched, template);
  for (const node of tracerNodes(patched)) {
    assert.equal(node.stringId, KV3_EMPTY_STRING_ID, node.path.join('/'));
    assert.equal(node.value, '');
  }
  const changed = [];
  for (let index = 0; index < template.byteLength; index += 1) if (template[index] !== patched[index]) changed.push(index);
  const allowed = new Set(TROOPER_TRACER_REMOVAL.slots.flatMap((slot) => [0, 1, 2, 3].map((delta) => slot.offset + delta)));
  assert.ok(changed.length > 0 && changed.every((index) => allowed.has(index)));

  const before = allStrings(template);
  const after = allStrings(patched);
  const differing = before.filter((entry, index) => entry !== after[index]);
  assert.equal(differing.length, TROOPER_TRACER_REMOVAL.slots.length);
  assert.ok(differing.every((entry) => entry.includes(`/${TRACER_KEY}=`)));
});

test('patching a template that does not match the recorded string ids fails', async () => {
  const template = new Uint8Array(await readFile(TEMPLATE_URL));
  const once = buildTracerRemovalVdata({ templateBytes: template });
  assert.throws(() => buildTracerRemovalVdata({ templateBytes: once }), /expected 86|expected 93/);
});

test('compressed patch round-trips through zstd with tracers still empty', async () => {
  const template = new Uint8Array(await readFile(TEMPLATE_URL));
  const compressed = await compressSource2Resource(buildTracerRemovalVdata({ templateBytes: template }));
  assert.ok(compressed.byteLength < template.byteLength);
  const restored = uncompressSource2Resource(compressed, { decompressZstd: zstdDecompressSync });
  assert.ok(tracerNodes(restored).every((node) => node.value === ''));
});

test('merge keeps the user abilities.vdata_c byte-for-byte and adds npc_units.vdata_c', async () => {
  const abilities = buildCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_URL)),
    selectedItemIds: ['upgrade_headshot_booster']
  });
  const userPak = writeVpk(abilities.files);
  const npcUnits = buildTracerRemovalVdata({ templateBytes: new Uint8Array(await readFile(TEMPLATE_URL)) });
  const merged = mergeIntoCustomPassiveVpk({ vpkBytes: userPak, files: [{ path: TROOPER_TRACER_REMOVAL.vpkPath, bytes: npcUnits }] });
  assert.deepEqual(merged.replaced, []);
  const files = readVpk(writeVpk(merged.files));
  const byPath = new Map(files.map((file) => [file.path, file.bytes]));
  assert.deepEqual([...byPath.keys()].sort(), [OUTPUT_VDATA_PATH, TROOPER_TRACER_REMOVAL.vpkPath].sort());
  assert.deepEqual(byPath.get(OUTPUT_VDATA_PATH), abilities.vdataBytes);
  assert.deepEqual(byPath.get(TROOPER_TRACER_REMOVAL.vpkPath), npcUnits);

  const again = mergeIntoCustomPassiveVpk({ vpkBytes: writeVpk(merged.files), files: [{ path: TROOPER_TRACER_REMOVAL.vpkPath, bytes: npcUnits }] });
  assert.deepEqual(again.replaced, [TROOPER_TRACER_REMOVAL.vpkPath]);
  assert.equal(again.files.length, 2);
});

test('merge rejects a VPK that is not a Custom Passive build', () => {
  const pak = writeVpk([{ path: 'scripts/heroes.vdata_c', bytes: new Uint8Array([1, 2, 3]) }]);
  assert.throws(() => mergeIntoCustomPassiveVpk({ vpkBytes: pak, files: [] }), /no scripts\/abilities\.vdata_c/);
});

test('buildRemovalFiles applies the selected removals once per target file', async () => {
  const template = new Uint8Array(await readFile(TEMPLATE_URL));
  const loads = [];
  const files = await buildRemovalFiles(['trooper-tracers'], async (target) => { loads.push(target.vpkPath); return template; });
  assert.deepEqual(loads, [TROOPER_TRACER_REMOVAL.vpkPath]);
  assert.equal(files.length, 1);
  assert.deepEqual(files[0].bytes, buildTracerRemovalVdata({ templateBytes: template }));
  assert.equal(createHash('sha256').update(template).digest('hex'), TROOPER_TRACER_REMOVAL.templateSha256, 'cached template bytes must not be patched in place');
});

test('buildRemovalFiles rejects an empty or unknown selection', async () => {
  await assert.rejects(buildRemovalFiles([], async () => new Uint8Array()), /Pick at least one removal/);
  await assert.rejects(buildRemovalFiles(['nope'], async () => new Uint8Array()), /Unknown removal: nope/);
});

test('every removal names a base-game icon that ships with the page', async () => {
  for (const edit of REMOVAL_EDITS) {
    const icon = await readFile(new URL(`../public/${edit.icon}`, import.meta.url));
    assert.ok(icon.byteLength > 0, edit.id);
  }
});
