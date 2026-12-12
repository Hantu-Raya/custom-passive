// The Shop's build, for Removal's automatic build: the picks and preset the Shop saved, and the abilities.vdata_c
// the Shop would build from them. Same library calls as CustomPassiveShop.jsx, so equal picks give equal bytes.
// Removal imports this lazily: the item catalog is large.
import { DEADLOCK_ITEMS } from '../data/deadlockItems.generated.js';
import { OUTPUT_VDATA_PATH, buildCustomPassivePackage, loadTemplateBytes } from './packageBuilder.js';
import { PRESET_TEMPLATE_IDS, getPresetTemplate } from './presetTemplates.js';
import { blankAbilitiesFields } from './removalEdits.js';
import { compressSource2Resource } from './source2ResourceCompression.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } from './source2PassiveFlags.js';

export const SHOP_SELECTION_KEY = 'custom-passive:selected-items:v2';
// The preset (template type) last chosen on the Shop; it carries the behavior edits, so Removal must use it too.
// Written only when the user picks a preset; without it the Shop opens on Passive Only.
export const SHOP_PRESET_KEY = 'custom-passive:preset-template:v1';
export const DEFAULT_SHOP_PRESET_ID = PRESET_TEMPLATE_IDS.PASSIVE_ONLY;
const PRESET_IDS = new Set(Object.values(PRESET_TEMPLATE_IDS));
const VALID_ITEM_IDS = new Set(DEADLOCK_ITEMS.map((item) => item.id));

// The Shop's saved preset id, or Passive Only when none (or an unknown one) is saved.
export function loadShopPresetId() {
  try {
    const id = globalThis.localStorage?.getItem(SHOP_PRESET_KEY);
    return PRESET_IDS.has(id) ? id : DEFAULT_SHOP_PRESET_ID;
  } catch {
    return DEFAULT_SHOP_PRESET_ID;
  }
}

export function storeShopPresetId(id) {
  if (!PRESET_IDS.has(id)) return;
  try {
    globalThis.localStorage?.setItem(SHOP_PRESET_KEY, id);
  } catch {
    // Private mode or a full quota: the Shop still works, Removal falls back to Passive Only.
  }
}

// { saved, ids, preset }: the Shop's saved picks on its saved preset, or the Passive Only defaults when the Shop
// never saved picks (the Shop writes the key on every visit, so saved === false means it was never used here).
export function loadShopPicks() {
  const defaultPreset = getPresetTemplate(DEFAULT_SHOP_PRESET_ID);
  const defaults = { saved: false, ids: [...defaultPreset.presetItemIds].sort(), preset: defaultPreset };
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
    const ids = [...new Set(parsed.filter((id) => typeof id === 'string' && VALID_ITEM_IDS.has(id)))].sort();
    return { saved: true, ids, preset: getPresetTemplate(loadShopPresetId()) };
  } catch {
    return defaults;
  }
}

// The compressed scripts/abilities.vdata_c file the Shop builds for these picks on the given preset. `abilityEdits`
// (Removal's { record, fields } list) are blanked in the uncompressed vdata before the one compression, which gives
// the same bytes as compressing first and decompressing, blanking and recompressing.
export async function buildAbilitiesFiles({ templateBytes, offsets, selectedItemIds, abilityEdits = [] }) {
  const built = buildCustomPassivePackage({ templateBytes, selectedItemIds, offsets });
  if (abilityEdits.length > 0) blankAbilitiesFields(built.vdataBytes, abilityEdits);
  return [{ path: OUTPUT_VDATA_PATH, bytes: await compressSource2Resource(built.vdataBytes) }];
}

export async function buildShopAbilitiesFiles(selectedItemIds, preset, abilityEdits = []) {
  const templateBytes = await loadTemplateBytes({ templatePath: preset.templatePath, templateSha256: preset.templateSha256, label: preset.label });
  const parsed = readPassiveFlagTemplate(templateBytes, VALID_ITEM_IDS);
  assertCompletePassiveFlagOffsets(parsed.offsets, VALID_ITEM_IDS);
  return buildAbilitiesFiles({ templateBytes, offsets: parsed.offsets, selectedItemIds, abilityEdits });
}
