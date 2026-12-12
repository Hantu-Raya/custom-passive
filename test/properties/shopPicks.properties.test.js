// APP-4: Removal's automatic build must use the preset the Shop saved (it was always Passive Only).
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEADLOCK_ITEMS } from '../../src/data/deadlockItems.generated.js';
import { getPresetTemplate, PRESET_TEMPLATE_IDS } from '../../src/lib/presetTemplates.js';
import { DEFAULT_SHOP_PRESET_ID, loadShopPicks, loadShopPresetId, SHOP_PRESET_KEY, SHOP_SELECTION_KEY, storeShopPresetId } from '../../src/lib/shopBuild.js';
import { check, fc } from './helpers/fc.js';
import { withStorage } from './helpers/storage.js';

const PRESET_IDS = Object.values(PRESET_TEMPLATE_IDS);
const ITEM_IDS = DEADLOCK_ITEMS.map((item) => item.id);

test('APP-4: a stored preset id comes back from loadShopPicks together with the saved picks', () => {
  const arb = fc.tuple(fc.constantFrom(...PRESET_IDS), fc.subarray(ITEM_IDS, { maxLength: 12 }));
  check(fc.property(arb, ([presetId, picks]) => withStorage({}, (storage) => {
    storeShopPresetId(presetId);
    storage.map.set(SHOP_SELECTION_KEY, JSON.stringify(picks));
    const loaded = loadShopPicks();
    assert.equal(loaded.saved, true);
    assert.equal(loaded.preset.id, presetId);
    assert.deepEqual(loaded.ids, [...new Set(picks)].sort());
  })), 200);
});

test('APP-4: unknown ids, missing keys, junk or throwing storage give Passive Only and the preset defaults, and invalid ids are never stored', () => {
  const junk = fc.oneof(fc.string({ maxLength: 12 }), fc.constantFrom('__proto__', 'constructor', 'toString'), fc.constant(''));
  check(fc.property(junk, (id) => withStorage({}, (storage) => {
    fc.pre(!PRESET_IDS.includes(id));
    storeShopPresetId(id);
    assert.equal(storage.map.has(SHOP_PRESET_KEY), false, 'invalid id stored');
    storage.map.set(SHOP_PRESET_KEY, id);
    assert.equal(loadShopPresetId(), DEFAULT_SHOP_PRESET_ID);
  })), 200);
  for (const failGet of [true, false]) {
    withStorage({ failGet, failSet: true }, () => {
      assert.equal(loadShopPresetId(), DEFAULT_SHOP_PRESET_ID);
      assert.doesNotThrow(() => storeShopPresetId(PRESET_IDS[0]));
      const picks = loadShopPicks();
      assert.equal(picks.saved, false);
      assert.equal(picks.preset.id, DEFAULT_SHOP_PRESET_ID);
      assert.deepEqual(picks.ids, [...getPresetTemplate(DEFAULT_SHOP_PRESET_ID).presetItemIds].sort());
    });
  }
});

test('APP-4: whatever is saved for the picks, loadShopPicks returns distinct valid item ids, sorted, and never throws', () => {
  const stored = fc.oneof(fc.jsonValue().map((v) => JSON.stringify(v)), fc.string({ maxLength: 20 }), fc.array(fc.oneof(fc.constantFrom(...ITEM_IDS.slice(0, 5)), fc.string({ maxLength: 5 }), fc.integer(), fc.constant(null))).map((v) => JSON.stringify(v)));
  check(fc.property(stored, (text) => withStorage({ items: { [SHOP_SELECTION_KEY]: text } }, () => {
    const loaded = loadShopPicks();
    assert.ok(Array.isArray(loaded.ids) && new Set(loaded.ids).size === loaded.ids.length);
    for (const id of loaded.ids) assert.ok(ITEM_IDS.includes(id));
    assert.deepEqual(loaded.ids, [...loaded.ids].sort());
    if (!loaded.saved) assert.deepEqual(loaded.ids, [...getPresetTemplate(DEFAULT_SHOP_PRESET_ID).presetItemIds].sort());
  })), 300);
});
