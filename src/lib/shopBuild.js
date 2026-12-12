// The Shop's build, for Removal's automatic build: the picks the Shop saved, and the abilities.vdata_c the Shop
// would build from them. Same library calls as CustomPassiveShop.jsx, so equal picks give equal bytes.
// Removal imports this lazily: the item catalog is large.
import { DEADLOCK_ITEMS } from '../data/deadlockItems.generated.js';
import { buildCompressedCustomPassivePackage, loadTemplateBytes } from './packageBuilder.js';
import { PRESET_TEMPLATE_IDS, getPresetTemplate } from './presetTemplates.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } from './source2PassiveFlags.js';

export const SHOP_SELECTION_KEY = 'custom-passive:selected-items:v2';
// The Shop does not remember its preset and opens on Passive Only, so the automatic build uses it too.
export const AUTO_BUILD_PRESET = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);
const VALID_ITEM_IDS = new Set(DEADLOCK_ITEMS.map((item) => item.id));

// { saved, ids }: the Shop's saved picks, or the preset defaults when the Shop never saved any
// (the Shop writes the key on every visit, so saved === false means the Shop was never used here).
export function loadShopPicks() {
  const defaults = { saved: false, ids: [...AUTO_BUILD_PRESET.presetItemIds].sort() };
  let raw = null;
  try {
    raw = globalThis.localStorage?.getItem(SHOP_SELECTION_KEY) ?? null;
  } catch {
    return defaults;
  }
  if (raw === null) return defaults;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaults;
    return { saved: true, ids: [...new Set(parsed.filter((id) => typeof id === 'string' && VALID_ITEM_IDS.has(id)))].sort() };
  } catch {
    return defaults;
  }
}

// The compressed scripts/abilities.vdata_c file the Shop builds for these picks on the given preset.
export async function buildShopAbilitiesFiles(selectedItemIds, preset = AUTO_BUILD_PRESET) {
  const templateBytes = await loadTemplateBytes({ templatePath: preset.templatePath, templateSha256: preset.templateSha256, label: preset.label });
  const parsed = readPassiveFlagTemplate(templateBytes, VALID_ITEM_IDS);
  assertCompletePassiveFlagOffsets(parsed.offsets, VALID_ITEM_IDS);
  const built = await buildCompressedCustomPassivePackage({ templateBytes, selectedItemIds, offsets: parsed.offsets });
  return built.files;
}
