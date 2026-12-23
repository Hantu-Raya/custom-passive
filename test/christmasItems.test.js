import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { DEADLOCK_ITEMS } from '../src/data/deadlockItems.generated.js';
import { PRESET_TEMPLATES } from '../src/lib/presetTemplates.js';

const CHRISTMAS = DEADLOCK_ITEMS.filter((item) => item.season === 'christmas');
const publicFile = (path) => new URL(`../public/${path}`, import.meta.url);

test('the Christmas Broker items are in the catalog, marked by season, with their icons and texts', () => {
  assert.equal(CHRISTMAS.length, 69);
  for (const item of CHRISTMAS) {
    assert.match(item.imagePath, /^items\/seasonal\/christmas\//, item.id);
    assert.ok(existsSync(publicFile(item.iconUrl)), item.iconUrl);
    assert.ok(item.description.length > 0, item.id);
  }
  assert.ok(existsSync(publicFile('assets/deadlock/panorama/images/seasonal/2026/xmas_broker_icon_blk_psd.webp')));
});

test('only Christmas items carry a season, and no two items share a name', () => {
  assert.deepEqual([...new Set(DEADLOCK_ITEMS.map((item) => item.season))].sort(), ['christmas', undefined]);
  assert.equal(new Set(DEADLOCK_ITEMS.map((item) => item.label)).size, DEADLOCK_ITEMS.length);
});

test('the presets preselect the Christmas items of the published filter files', () => {
  const ids = new Set(CHRISTMAS.map((item) => item.id));
  const counts = Object.fromEntries(PRESET_TEMPLATES.map((preset) => [preset.id, preset.presetItemIds.filter((id) => ids.has(id)).length]));
  assert.deepEqual(counts, { 'passive-only': 12, 'passive-and-active': 43, 'passive-and-active-no-behavior': 43 });
});
