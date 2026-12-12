// V6: patching overwrites a flag's whole type byte with 13/14. If that byte carried the 0x80 type-flag bit, a flag
// byte follows it and the overwrite would turn that byte into a bogus type. The reader must refuse such a template.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPassiveFlagTemplate } from '../../src/lib/source2PassiveFlags.js';
import { check, fc } from './helpers/fc.js';
import { buildKv3V5, kv } from './helpers/kv3.js';
import { abilitiesArb, abilitiesTree, FLAG_KEY } from './helpers/passiveTree.js';

test('V6: a flag whose type byte has the 0x80 bit set is rejected; the same template without it is accepted', () => {
  const arb = fc.tuple(abilitiesArb({ aux: false, blobs: false, empty: false }), fc.nat(), fc.integer({ min: 1, max: 255 }));
  check(fc.property(arb, ([{ ids, selected, noise }, pick, typeFlag]) => {
    const target = ids[pick % ids.length];
    const withFlag = (flag) => {
      const tree = abilitiesTree(ids, selected, noise);
      const record = tree.entries.find(([key]) => key === target)[1];
      record.entries = record.entries.map(([key, node]) => (key === FLAG_KEY ? [key, kv.bool(selected.has(target), false, flag)] : [key, node]));
      return buildKv3V5(tree).bytes;
    };
    assert.doesNotThrow(() => readPassiveFlagTemplate(withFlag(undefined), ids));
    assert.throws(() => readPassiveFlagTemplate(withFlag(typeFlag), ids), /type flags/);
  }), 100);
});
