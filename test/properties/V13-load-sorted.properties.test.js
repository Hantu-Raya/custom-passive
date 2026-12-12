// V13: saveRemovalSelection stores sorted ids but loadRemovalSelection returned them in stored order (documented nowhere).
import assert from 'node:assert/strict';
import test from 'node:test';
import { REMOVAL_ID_ALIASES, REMOVAL_EDITS } from '../../src/lib/removalEdits.js';
import { loadRemovalSelection, pickRemovalsForYes, REMOVAL_SELECTION_KEY, saveRemovalSelection } from '../../src/lib/removalSelection.js';
import { check, fc } from './helpers/fc.js';
import { withStorage } from './helpers/storage.js';

const KNOWN = new Set(REMOVAL_EDITS.map((edit) => edit.id));
const KNOWN_LIST = [...KNOWN];
const ALIAS_KEYS = Object.keys(REMOVAL_ID_ALIASES);
const sortedUnique = (list) => [...new Set(list)].sort();
const resolve = (id) => REMOVAL_ID_ALIASES[id] || id;

const idArb = fc.oneof(
  fc.constantFrom(...KNOWN_LIST),
  fc.constantFrom(...ALIAS_KEYS),
  fc.constantFrom('__proto__', 'constructor', 'toString', 'hasOwnProperty', 'unknown', ''),
  fc.string({ maxLength: 8 })
);
test('V13: load returns the ids sorted, so load(save(ids)) is the sorted distinct known ids', () => {
  check(fc.property(fc.array(idArb, { maxLength: 12 }), fc.boolean(), (ids, reversedStorage) => withStorage({}, (storage) => {
    saveRemovalSelection(ids);
    const stored = JSON.parse(storage.map.get(REMOVAL_SELECTION_KEY));
    assert.deepEqual(stored, sortedUnique(ids));
    if (reversedStorage) storage.map.set(REMOVAL_SELECTION_KEY, JSON.stringify([...stored].reverse()));
    const loaded = loadRemovalSelection(KNOWN, REMOVAL_ID_ALIASES);
    assert.deepEqual(loaded, sortedUnique(ids.map(resolve).filter((id) => KNOWN.has(id))));
  })), 300);
});

