// APP-5, APP-6: the removals a user picked are stored in localStorage and shared by the Shop and Removal pages.
import assert from 'node:assert/strict';
import test from 'node:test';
import { REMOVAL_ID_ALIASES, REMOVAL_EDITS, releasedHeroes } from '../../src/lib/removalEdits.js';
import { KEPT_HEROES_KEY, loadKeptHeroes, loadRemovalSelection, pickRemovalsForYes, REMOVAL_SELECTION_KEY, saveKeptHeroes, saveRemovalSelection } from '../../src/lib/removalSelection.js';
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
const jsonAnything = fc.oneof(
  fc.array(fc.oneof(idArb, fc.integer(), fc.constant(null), fc.boolean(), fc.array(fc.string(), { maxLength: 2 }), fc.dictionary(fc.string({ maxLength: 3 }), fc.string({ maxLength: 3 }), { maxKeys: 2 })), { maxLength: 12 }),
  fc.jsonValue()
);

test('APP-5: whatever is stored (arrays with aliases/unknown/non-string entries, other JSON, garbage text), load returns distinct known ids and never throws', () => {
  const stored = fc.oneof(jsonAnything.map((value) => JSON.stringify(value)), fc.string({ maxLength: 30 }));
  check(fc.property(stored, (text) => withStorage({ items: { [REMOVAL_SELECTION_KEY]: text } }, () => {
    const loaded = loadRemovalSelection(KNOWN, REMOVAL_ID_ALIASES);
    assert.ok(Array.isArray(loaded));
    assert.equal(new Set(loaded).size, loaded.length);
    for (const id of loaded) assert.ok(typeof id === 'string' && KNOWN.has(id));
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    const expected = Array.isArray(parsed) ? sortedUnique(parsed.filter((x) => typeof x === 'string').map(resolve).filter((id) => KNOWN.has(id))) : [];
    assert.deepEqual([...loaded].sort(), expected);
  })), 500);
});

test('APP-5: every alias resolves to its target (and stale ids from earlier page versions are not lost)', () => {
  for (const [alias, target] of Object.entries(REMOVAL_ID_ALIASES)) {
    assert.ok(KNOWN.has(target), `alias ${alias} targets unknown ${target}`);
    withStorage({ items: { [REMOVAL_SELECTION_KEY]: JSON.stringify([alias, target]) } }, () => {
      assert.deepEqual(loadRemovalSelection(KNOWN, REMOVAL_ID_ALIASES), [target]);
    });
  }
});

test('APP-6: "Yes" keeps whatever was saved (even none) and picks every offered removal only when nothing was ever saved', () => {
  const arb = fc.tuple(fc.uniqueArray(fc.constantFrom(...KNOWN_LIST, 'bogus'), { maxLength: 10 }), fc.option(fc.array(idArb, { maxLength: 8 }), { nil: undefined }));
  check(fc.property(arb, ([offered, saved]) => withStorage({ items: saved === undefined ? {} : { [REMOVAL_SELECTION_KEY]: JSON.stringify(saved) } }, (storage) => {
    const before = storage.map.get(REMOVAL_SELECTION_KEY);
    const picked = pickRemovalsForYes(offered, KNOWN, REMOVAL_ID_ALIASES);
    if (saved === undefined) {
      // the Shop's own (catalog) order is kept: test/removalEdits.test.js 'Yes keeps the saved picks...' documents it
      assert.deepEqual(picked, offered.filter((id) => KNOWN.has(id)), 'absent: every offered known removal');
      assert.ok(storage.map.has(REMOVAL_SELECTION_KEY), 'absent: persisted');
    } else {
      assert.equal(storage.map.get(REMOVAL_SELECTION_KEY), before, 'present: key untouched');
    }
    // whatever Yes returns is exactly what Removal opens with
    assert.deepEqual([...picked].sort(), loadRemovalSelection(KNOWN, REMOVAL_ID_ALIASES));
  })), 300);
});

