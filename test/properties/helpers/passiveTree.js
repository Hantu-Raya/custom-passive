// Synthetic "abilities.vdata_c"-shaped trees: one object per item id holding m_bShowInPassiveItemsArea, with noise.
import fc from 'fast-check';
import { kv } from './kv3.js';
import { keyArb, textArb, treeArb } from './kv3Arb.js';

export const FLAG_KEY = 'm_bShowInPassiveItemsArea';

export const idsArb = fc.uniqueArray(
  fc.array(fc.constantFrom(...'abcdefgh_0123'), { minLength: 2, maxLength: 8 }).map((chars) => `upgrade_${chars.join('')}`),
  { minLength: 1, maxLength: 8 }
);

// noise keys must not collide with the flag key or with ids
const noiseArb = (options) => treeArb(options).map((tree) => kv.obj(tree.entries.filter(([key]) => key !== FLAG_KEY && !key.startsWith('upgrade_'))));

// flags: { [id]: true | false }. Returns the tree to feed buildKv3V5.
export function abilitiesTree(ids, selected, noise, { flagStyle = 'bool' } = {}) {
  const records = ids.map((id, index) => {
    const value = selected.has(id);
    const flag = flagStyle === 'string' ? kv.string(value ? 'true' : 'false') : kv.bool(value);
    const inner = noise[index % noise.length];
    return [id, kv.obj([['m_noise', inner], [FLAG_KEY, flag], ['m_tail', kv.int32(index)]])];
  });
  // A flag outside any record, and a record-looking key outside of the root's members, must be ignored.
  return kv.obj([[FLAG_KEY, kv.bool(true)], ['m_header', noise[0]], ...records]);
}

export function abilitiesArb(options = {}) {
  return fc.tuple(idsArb, fc.array(noiseArb(options), { minLength: 1, maxLength: 3 }), fc.array(fc.boolean(), { minLength: 8, maxLength: 8 }))
    .map(([ids, noise, picks]) => ({ ids, selected: new Set(ids.filter((_, index) => picks[index])), noise }));
}

export { keyArb, textArb };
