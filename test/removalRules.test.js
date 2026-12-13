import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NPC_REMOVAL_UNITS } from '../src/data/npcRemovalUnits.generated.js';
import { UNITS, collectUnitSlots, unitPinKey, unitsMatchingPins } from '../src/lib/removalRules.js';

const template = new Uint8Array(readFileSync(new URL('../public/templates/removal/scripts/npc_units.vdata_c.template', import.meta.url)));
const pinned = JSON.parse(readFileSync(new URL('../scripts/removalPins.json', import.meta.url), 'utf8'));

// The page (own-game mode) and the generator share these rules: run on the committed template they must find
// exactly the committed slots, which is what the generator wrote.
test('the shared rules find the committed slots in the committed template', () => {
  const { slots, pins } = collectUnitSlots(template);
  assert.deepEqual(JSON.parse(JSON.stringify(slots)), JSON.parse(JSON.stringify(NPC_REMOVAL_UNITS)));
  assert.equal(Object.values(slots).flatMap((effects) => Object.values(effects).flat()).length, 484);
  for (const key of Object.keys(pins)) assert.deepEqual(pins[key], pinned[key], key);
  assert.deepEqual(Object.values(unitsMatchingPins(pins, pinned)), UNITS.map(() => true));
});

test('a unit whose counts moved no longer matches its pins; the others still do', () => {
  const { pins } = collectUnitSlots(template);
  const moved = { ...pins, [unitPinKey('walkers', 'stagger')]: { ...pins[unitPinKey('walkers', 'stagger')], npc_boss_tier2: 0 } };
  const result = unitsMatchingPins(moved, pinned);
  assert.deepEqual(result.walkers, [unitPinKey('walkers', 'stagger')]);
  assert.equal(result.troopers, true);
  const gone = Object.fromEntries(Object.entries(pins).filter(([key]) => !key.startsWith('units.troopers.')));
  assert.equal(unitsMatchingPins(gone, pinned).troopers.length, 3);
});

test('the rules module stays browser-safe (no Node imports)', () => {
  const source = readFileSync(new URL('../src/lib/removalRules.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/lib/lz4Block.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /from 'node:|require\(/);
});
