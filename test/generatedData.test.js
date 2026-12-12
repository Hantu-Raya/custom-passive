import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DEADLOCK_ITEMS, PASSIVE_FLAG_TYPE_OFFSETS, TIER_COSTS } from '../src/data/deadlockItems.generated.js';
import { DEADLOCK_ITEM_IDS } from '../src/data/deadlockItemIds.generated.js';
import { PASSIVE_FLAG_TYPE_OFFSETS as OFFSETS_MODULE } from '../src/data/passiveFlagOffsets.generated.js';
import { NPC_REMOVAL } from '../src/data/npcRemoval.generated.js';
import { NPC_REMOVAL_META } from '../src/data/npcRemovalMeta.generated.js';
import { NPC_REMOVAL_UNITS } from '../src/data/npcRemovalUnits.generated.js';
import { deadlockItemIdsSource, deadlockItemsSource, passiveFlagOffsetsSource } from '../scripts/lib/generatedItemData.mjs';
import { npcRemovalAllSource, npcRemovalMetaSource, npcRemovalUnitsSource } from '../scripts/lib/npcRemovalSource.mjs';

const text = async (file) => (await readFile(new URL(`../src/data/${file}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');

test('the committed item data files are what the generator writes for the committed catalog', async () => {
  assert.equal(await text('deadlockItems.generated.js'), deadlockItemsSource(DEADLOCK_ITEMS, TIER_COSTS));
  assert.equal(await text('passiveFlagOffsets.generated.js'), passiveFlagOffsetsSource(PASSIVE_FLAG_TYPE_OFFSETS));
  assert.equal(await text('deadlockItemIds.generated.js'), deadlockItemIdsSource(DEADLOCK_ITEMS));
  assert.equal(OFFSETS_MODULE, PASSIVE_FLAG_TYPE_OFFSETS, 'the catalog module re-exports the offsets module');
  assert.deepEqual([...DEADLOCK_ITEM_IDS], DEADLOCK_ITEMS.map((item) => item.id).sort());
});

test('the committed Removal data files are what the generator writes, and recombine into NPC_REMOVAL', async () => {
  const { units, ...meta } = NPC_REMOVAL;
  assert.deepEqual(units, NPC_REMOVAL_UNITS);
  assert.deepEqual(meta, { ...NPC_REMOVAL_META });
  assert.equal(await text('npcRemovalMeta.generated.js'), npcRemovalMetaSource(NPC_REMOVAL_META));
  assert.equal(await text('npcRemovalUnits.generated.js'), npcRemovalUnitsSource(NPC_REMOVAL_UNITS));
  assert.equal(await text('npcRemoval.generated.js'), npcRemovalAllSource());
});
