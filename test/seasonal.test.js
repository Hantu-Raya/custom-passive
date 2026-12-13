import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NPC_REMOVAL_META } from '../src/data/npcRemovalMeta.generated.js';
import { CARDS } from '../scripts/game-drift.mjs';
import { driftIssue, driftStatus, manifestPins } from '../scripts/lib/gameDrift.mjs';
import { seasonalNotes } from '../scripts/lib/gameDriftClassify.mjs';
import { readGameManifest, stalePakInputs } from '../scripts/lib/gameManifest.mjs';
import { REMOVAL_EDITS, buildRemovalFiles, dormantPicksText, splitBySeason } from '../src/lib/removalEdits.js';
import { SEASONAL, convarDefault, seasonalStates } from '../src/lib/removalRules.js';
import { loadRemovalSelection, saveRemovalSelection, REMOVAL_SELECTION_KEY } from '../src/lib/removalSelection.js';
import { withStorage } from './properties/helpers/storage.js';

const manifest = readGameManifest();
const loadFromDisk = async (target) => readFileSync(new URL(`../public/${target.templatePath}`, import.meta.url));
const SNOW = SEASONAL.snow;
// A made-up dump in GameTracking's convars.txt shape.
const convars = (snow) => [
  '_fov 0 (developmentonly clientdll defensive)',
  '\tAutomates fov command to server.',
  ...(snow === undefined ? [] : [`citadel_seasonal_snow ${snow} (gamedll clientdll replicated release)`, '\t<no description>']),
  'citadel_seasonal_snow_extra 5 (gamedll)',
  'citadel_seasonal_thanksgiving false (gamedll clientdll replicated release)',
  ''
].join('\n');

test('a season is dormant when pak01 lacks any of its files', () => {
  assert.deepEqual(seasonalStates(() => true).snow, { id: SNOW.id, state: 'active', missing: [] });
  const without = new Set([SNOW.files[1]]);
  assert.deepEqual(seasonalStates((file) => !without.has(file)).snow, { id: SNOW.id, state: 'dormant', missing: [SNOW.files[1]] });
  assert.deepEqual(seasonalStates(() => false).snow.missing, SNOW.files);
});

test('the convar default is read from its own line only', () => {
  assert.equal(convarDefault(convars('true'), 'citadel_seasonal_snow'), 'true');
  assert.equal(convarDefault(convars('false'), 'citadel_seasonal_snow'), 'false');
  assert.equal(convarDefault(convars(undefined), 'citadel_seasonal_snow'), null);
  assert.equal(convarDefault(convars('true'), 'citadel_seasonal_snow_extra'), '5');
});

test('a switch that turned off gives the seasonal note; one still on gives none', () => {
  const active = { snow: { id: SNOW.id, state: 'active' } };
  assert.deepEqual(seasonalNotes({ seasons: active, convars: convars('true') }), []);
  const [line] = seasonalNotes({ seasons: active, convars: convars('false') });
  assert.match(line, /^seasonal snow \(winter-2026, active\): citadel_seasonal_snow now defaults to false; the season may be over/);
  assert.match(seasonalNotes({ seasons: active, convars: convars(undefined) })[0], /citadel_seasonal_snow is gone/);
  assert.match(seasonalNotes({ seasons: active, convars: null })[0], /could not read DumpSource2\/convars\.txt/);
});

test('a dormant season says when its switch is back on and when its files come back', () => {
  const dormant = { snow: { id: SNOW.id, state: 'dormant' } };
  assert.deepEqual(seasonalNotes({ seasons: dormant, convars: convars('false') }), []);
  assert.match(seasonalNotes({ seasons: dormant, convars: convars('true') })[0], /defaults to true again; the season may be back/);
  const lines = seasonalNotes({ seasons: dormant, convars: convars('false'), changes: [{ path: SNOW.files[0], change: 'added' }, { path: 'scripts/npc_units.vdata_c', change: 'modified' }] });
  assert.deepEqual(lines, [`seasonal snow (winter-2026, dormant): ${SNOW.files[0]} is back`]);
});

