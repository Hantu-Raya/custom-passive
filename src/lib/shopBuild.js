// The Shop's build, for Removal's automatic build: the abilities.vdata_c the Shop would build from the saved picks.
// Same library calls as CustomPassiveShop.jsx, so equal picks give equal bytes. Removal imports this lazily, at Build
// (the saved picks themselves are read through shopStorage.js).
import { DEADLOCK_ITEM_IDS } from '../data/deadlockItemIds.generated.js';
import { OUTPUT_VDATA_PATH, buildCustomPassivePackage, loadTemplateBytes } from './packageBuilder.js';
import { blankAbilitiesFields } from './removalEdits.js';
import { compressSource2Resource } from './source2ResourceCompression.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } from './source2PassiveFlags.js';

export { DEFAULT_SHOP_PRESET_ID, SHOP_PRESET_KEY, SHOP_SELECTION_KEY, loadShopPicks, loadShopPresetId, storeShopPresetId } from './shopStorage.js';

const VALID_ITEM_IDS = new Set(DEADLOCK_ITEM_IDS);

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
