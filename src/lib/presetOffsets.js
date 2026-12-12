import { DEADLOCK_ITEM_IDS } from '../data/deadlockItemIds.generated.js';

// The passive-flag offsets of a preset's template, whose bytes have already been checked against
// preset.templateSha256. They come from src/data/presetPassiveFlagOffsets.generated.js while that file was made from
// this very template; otherwise (a template changed without regenerating) the build scans the bytes as before.
export async function resolvePresetOffsets(preset, templateBytes) {
  const { PRESET_PASSIVE_FLAG_OFFSETS } = await import('../data/presetPassiveFlagOffsets.generated.js');
  const entry = PRESET_PASSIVE_FLAG_OFFSETS[preset.id];
  if (entry && entry.templateSha256 === preset.templateSha256 && entry.offsets.length === DEADLOCK_ITEM_IDS.length && entry.offsets.every(Number.isInteger)) {
    return Object.fromEntries(DEADLOCK_ITEM_IDS.map((id, index) => [id, entry.offsets[index]]));
  }
  const { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } = await import('./source2PassiveFlags.js');
  const { offsets } = readPassiveFlagTemplate(templateBytes, DEADLOCK_ITEM_IDS);
  assertCompletePassiveFlagOffsets(offsets, DEADLOCK_ITEM_IDS);
  return offsets;
}
