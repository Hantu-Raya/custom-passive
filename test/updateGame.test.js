import assert from 'node:assert/strict';
import test from 'node:test';
import { generatorsToRun, isAllowedChange } from '../scripts/update-game.mjs';
import { pinsDiff } from '../scripts/lib/removalPins.mjs';
import { OWNER_PIN_KEY, RELEASED_PIN_KEY } from '../src/lib/removalRules.js';

test('an update may change only generated files and the pins', () => {
  for (const ok of ['src/data/npcRemovalMeta.generated.js', 'src/data/gameManifest.generated.json', 'public/templates/removal/scripts/npc_units.vdata_c.template',
    'public/assets/removal/fonts/jost-medium.woff2', 'test/fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', 'scripts/removalPins.json']) {
    assert.ok(isAllowedChange(ok), ok);
  }
  for (const bad of ['src/lib/removalEdits.js', 'scripts/generate-removal-template.mjs', 'AGENTS.md', 'e2e/__screenshots__/visual.spec.js/compact.png', 'src/data/notes.js']) {
    assert.ok(!isAllowedChange(bad), bad);
  }
});

test('a stale section reruns itself and every generator after it', () => {
  const sections = (set, options) => generatorsToRun(new Set(set), options).map((generator) => generator.section);
  assert.deepEqual(sections([]), []);
  assert.deepEqual(sections(['removal']), ['removal']);
  assert.deepEqual(sections(['presets']), ['presets', 'removal']);
  assert.deepEqual(sections(['data', 'removal']), ['data', 'presets', 'removal']);
  assert.deepEqual(sections([], { force: true }), ['data', 'presets', 'removal']);
});

test('a pins change is "explained" only when every new record is a hero-bound weapon and nothing else moved', () => {
  const pinned = { 'heroes.gun': { a: 9, b: 9 }, 'heroes.zipline': { z: 4 } };
  const bindable = new Set(['heroes.gun']);
  const bound = new Set(['c']);
  assert.deepEqual(pinsDiff(pinned, pinned, bound, bindable), {});
  assert.deepEqual(pinsDiff(pinned, { ...pinned, 'heroes.gun': { a: 9, b: 9, c: 9 } }, bound, bindable)['heroes.gun'], { added: { c: 9 }, removed: {}, changed: {}, explained: true });
  // Not bound to a hero: an ability firing through a weapon record, which must not be blanked unseen.
  assert.equal(pinsDiff(pinned, { ...pinned, 'heroes.gun': { a: 9, b: 9, d: 9 } }, bound, bindable)['heroes.gun'].explained, false);
  // A changed field count or a removed record always needs the owner.
  assert.equal(pinsDiff(pinned, { ...pinned, 'heroes.gun': { a: 8, b: 9, c: 9 } }, bound, bindable)['heroes.gun'].explained, false);
  assert.equal(pinsDiff(pinned, { ...pinned, 'heroes.gun': { a: 9, c: 9 } }, bound, bindable)['heroes.gun'].explained, false);
  // Edits that are not bindable are never explained, and without heroes.vdata nothing is.
  assert.equal(pinsDiff(pinned, { ...pinned, 'heroes.zipline': { z: 4, c: 4 } }, bound, bindable)['heroes.zipline'].explained, false);
  assert.equal(pinsDiff(pinned, { ...pinned, 'heroes.gun': { a: 9, b: 9, c: 9 } }, null, bindable)['heroes.gun'].explained, false);
});

test('a unit effect found by name pattern: camps shaped like the pinned ones may come and go; nothing else is explained', () => {
  const pinned = { 'units.jungle.death': { neutral_a: 1, neutral_b: 1, neutral_sinners_sacrifice: 0 }, 'units.troopers.tracers': { trooper_normal: 2 } };
  const patternKeys = new Set(['units.jungle.death']);
  const diff = (current) => pinsDiff(pinned, { ...pinned, ...current }, null, new Set(), { patternKeys });
  assert.equal(diff({ 'units.jungle.death': { neutral_a: 1, neutral_b: 1, neutral_sinners_sacrifice: 0, neutral_c: 1 } })['units.jungle.death'].explained, true);
  assert.equal(diff({ 'units.jungle.death': { neutral_a: 1, neutral_sinners_sacrifice: 0 } })['units.jungle.death'].explained, true, 'a camp left the game');
  assert.equal(diff({ 'units.jungle.death': { neutral_a: 1, neutral_b: 1, neutral_sinners_sacrifice: 0, neutral_c: 3 } })['units.jungle.death'].explained, false, 'a new shape');
  assert.equal(diff({ 'units.jungle.death': { neutral_a: 2, neutral_b: 1, neutral_sinners_sacrifice: 0 } })['units.jungle.death'].explained, false, 'a count changed');
  assert.equal(diff({ 'units.troopers.tracers': { trooper_normal: 2, trooper_new: 2 } })['units.troopers.tracers'].explained, false, 'fixed records never');
});

