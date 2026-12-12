// BIN-11 and friends: the passive-flag template reader/writer over synthetic abilities-shaped resources.
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPassiveVdataBytes } from '../../src/lib/passiveFlagTemplate.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagSelectedItemIds, readPassiveFlagTemplate } from '../../src/lib/source2PassiveFlags.js';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { buildKv3V5, kv } from './helpers/kv3.js';
import { abilitiesArb, abilitiesTree, FLAG_KEY } from './helpers/passiveTree.js';

const PLAIN = { aux: false, blobs: false, empty: false };

test('BIN-11: every record offset points at its own flag byte, and the selection read back is the selection written', () => {
  check(fc.property(abilitiesArb(PLAIN), ({ ids, selected, noise }) => {
    const built = buildKv3V5(abilitiesTree(ids, selected, noise));
    const flagNodes = built.nodes.filter((node) => node.path.length === 2 && node.path[1] === FLAG_KEY);
    const scanned = readPassiveFlagTemplate(built.bytes, ids);
    assert.deepEqual(Object.keys(scanned.offsets).sort(), [...ids].sort());
    for (const node of flagNodes) assert.equal(scanned.offsets[node.path[0]], node.typeOffset);
    assert.deepEqual([...scanned.selectedItemIds], [...selected].sort());
    assert.deepEqual([...readPassiveFlagSelectedItemIds(built.bytes, ids)], [...selected].sort());
  }), 200);
});

test('BIN-11: build -> read round-trips any selection and never mutates the template', () => {
  const arb = fc.tuple(abilitiesArb(PLAIN), fc.array(fc.boolean(), { minLength: 8, maxLength: 8 }));
  check(fc.property(arb, ([{ ids, selected, noise }, picks]) => {
    const built = buildKv3V5(abilitiesTree(ids, selected, noise));
    const before = built.bytes.slice();
    const { offsets } = readPassiveFlagTemplate(built.bytes, ids);
    const wanted = ids.filter((_, index) => picks[index]);
    const out = buildPassiveVdataBytes({ templateBytes: built.bytes, selectedItemIds: wanted, offsets });
    assert.ok(bytesEqual(built.bytes, before), 'template was mutated');
    assert.deepEqual([...readPassiveFlagSelectedItemIds(out, ids)], [...wanted].sort());
    // only flag bytes may differ
    const changed = [];
    out.forEach((byte, index) => { if (byte !== before[index]) changed.push(index); });
    for (const index of changed) assert.ok(Object.values(offsets).includes(index), `byte ${index} changed but is not a flag byte`);
  }), 150);
});

test('BIN-11: a template missing the flag of any subset of items is rejected, naming the missing ids', () => {
  const arb = fc.tuple(fc.uniqueArray(fc.integer({ min: 0, max: 99 }).map((n) => `id${n}`), { minLength: 1, maxLength: 12 }), fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }));
  check(fc.property(arb, ([ids, keep]) => {
    const offsets = {};
    ids.forEach((id, index) => { if (keep[index]) offsets[id] = index; });
    const missing = ids.filter((id) => !(id in offsets));
    if (missing.length === 0) {
      assert.doesNotThrow(() => assertCompletePassiveFlagOffsets(offsets, ids));
      return;
    }
    assert.throws(() => assertCompletePassiveFlagOffsets(offsets, ids), (error) => {
      assert.match(error.message, new RegExp(`for ${missing.length} item${missing.length === 1 ? '' : 's'}:`));
      for (const id of missing.slice(0, 5)) assert.ok(error.message.includes(id));
      return true;
    });
  }), 200);
});

test('BIN-11: a flag that is not a boolean (or a "true"/"false" string) makes the template unusable', () => {
  const badFlag = fc.oneof(
    fc.integer().map(kv.int32),
    fc.double({ noNaN: true }).map((v) => kv.double(v, true)),
    fc.constant(kv.null()),
    fc.constantFrom('yes', 'TRUE', '1').map(kv.string),
    fc.constant(kv.obj([]))
  );
  check(fc.property(abilitiesArb(PLAIN), badFlag, fc.nat(), ({ ids, selected, noise }, bad, pick) => {
    const tree = abilitiesTree(ids, selected, noise);
    const record = tree.entries.find(([key]) => key === ids[pick % ids.length])[1];
    record.entries = record.entries.map(([key, node]) => (key === FLAG_KEY ? [key, bad] : [key, node]));
    const built = buildKv3V5(tree);
    assert.throws(() => readPassiveFlagTemplate(built.bytes, ids), /Template flag for .* expected boolean|expected true\/false/);
  }), 150);
});

test('BIN-11: string-typed flags read back and patch like boolean flags', () => {
  check(fc.property(abilitiesArb(PLAIN), ({ ids, selected, noise }) => {
    // the string table must contain both words, as in a real template
    const tree = abilitiesTree(ids, selected, noise, { flagStyle: 'string' });
    tree.entries.push(['m_words', kv.typed('string', ['true', 'false'])]);
    const built = buildKv3V5(tree);
    const { offsets, selectedItemIds } = readPassiveFlagTemplate(built.bytes, ids);
    assert.deepEqual([...selectedItemIds], [...selected].sort());
    const flipped = ids.filter((id) => !selected.has(id));
    const out = buildPassiveVdataBytes({ templateBytes: built.bytes, selectedItemIds: flipped, offsets });
    assert.deepEqual([...readPassiveFlagSelectedItemIds(out, ids)], [...flipped].sort());
  }), 100);
});
