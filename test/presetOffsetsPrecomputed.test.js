import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DEADLOCK_ITEM_IDS } from '../src/data/deadlockItemIds.generated.js';
import { PRESET_PASSIVE_FLAG_OFFSETS } from '../src/data/presetPassiveFlagOffsets.generated.js';
import { PRESET_TEMPLATES } from '../src/lib/presetTemplates.js';
import { resolvePresetOffsets } from '../src/lib/presetOffsets.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } from '../src/lib/source2PassiveFlags.js';
import { presetPassiveFlagOffsetsSource } from '../scripts/lib/presetOffsetsSource.mjs';

const templateBytes = async (preset) => new Uint8Array(await readFile(new URL(`../public/${preset.templatePath}`, import.meta.url)));

test('precomputed offsets equal the runtime template scan, for every preset', async () => {
  assert.deepEqual(Object.keys(PRESET_PASSIVE_FLAG_OFFSETS).sort(), PRESET_TEMPLATES.map((preset) => preset.id).sort());
  for (const preset of PRESET_TEMPLATES) {
    const bytes = await templateBytes(preset);
    const scanned = readPassiveFlagTemplate(bytes, DEADLOCK_ITEM_IDS).offsets;
    assertCompletePassiveFlagOffsets(scanned, DEADLOCK_ITEM_IDS);
    const entry = PRESET_PASSIVE_FLAG_OFFSETS[preset.id];
    assert.equal(entry.templateSha256, preset.templateSha256, preset.id);
    assert.deepEqual(entry.offsets, DEADLOCK_ITEM_IDS.map((id) => scanned[id]), `${preset.id} offsets`);
    assert.deepEqual(await resolvePresetOffsets(preset, bytes), Object.fromEntries(DEADLOCK_ITEM_IDS.map((id) => [id, scanned[id]])), `${preset.id} resolved`);
  }
});

test('a preset whose template changed falls back to the scan', async () => {
  const [preset] = PRESET_TEMPLATES;
  const bytes = await templateBytes(preset);
  const scanned = readPassiveFlagTemplate(bytes, DEADLOCK_ITEM_IDS).offsets;
  const changed = { ...preset, templateSha256: 'f'.repeat(64) };
  assert.deepEqual(await resolvePresetOffsets(changed, bytes), Object.fromEntries(DEADLOCK_ITEM_IDS.map((id) => [id, scanned[id]])));
});

test('the committed offsets file is what the generator writes', async () => {
  const entries = PRESET_TEMPLATES.map((preset) => ({ id: preset.id, templateSha256: preset.templateSha256, offsets: PRESET_PASSIVE_FLAG_OFFSETS[preset.id].offsets }));
  const committed = (await readFile(new URL('../src/data/presetPassiveFlagOffsets.generated.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.equal(committed, presetPassiveFlagOffsetsSource(entries));
});