test('the pins file covers every unit effect with at least one record that has it', async () => {
  const { readFile } = await import('node:fs/promises');
  const pins = JSON.parse(await readFile(new URL('../scripts/removalPins.json', import.meta.url), 'utf8'));
  const unitKeys = Object.keys(pins).filter((key) => key.startsWith('units.'));
  assert.ok(unitKeys.length >= 20, unitKeys.length);
  for (const key of unitKeys) assert.ok(Object.values(pins[key]).some((count) => count > 0), key);
});


test('hero ownership pins: a new hero-bound gun or a newly Released hero is explained; a gun changing owner or a new gun with no owner stops', () => {
  const pinned = {
    'heroes.gun': { gun_a: 9, gun_base: 9 },
    [OWNER_PIN_KEY]: { gun_a: 'hero_a', gun_base: null },
    [RELEASED_PIN_KEY]: { hero_a: 1 }
  };
  const bindable = new Set(['heroes.gun']);
  const additiveKeys = new Set([OWNER_PIN_KEY, RELEASED_PIN_KEY]);
  // `bound` = heroes.vdata bindings plus the hand-kept owner table; hero_b's gun is bound, gun_swap is in the table.
  const bound = new Set(['gun_b', 'gun_swap']);
  const diff = (current) => pinsDiff(pinned, { ...pinned, ...current }, bound, bindable, { additiveKeys });
  const verdicts = (current) => Object.fromEntries(Object.entries(diff(current)).map(([key, entry]) => [key, entry.explained]));

  assert.deepEqual(diff({}), {});
  // A new gun bound to a hero (or in the hand table), and a newly Released hero, need nobody.
  assert.deepEqual(verdicts({
    'heroes.gun': { gun_a: 9, gun_base: 9, gun_b: 9 }, [OWNER_PIN_KEY]: { gun_a: 'hero_a', gun_base: null, gun_b: 'hero_b' }, [RELEASED_PIN_KEY]: { hero_a: 1, hero_b: 1 }
  }), { 'heroes.gun': true, [OWNER_PIN_KEY]: true, [RELEASED_PIN_KEY]: true });
  assert.deepEqual(verdicts({
    'heroes.gun': { gun_a: 9, gun_base: 9, gun_swap: 9 }, [OWNER_PIN_KEY]: { gun_a: 'hero_a', gun_base: null, gun_swap: 'hero_a' }
  }), { 'heroes.gun': true, [OWNER_PIN_KEY]: true });
  // A gun changing owner stops, whether to another hero or from no hero to a hero.
  assert.deepEqual(diff({ [OWNER_PIN_KEY]: { gun_a: 'hero_b', gun_base: null } })[OWNER_PIN_KEY], { added: {}, removed: {}, changed: { gun_a: ['hero_a', 'hero_b'] }, explained: false });
  assert.equal(diff({ [OWNER_PIN_KEY]: { gun_a: 'hero_a', gun_base: 'hero_a' } })[OWNER_PIN_KEY].explained, false);
  // A new gun with no owner and no hand-table entry stops, in both keys.
  assert.deepEqual(verdicts({
    'heroes.gun': { gun_a: 9, gun_base: 9, gun_x: 9 }, [OWNER_PIN_KEY]: { gun_a: 'hero_a', gun_base: null, gun_x: null }
  }), { 'heroes.gun': false, [OWNER_PIN_KEY]: false });
  // A gun or a Released hero going away stops too.
  assert.equal(diff({ [OWNER_PIN_KEY]: { gun_base: null } })[OWNER_PIN_KEY].explained, false);
  assert.equal(diff({ [RELEASED_PIN_KEY]: {} })[RELEASED_PIN_KEY].explained, false);
});