test('the drift status carries the seasonal notes and the issue shows them', () => {
  const directory = new Map([...manifestPins(manifest)].filter(([, pin]) => pin.crc !== null).map(([file, pin]) => [file, { crc: pin.crc, size: pin.size }]));
  directory.set('scripts/npc_units.vdata_c', { crc: 'ffff', size: 1 });
  const seasonal = seasonalNotes({ seasons: { snow: { id: SNOW.id, state: 'active' } }, convars: convars('false') });
  const status = driftStatus({ manifest, directory, cards: CARDS, gt: { commit: 'abcdef0123', build: 9999 }, seasonal });
  assert.deepEqual(status.seasonal, seasonal);
  assert.match(driftIssue(status, CARDS), /## Seasonal\n\nA note, not a task[^\n]*\n\n- seasonal snow \(winter-2026, active\): citadel_seasonal_snow now defaults to false/);
  const quiet = driftStatus({ manifest, directory, cards: CARDS, gt: { commit: 'abcdef0123', build: 9999 } });
  assert.doesNotMatch(driftIssue(quiet, CARDS), /## Seasonal/);
});

test('a dormant card leaves the active list and keeps every other card as it was', () => {
  const cards = [{ id: 'trooper-effects', unit: 'troopers' }, { id: 'snow', unit: 'snow' }, { id: 'walker-effects', unit: 'walkers' }];
  const { active, dormant } = splitBySeason(cards, { snow: { state: 'dormant' } });
  assert.deepEqual(dormant, [cards[1]]);
  assert.deepEqual(active, [cards[0], cards[2]]);
  assert.deepEqual(splitBySeason(cards, { snow: { state: 'active' } }).active, cards);
  assert.deepEqual(splitBySeason(cards).active, cards);
});

test('the page says which saved picks are out of season', () => {
  assert.equal(dormantPicksText(['Snow']), 'Snow is out of season, so it is not built until its season returns. Your pick is kept for then.');
  assert.match(dormantPicksText(['Snow', 'Leaves', 'Fog']), /^Snow, Leaves and Fog are out of season, so they are not built/);
});

test('a saved pick of a dormant card does not fail the build', async () => {
  const dormantIds = new Set(['snow']);
  const withSnow = await buildRemovalFiles(['trooper-effects', 'snow'], loadFromDisk, { dormantIds });
  const without = await buildRemovalFiles(['trooper-effects'], loadFromDisk, { dormantIds });
  assert.deepEqual(withSnow.map((file) => file.path), without.map((file) => file.path));
  assert.ok(withSnow.every((file) => !SNOW.files.includes(file.path)));
  await assert.rejects(buildRemovalFiles(['snow'], loadFromDisk, { dormantIds }), /Pick at least one removal/);
});

test('a dormant pick stays saved; a retired id mapped to null is dropped', () => {
  withStorage({ items: { [REMOVAL_SELECTION_KEY]: JSON.stringify(['snow', 'trooper-effects']) } }, (storage) => {
    const active = new Set(['trooper-effects', 'walker-effects']);
    const dormant = loadRemovalSelection(new Set(['snow']));
    assert.deepEqual(loadRemovalSelection(active), ['trooper-effects']);
    assert.deepEqual(dormant, ['snow']);
    // What the Removal page saves after a toggle: the new active picks plus the dormant ones it found.
    saveRemovalSelection([...new Set(['walker-effects']), ...dormant]);
    assert.deepEqual(JSON.parse(storage.map.get(REMOVAL_SELECTION_KEY)), ['snow', 'walker-effects']);
    assert.deepEqual(loadRemovalSelection(new Set(['trooper-effects']), { snow: null }), []);
  });
});

test('a file pinned as absent is current while it stays absent and stale when it comes back', () => {
  const pinned = { sections: { removal: { inputs: [{ kind: 'pak', path: SNOW.files[0], crc: null, size: null, role: 'patched-from', units: ['snow'] }] } } };
  assert.deepEqual(stalePakInputs(pinned, new Map()), []);
  const [back] = stalePakInputs(pinned, new Map([[SNOW.files[0], { crc: 'abc', size: 3 }]]));
  assert.equal(back.was, null);
  assert.deepEqual(back.now, { crc: 'abc', size: 3 });
});

test('the generated data agrees with each season state', () => {
  const removal = manifest.sections.removal.inputs;
  for (const [unit, entry] of Object.entries(SEASONAL)) {
    const season = NPC_REMOVAL_META.seasonal[unit];
    assert.ok(season, `no seasonal state for ${unit}; run the generator`);
    assert.equal(season.id, entry.id);
    const built = Object.values(NPC_REMOVAL_META.fileOverrides[unit] || {}).flat().map((file) => file.path).sort();
    const pinned = removal.filter((input) => entry.files.includes(input.path));
    if (season.state === 'active') {
      assert.deepEqual(built, [...entry.files].sort());
      assert.ok(pinned.every((input) => input.crc !== null));
      assert.ok(REMOVAL_EDITS.some((card) => card.unit === unit));
    } else {
      assert.deepEqual(built, []);
      assert.deepEqual(pinned.map((input) => input.path).sort(), [...entry.files].sort());
      assert.ok(!REMOVAL_EDITS.some((card) => card.unit === unit));
    }
  }
});
