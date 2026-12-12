// V9: several entry points copied non-Uint8Array input with `new Uint8Array(view)`, which converts ELEMENTS (a Uint16Array
// [0x1234] became the single byte 0x34) instead of reading the view's bytes. Every binary input must be read through
// toUint8Array semantics (bytes of the view, honouring byteOffset/byteLength).
import assert from 'node:assert/strict';
import test from 'node:test';
import { toUint8Array } from '../../src/lib/bytes.js';
import { crc32 } from '../../src/lib/crc32.js';
import { getSource2DataBlock, parseSource2Blocks, uncompressSource2Resource } from '../../src/lib/source2BinaryKv3.js';
import { compressSource2Resource } from '../../src/lib/source2ResourceCompression.js';
import { walkBinaryKv3Strings } from '../../src/lib/source2Kv3Walker.js';
import { readVpk } from '../../src/lib/vpkReader.js';
import { writeVpk } from '../../src/lib/vpkWriter.js';
import { decompressLz4Block } from '../../scripts/lib/lz4Block.mjs';
import { lz4Encode } from './helpers/lz4.js';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { buildKv3V5 } from './helpers/kv3.js';
import { treeArb } from './helpers/kv3Arb.js';
import { makeView, prefixArb, viewKindArb } from './helpers/views.js';

const viewArb = fc.tuple(fc.uint8Array({ maxLength: 40 }), viewKindArb, prefixArb);

test('V9: toUint8Array returns exactly the bytes of any view', () => {
  check(fc.property(viewArb, ([bytes, kind, prefix]) => {
    const { input, expected } = makeView(bytes, kind, prefix);
    assert.ok(bytesEqual(toUint8Array(input), expected));
  }), 300);
});

test('V9: writeVpk stores the bytes of a typed-array/DataView/ArrayBuffer file, whatever its element type', () => {
  check(fc.property(viewArb, ([bytes, kind, prefix]) => {
    const { input, expected } = makeView(bytes, kind, prefix);
    const out = readVpk(writeVpk([{ path: 'scripts/a.bin', bytes: input }]));
    assert.equal(out.length, 1);
    assert.ok(bytesEqual(out[0].bytes, expected), `${kind}: ${out[0].bytes.length} bytes back, ${expected.length} expected`);
  }), 300);
});

test('V9: readVpk reads a VPK handed over as any view of its bytes', () => {
  const arb = fc.tuple(fc.uint8Array({ maxLength: 30 }), viewKindArb, prefixArb);
  check(fc.property(arb, ([content, kind, prefix]) => {
    const vpk = writeVpk([{ path: 'a/b.txt', bytes: content }]);
    // pad so a wide element type can cover the whole file without cutting it
    const padded = new Uint8Array(Math.ceil(vpk.length / 8) * 8);
    padded.set(vpk);
    const { input } = makeView(padded, kind, prefix);
    const files = readVpk(input);
    assert.equal(files.length, 1);
    assert.ok(bytesEqual(files[0].bytes, content));
  }), 200);
});

test('V9: Source 2 resource readers accept any view of the resource bytes', () => {
  const arb = fc.tuple(treeArb({ blobs: true }), viewKindArb, prefixArb);
  check(fc.property(arb, ([tree, kind, prefix]) => {
    const built = buildKv3V5(tree);
    const padded = new Uint8Array(Math.ceil(built.bytes.length / 8) * 8);
    padded.set(built.bytes);
    const { input } = makeView(padded, kind, prefix);
    const blocks = parseSource2Blocks(input);
    assert.deepEqual(blocks.map((block) => block.type), ['DATA']);
    assert.ok(bytesEqual(getSource2DataBlock(input), built.data));
    const seen = [];
    walkBinaryKv3Strings(input, () => {}, { onNode: (node) => seen.push(node.path.length) });
    assert.equal(seen.length, built.nodes.length);
    assert.ok(bytesEqual(uncompressSource2Resource(input).subarray(0, built.bytes.length), built.bytes));
  }), 120);
});

test('V9: compressSource2Resource passes an already-compressed view through byte-for-byte (no element conversion)', async () => {
  const built = buildKv3V5(treeArbSample());
  const compressed = await compressSource2Resource(built.bytes);
  for (const kind of ['uint16', 'uint32', 'dataview', 'uint8-offset']) {
    const padded = new Uint8Array(Math.ceil(compressed.length / 8) * 8);
    padded.set(compressed);
    const { input } = makeView(padded, kind, 8);
    const again = await compressSource2Resource(input);
    assert.ok(bytesEqual(again.subarray(0, compressed.length), compressed), kind);
  }
});

test('V9: decompressLz4Block reads any view of the compressed bytes', () => {
  const arb = fc.tuple(fc.uint8Array({ maxLength: 120 }), fc.array(fc.nat(), { maxLength: 4 }), viewKindArb, prefixArb);
  check(fc.property(arb, ([data, plan, kind, prefix]) => {
    const encoded = lz4Encode(data, plan);
    const padded = new Uint8Array(Math.ceil(encoded.length / 8) * 8);
    padded.set(encoded);
    // trailing zero bytes would be extra tokens: only compare when the view covers exactly the encoding
    const { input, expected } = makeView(encoded, kind, prefix);
    if (expected.length !== encoded.length) return;
    assert.ok(bytesEqual(decompressLz4Block(input, data.length), data));
  }), 200);
});

test('V9 (finding, unowned file): buildPassiveVdataBytes copies its template with new Uint8Array(view)', { todo: 'src/lib/passiveFlagTemplate.js is outside this change: replace `new Uint8Array(templateBytes)` with `toUint8Array(templateBytes).slice()`' }, async () => {
  const { buildPassiveVdataBytes } = await import('../../src/lib/passiveFlagTemplate.js');
  const template = new Uint16Array([0x0d0d, 0x0e0e]); // four bytes: 0d 0d 0e 0e
  const out = buildPassiveVdataBytes({ templateBytes: template, selectedItemIds: [], offsets: { a: 0 } });
  assert.equal(out.byteLength, 4);
  assert.equal(crc32(out) >= 0, true);
});

function treeArbSample() {
  return fc.sample(treeArb(), { seed: 7, numRuns: 1 })[0];
}

test('V9: saveLastBuild keeps the bytes of any view of the VPK (and loadLastBuild returns them unchanged)', async () => {
  const { installFakeIndexedDb } = await import('./helpers/fakeIndexedDb.js');
  const { saveLastBuild, loadLastBuild } = await import('../../src/lib/buildHandoff.js');
  const fake = installFakeIndexedDb();
  try {
    await fc.assert(fc.asyncProperty(fc.uint8Array({ minLength: 1, maxLength: 40 }), viewKindArb, prefixArb, async (bytes, kind, prefix) => {
      const { input, expected } = makeView(bytes, kind, prefix);
      fc.pre(expected.length > 0);
      const saved = await saveLastBuild({ archiveFileName: 'a.7z', memberFileName: 'pak.vpk', vpkBytes: input, presetLabel: 'x', selectedCount: 1 });
      assert.equal(saved, true);
      const loaded = await loadLastBuild();
      assert.ok(loaded && bytesEqual(loaded.vpkBytes, expected), `${kind}`);
    }), { seed: 20261213, numRuns: 60 });
  } finally {
    fake.restore();
  }
});
