// What the Shop saves in localStorage and Removal reads back. Small on purpose: the Shop imports it at page load,
// so it must not pull in the build code (zstd, hashing, the KV3 walker) that shopBuild.js needs.
import { DEADLOCK_ITEM_IDS } from '../data/deadlockItemIds.generated.js';
import { PRESET_TEMPLATE_IDS, getPresetTemplate } from './presetTemplates.js';

export const SHOP_SELECTION_KEY = 'custom-passive:selected-items:v2';
// The preset (template type) last chosen on the Shop; it carries the behavior edits, so Removal must use it too.
// Written only when the user picks a preset; without it the Shop opens on Passive Only.
export const SHOP_PRESET_KEY = 'custom-passive:preset-template:v1';
export const DEFAULT_SHOP_PRESET_ID = PRESET_TEMPLATE_IDS.PASSIVE_ONLY;
const PRESET_IDS = new Set(Object.values(PRESET_TEMPLATE_IDS));
const VALID_ITEM_IDS = new Set(DEADLOCK_ITEM_IDS);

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
