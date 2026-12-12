// V1: scanPassiveFlags used header offset 60 (blob total size) for the 2-byte value count, while the walker (and the
// format) use 64. Any KV3 with blobs or with int16 values in buffer 1 was misparsed. The scanner now sits on the
// walker, so both readers share one parser; these properties pin that for the inputs that used to differ.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPassiveFlagSelectedItemIds, readPassiveFlagTemplate } from '../../src/lib/source2PassiveFlags.js';
import { check, fc } from './helpers/fc.js';
import { buildKv3V5, kv } from './helpers/kv3.js';
import { abilitiesArb, abilitiesTree, FLAG_KEY } from './helpers/passiveTree.js';

function assertScanMatches(built, ids, selected) {
  const flagNodes = built.nodes.filter((node) => node.path.length === 2 && node.path[1] === FLAG_KEY);
  const scanned = readPassiveFlagTemplate(built.bytes, ids);
  for (const node of flagNodes) assert.equal(scanned.offsets[node.path[0]], node.typeOffset);
  assert.deepEqual([...scanned.selectedItemIds], [...selected].sort());
  assert.deepEqual([...readPassiveFlagSelectedItemIds(built.bytes, ids)], [...selected].sort());
}

test('V1: scanning agrees with the writer for any tree: aux int16 values, blobs, empty strings, flagged types', () => {
  check(fc.property(abilitiesArb({ aux: true, blobs: true, empty: true }), ({ ids, selected, noise }) => {
    assertScanMatches(buildKv3V5(abilitiesTree(ids, selected, noise)), ids, selected);
  }), 300);
});

test('V1: header[60] (blob bytes) != header[64] (int16 count) is read correctly', () => {
  const arb = fc.tuple(abilitiesArb({ aux: false, blobs: false }), fc.array(fc.integer({ min: -32768, max: 32767 }), { minLength: 1, maxLength: 5 }), fc.uint8Array({ minLength: 1, maxLength: 30 }));
  check(fc.property(arb, ([{ ids, selected, noise }, int16s, blob]) => {
    const tree = abilitiesTree(ids, selected, noise);
    tree.entries.unshift(['m_ints', kv.aux('int16', int16s)], ['m_blob', kv.blob(blob)]);
    const built = buildKv3V5(tree);
    const view = new DataView(built.data.buffer);
    fc.pre(view.getInt32(60, true) !== view.getInt32(64, true));
    assertScanMatches(built, ids, selected);
  }), 150);
});
