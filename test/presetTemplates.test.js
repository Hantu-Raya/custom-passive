import assert from 'node:assert/strict';
import test from 'node:test';
import { DEADLOCK_ITEMS } from '../src/data/deadlockItems.generated.js';
import { GAMEBANANA_MOD_SOURCE, GAMEBANANA_PRESET_SOURCES, REQUIRED_GAMEBANANA_TEMPLATE_SOURCE } from '../src/data/gamebananaSources.generated.js';
import { SITE_GAME_BUILD } from '../src/lib/downloadInfo.js';
import { PRESET_TEMPLATE_IDS, PRESET_TEMPLATES, REQUIRED_GAMEBANANA_TEMPLATE, getPresetTemplate } from '../src/lib/presetTemplates.js';

const ALL_ITEM_IDS = DEADLOCK_ITEMS.map((item) => item.id).sort();

function dateTagFromFile(fileName) {
  return fileName.match(/(\d{2}_\d{2})(?:_[0-9a-f]{5})?\.7z$/i)?.[1] || null;
}

function assertCurrentSource(preset, source) {
  // The batch's name with the game version the site was built for: name.7z -> name_game<build>.7z
  assert.equal(preset.archiveOutputFileName, source.archiveOutputFileName.replace(/\.7z$/, `_game${SITE_GAME_BUILD}.7z`));
  assert.equal(preset.sourceArchive.fileName, source.fileName);
  assert.equal(preset.sourceArchive.sha256, source.sha256);
  assert.equal(preset.templateSha256, source.templateSha256);
  assert.match(source.templateSha256, /^[a-f0-9]{64}$/);
  assert.equal(source.dateTag, GAMEBANANA_MOD_SOURCE.batchDateTag);
  assert.equal(dateTagFromFile(source.fileName), GAMEBANANA_MOD_SOURCE.batchDateTag);
  assert.match(source.sha256, /^[a-f0-9]{64}$/);
}

test('passive and active preset preselects yes-behavior archive selection without hiding shop items', () => {
  const preset = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);

  assert.equal(preset.label, 'Passive + Actives');
  assert.equal(preset.outputFileName, 'pak03_dir.vpk');
  assertCurrentSource(preset, GAMEBANANA_PRESET_SOURCES.passiveAndActive);
  assert.equal(preset.templatePath, 'templates/gamebanana/passive-and-active/scripts/abilities.vdata_c.template');
  assert.equal(dateTagFromFile(REQUIRED_GAMEBANANA_TEMPLATE.fileName), GAMEBANANA_MOD_SOURCE.batchDateTag);
  assert.match(REQUIRED_GAMEBANANA_TEMPLATE.sha256, /^[a-f0-9]{64}$/);
  assert.equal(REQUIRED_GAMEBANANA_TEMPLATE.archiveMember, 'pak02_dir.vpk');
  assert.equal(REQUIRED_GAMEBANANA_TEMPLATE.modUrl, 'https://gamebanana.com/mods/601444');
  assert.equal(REQUIRED_GAMEBANANA_TEMPLATE.downloadPageUrl, `https://gamebanana.com/mods/download/601444#FileInfo_${REQUIRED_GAMEBANANA_TEMPLATE_SOURCE.fileId}`);
  assert.equal(preset.sourceArchive.archiveMember, 'pak03_dir.vpk');
  assert.deepEqual(preset.supportedItemIds, ALL_ITEM_IDS);
  assert.equal(preset.presetItemIds.length, 117);
  assert.ok(preset.presetItemIds.includes('upgrade_cold_front'));
  assert.ok(preset.presetItemIds.includes('upgrade_quick_silver'));
  assert.ok(preset.presetItemIds.includes('upgrade_split_shot'));
});

test('passive and active no-behavior preset matches pak05 archive', () => {
  const preset = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE_NO_BEHAVIOR);

  assert.equal(preset.label, 'Passive + Actives (No Behavior)');
  assert.equal(preset.outputFileName, 'pak05_dir.vpk');
  assertCurrentSource(preset, GAMEBANANA_PRESET_SOURCES.passiveAndActiveNoBehavior);
  assert.equal(preset.templatePath, 'templates/gamebanana/passive-and-active-no-behavior/scripts/abilities.vdata_c.template');
  assert.equal(preset.sourceArchive.archiveMember, 'pak05_dir.vpk');
  assert.deepEqual(preset.supportedItemIds, ALL_ITEM_IDS);
  assert.equal(preset.presetItemIds.length, 117);
});

test('passive only preset preselects source archive selection without hiding shop items', () => {
  const preset = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);

  assert.equal(preset.label, 'Passive Only');
  assert.equal(preset.outputFileName, 'pak04_dir.vpk');
  assertCurrentSource(preset, GAMEBANANA_PRESET_SOURCES.passiveOnly);
  assert.equal(preset.templatePath, 'templates/gamebanana/passive-only/scripts/abilities.vdata_c.template');
  assert.equal(preset.sourceArchive.archiveMember, 'pak04_dir.vpk');
  assert.deepEqual(preset.supportedItemIds, ALL_ITEM_IDS);
  assert.equal(preset.presetItemIds.length, 45);
  assert.ok(preset.presetItemIds.includes('upgrade_headshot_booster'));
  assert.ok(preset.supportedItemIds.includes('upgrade_cold_front'));
});

test('preset templates expose stable unique ids', () => {
  const ids = PRESET_TEMPLATES.map((preset) => preset.id);

  assert.deepEqual(ids, [PRESET_TEMPLATE_IDS.PASSIVE_ONLY, PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE, PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE_NO_BEHAVIOR]);
  assert.equal(new Set(ids).size, ids.length);
  assert.throws(() => getPresetTemplate('unknown-preset'), /Unknown preset template/);
});
