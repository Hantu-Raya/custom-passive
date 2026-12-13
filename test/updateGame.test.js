import assert from 'node:assert/strict';
import test from 'node:test';
import { generatorsToRun, isAllowedChange } from '../scripts/update-game.mjs';
import { pinsDiff } from '../scripts/lib/removalPins.mjs';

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