test('APP-5/6: blocked or full storage never throws; Yes then offers the known removals', () => {
  check(fc.property(fc.uniqueArray(fc.constantFrom(...KNOWN_LIST, 'bogus'), { maxLength: 10 }), fc.constantFrom('get', 'set', 'both'), (offered, mode) => withStorage({ failGet: mode !== 'set', failSet: mode !== 'get' }, () => {
    if (mode !== 'set') assert.deepEqual(loadRemovalSelection(KNOWN, REMOVAL_ID_ALIASES), []);
    assert.doesNotThrow(() => saveRemovalSelection(offered));
    assert.deepEqual(pickRemovalsForYes(offered, KNOWN, REMOVAL_ID_ALIASES), offered.filter((id) => KNOWN.has(id)));
  })), 100);
});

const HEROES = new Set(releasedHeroes().map((hero) => hero.id));
const HERO_LIST = [...HEROES];

test('Kept heroes: saved as sorted distinct ids under their own key, round-trip, and the card-pick key is never touched', () => {
  check(fc.property(fc.array(fc.constantFrom(...HERO_LIST), { maxLength: 20 }), fc.option(fc.string({ maxLength: 20 }), { nil: undefined }), (ids, picks) => withStorage({ items: picks === undefined ? {} : { [REMOVAL_SELECTION_KEY]: picks } }, (storage) => {
    const before = storage.map.get(REMOVAL_SELECTION_KEY);
    saveKeptHeroes(ids);
    assert.equal(KEPT_HEROES_KEY, 'custom-passive:removal-kept-heroes:v1');
    assert.deepEqual(JSON.parse(storage.map.get(KEPT_HEROES_KEY)), sortedUnique(ids));
    assert.deepEqual(loadKeptHeroes(HEROES), sortedUnique(ids));
    assert.equal(storage.map.get(REMOVAL_SELECTION_KEY), before);
  })), 200);
});

test('Kept heroes: load keeps only known ids (distinct, sorted), a missing or broken value means none kept, and a save keeps stored unknown ids', () => {
  const stored = fc.oneof(jsonAnything.map((value) => JSON.stringify(value)), fc.string({ maxLength: 30 }));
  check(fc.property(stored, fc.array(fc.constantFrom(...HERO_LIST), { maxLength: 6 }), (text, ids) => withStorage({ items: { [KEPT_HEROES_KEY]: text } }, (storage) => {
    const loaded = loadKeptHeroes(HEROES);
    assert.ok(Array.isArray(loaded));
    assert.deepEqual(loaded, sortedUnique(loaded));
    for (const id of loaded) assert.ok(HEROES.has(id), id);
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    const unknownStored = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && !HEROES.has(x)) : [];
    saveKeptHeroes(ids, HEROES);
    const after = JSON.parse(storage.map.get(KEPT_HEROES_KEY));
    for (const id of unknownStored) assert.ok(after.includes(id), `unknown id ${id} survives the save`);
    assert.deepEqual(after, sortedUnique(after));
    assert.deepEqual(loadKeptHeroes(HEROES), sortedUnique(ids));
  })), 300);
  withStorage({}, () => assert.deepEqual(loadKeptHeroes(HEROES), []));
  withStorage({ failGet: true, failSet: true }, () => {
    assert.deepEqual(loadKeptHeroes(HEROES), []);
    assert.doesNotThrow(() => saveKeptHeroes(HERO_LIST, HEROES));
  });
  // a hero disabled for a patch comes back Kept when the patch that lists it returns
  withStorage({ items: { [KEPT_HEROES_KEY]: JSON.stringify(['hero_gone', HERO_LIST[0]]) } }, (storage) => {
    assert.deepEqual(loadKeptHeroes(HEROES), [HERO_LIST[0]]);
    saveKeptHeroes([HERO_LIST[1]], HEROES);
    assert.deepEqual(JSON.parse(storage.map.get(KEPT_HEROES_KEY)), sortedUnique(['hero_gone', HERO_LIST[1]]));
    assert.deepEqual(loadKeptHeroes(new Set([...HEROES, 'hero_gone'])), sortedUnique(['hero_gone', HERO_LIST[1]]));
  });
});

