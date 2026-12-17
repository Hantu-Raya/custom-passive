// BIN-9: decompressing and walking a compiled resource does not depend on where its bytes sit in the underlying buffer.
// Callers hand over views (an entry read from a .vpk loaded as a Node Buffer starts deep inside the file's buffer).
// Oracle: the same real resource decompressed and walked from a plain copy at byteOffset 0.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { buildCompressedCustomPassivePackage, OUTPUT_VDATA_PATH } from '../../src/lib/packageBuilder.js';
import { uncompressSource2Resource } from '../../src/lib/source2BinaryKv3.js';
import { walkBinaryKv3Strings } from '../../src/lib/source2Kv3Walker.js';
import { bytesEqual, check, fc } from './helpers/fc.js';

const ABILITIES_TEMPLATE = new URL('../fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);
const NPC_UNITS_TEMPLATE = new URL('../../public/templates/removal/scripts/npc_units.vdata_c.template', import.meta.url);

// Real resources: a zstd-compressed abilities.vdata_c from a Shop build, and the shipped npc_units template.
const abilitiesTemplate = new Uint8Array(await readFile(ABILITIES_TEMPLATE));
const shopBuild = await buildCompressedCustomPassivePackage({ templateBytes: abilitiesTemplate, selectedItemIds: ['upgrade_headshot_booster'] });
const RESOURCES = {
  'abilities (Shop build, zstd)': new Uint8Array(shopBuild.files.find((file) => file.path === OUTPUT_VDATA_PATH).bytes),
  'npc_units (template)': new Uint8Array(await readFile(NPC_UNITS_TEMPLATE))
};

const uncompress = (bytes) => uncompressSource2Resource(bytes, { decompressZstd: zstdDecompressSync });

// Every node the walk visits (path, type, value, offsets), in order, as one digest; a full deepEqual of ~110k nodes per run is too slow.
function walkDigest(bytes) {
  const hash = createHash('sha256');
  let count = 0;
  walkBinaryKv3Strings(bytes, (node) => {
    hash.update(JSON.stringify([node.path, node.type, node.value, node.slotOffset, node.stringId]));
    count += 1;
  }, { onNode: (node) => hash.update(JSON.stringify(['node', node.path, node.type, node.typeOffset])) });
  return { count, digest: hash.digest('hex') };
}

const ORACLE = Object.fromEntries(Object.entries(RESOURCES).map(([name, bytes]) => {
  const uncompressed = uncompress(new Uint8Array(bytes));
  return [name, { uncompressed, walk: walkDigest(uncompressed) }];
}));

// The resource copied into a larger buffer at `offset`, followed by `padding` bytes, as the requested kind of view.
function placeAt(bytes, offset, padding, kind) {
  const total = offset + bytes.byteLength + padding;
  const backing = kind === 'Buffer' ? Buffer.alloc(total, 0xa5) : new Uint8Array(total).fill(0xa5);
  backing.set(bytes, offset);
  return backing.subarray(offset, offset + bytes.byteLength);
}

const placementArb = fc.record({
  name: fc.constantFrom(...Object.keys(RESOURCES)),
  offset: fc.integer({ min: 1, max: 4099 }),
  padding: fc.integer({ min: 0, max: 64 }),
  kind: fc.constantFrom('Uint8Array', 'Buffer')
});

test('BIN-9: a resource placed at any byteOffset decompresses and walks exactly like a plain copy', () => {
  for (const [name, oracle] of Object.entries(ORACLE)) assert.ok(oracle.walk.count > 1000, `${name} walk visits real data`);
  check(fc.property(placementArb, ({ name, offset, padding, kind }) => {
    const view = placeAt(RESOURCES[name], offset, padding, kind);
    assert.equal(view.byteOffset, offset);
    const uncompressed = uncompress(view);
    assert.ok(bytesEqual(uncompressed, ORACLE[name].uncompressed), `${name}: uncompressed bytes differ at offset ${offset} (${kind})`);
    // Walk the uncompressed result, and the same result placed at the offset too.
    assert.deepEqual(walkDigest(uncompressed), ORACLE[name].walk);
    assert.deepEqual(walkDigest(placeAt(uncompressed, offset, padding, kind)), ORACLE[name].walk);
  }), 24);
});
