// Properties of walkBinaryKv3Strings over synthetic Binary KV3 v5 resources (BIN-1, BIN-2, BIN-3).
// Oracle: the tree that the test writer serialised, never another reader.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkBinaryKv3Strings } from '../../src/lib/source2Kv3Walker.js';
import { check, fc } from './helpers/fc.js';
import { buildKv3V5, kv, TRAILER, TYPE } from './helpers/kv3.js';
import { countBlobs, treeArb, withoutBlobs } from './helpers/kv3Arb.js';

function walk(bytes) {
  const nodes = [];
  const strings = [];
  const result = walkBinaryKv3Strings(bytes, (node) => strings.push(node), { onNode: (node) => nodes.push(node) });
  return { nodes, strings, table: result.strings };
}

function assertMatchesOracle(built) {
  const walked = walk(built.bytes);
  assert.deepEqual(walked.table, built.strings);
  assert.deepEqual(
    walked.nodes.map((node) => ({ path: node.path, type: node.type, typeOffset: node.typeOffset })),
    built.nodes.map((node) => ({ path: node.path, type: node.type, typeOffset: node.typeOffset }))
  );
  const expectedStrings = built.nodes.filter((node) => node.slot);
  assert.deepEqual(
    walked.strings.map((node) => ({ path: node.path, value: node.value, slotOffset: node.slotOffset, stringId: node.stringId })),
    expectedStrings.map((node) => ({ path: node.path, value: node.slot.value, slotOffset: node.slot.offset, stringId: node.slot.id }))
  );
  // The reported offsets point at the real bytes: the type byte, and the int32 string id.
  const view = new DataView(built.bytes.buffer);
  for (const node of walked.nodes) assert.equal(built.bytes[node.typeOffset] & 0x3f, node.type);
  for (const node of walked.strings) assert.equal(view.getInt32(node.slotOffset, true), node.stringId);
}

test('BIN-1/2/3: the walker reports exactly the nodes, offsets and strings that were written (with and without blobs)', () => {
  check(fc.property(treeArb({ blobs: true }), (tree) => assertMatchesOracle(buildKv3V5(tree))), 300);
});

test('BIN-1: the 2-byte value count is read from header offset 64, not from the blob size at 60', () => {
  // A buffer-1 int16 array (values in bytes2) plus blobs makes header[60] (blob bytes) differ from header[64] (int16 count).
  const arb = fc.tuple(
    fc.array(fc.integer({ min: -32768, max: 32767 }), { minLength: 1, maxLength: 6 }),
    fc.array(fc.uint8Array({ minLength: 1, maxLength: 50 }), { minLength: 1, maxLength: 3 }),
    treeArb({ blobs: false })
  );
  check(fc.property(arb, ([int16s, blobs, base]) => {
    const tree = kv.obj([...base.entries, ['m_aux', kv.aux('int16', int16s)], ['m_str', kv.string('after')], ...blobs.map((blob, i) => [`blob${i}`, kv.blob(blob)])]);
    const built = buildKv3V5(tree);
    const view = new DataView(built.data.buffer);
    fc.pre(view.getInt32(60, true) !== view.getInt32(64, true));
    assert.ok(view.getInt32(64, true) >= int16s.length);
    assertMatchesOracle(built);
  }), 200);
});

test('BIN-2: blobs are skipped: the walk visits the same non-blob nodes, in order, as the blob-free tree', () => {
  check(fc.property(treeArb({ blobs: true }), (tree) => {
    fc.pre(countBlobs(tree) > 0);
    const types = (bytes) => walk(bytes).nodes.map((node) => node.type).filter((type) => type !== TYPE.BLOB);
    assert.deepEqual(types(buildKv3V5(tree).bytes), types(buildKv3V5(withoutBlobs(tree)).bytes));
    assert.deepEqual(walk(buildKv3V5(tree).bytes).strings.map((s) => s.value), walk(buildKv3V5(withoutBlobs(tree)).bytes).strings.map((s) => s.value));
  }), 150);
});

test('BIN-3: the trailer sits after the types and one length word per blob; a corrupted trailer is rejected', () => {
  const arb = fc.tuple(treeArb({ blobs: true }), fc.integer({ min: 0, max: 3 }), fc.integer({ min: 1, max: 255 }));
  check(fc.property(arb, ([tree, byteIndex, xor]) => {
    const built = buildKv3V5(tree);
    const blobCount = countBlobs(tree);
    const view = new DataView(built.bytes.buffer);
    // Locate the trailer from the writer's own bookkeeping: types end + 4 bytes per blob.
    const typesEnd = built.dataOffset + built.buffer2Start + built.typesStart + new DataView(built.data.buffer).getInt32(40, true);
    assert.equal(view.getUint32(typesEnd + 4 * blobCount, true), TRAILER);
    const broken = built.bytes.slice();
    broken[typesEnd + 4 * blobCount + byteIndex] ^= xor;
    assert.throws(() => walkBinaryKv3Strings(broken, () => {}), /trailer is invalid/);
  }), 150);
});

test('walker: a wrong blob count in the header is detected through the trailer position', () => {
  check(fc.property(treeArb({ blobs: true }), fc.integer({ min: 1, max: 3 }), (tree, extra) => {
    const built = buildKv3V5(tree);
    const broken = built.bytes.slice();
    const at = built.dataOffset + 56;
    const view = new DataView(broken.buffer);
    view.setInt32(at, view.getInt32(at, true) + extra, true);
    assert.throws(() => walkBinaryKv3Strings(broken, () => {}));
  }), 100);
});
