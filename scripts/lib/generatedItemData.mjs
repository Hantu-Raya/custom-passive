// Source text of the generated item data files. Kept apart from the generator so a test can check that the
// committed files are exactly what the generator writes for the committed catalog.

// The catalog (large) and the tier costs. The passive-flag offsets live in their own module, re-exported here, so
// the pages that only need the catalog do not ship them.
export function deadlockItemsSource(items, tierCosts) {
  return `export const DEADLOCK_ITEMS = Object.freeze(${JSON.stringify(items, null, 2)});\n\nexport { PASSIVE_FLAG_TYPE_OFFSETS } from './passiveFlagOffsets.generated.js';\n\nexport const TIER_COSTS = Object.freeze(${JSON.stringify(tierCosts, null, 2)});\n`;
}

// Only the Build step needs these, so packageBuilder.js imports this file directly.
export function passiveFlagOffsetsSource(offsets) {
  return `export const PASSIVE_FLAG_TYPE_OFFSETS = Object.freeze(${JSON.stringify(offsets, null, 2)});\n`;
}

// The sorted item ids, for modules that only need the ids (preset templates, saved-pick validation).
export function deadlockItemIdsSource(items) {
  const ids = items.map((item) => item.id).sort();
  return `export const DEADLOCK_ITEM_IDS = Object.freeze(${JSON.stringify(ids, null, 2)});\n`;
}
