// V5: a string-typed flag is patched by writing the string id of "true"/"false". When the template's string table has
// no such word the id was -1, i.e. the empty string, and a "selected" item was silently written as unselected-looking
// garbage. A template that cannot express both words must be rejected when it is read for patching.
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPassiveVdataBytes } from '../../src/lib/passiveFlagTemplate.js';
import { readPassiveFlagSelectedItemIds, readPassiveFlagTemplate } from '../../src/lib/source2PassiveFlags.js';
import { check, fc } from './helpers/fc.js';
import { buildKv3V5, kv } from './helpers/kv3.js';
import { abilitiesArb, abilitiesTree } from './helpers/passiveTree.js';

const PLAIN = { aux: false, blobs: false, empty: false };

test('V5: every id written into a string flag exists in the template (both words present), or the template is rejected', () => {
  const arb = fc.tuple(abilitiesArb(PLAIN), fc.boolean(), fc.boolean());
  check(fc.property(arb, ([{ ids, selected, noise }, addTrue, addFalse]) => {
    const tree = abilitiesTree(ids, selected, noise, { flagStyle: 'string' });
    const words = [...(addTrue ? ['true'] : []), ...(addFalse ? ['false'] : [])];
    if (words.length) tree.entries.push(['m_words', kv.typed('string', words)]);
    const built = buildKv3V5(tree);
    const present = new Set(built.strings);
    if (present.has('true') && present.has('false')) {
      const { offsets } = readPassiveFlagTemplate(built.bytes, ids);
      const out = buildPassiveVdataBytes({ templateBytes: built.bytes, selectedItemIds: ids, offsets });
      assert.deepEqual([...readPassiveFlagSelectedItemIds(out, ids)], [...ids].sort());
    } else {
      assert.throws(() => readPassiveFlagTemplate(built.bytes, ids), /"true" and "false"/);
      // reading the selection never needs to patch, so it stays possible
      assert.deepEqual([...readPassiveFlagSelectedItemIds(built.bytes, ids)], [...selected].sort());
    }
  }), 150);
});
