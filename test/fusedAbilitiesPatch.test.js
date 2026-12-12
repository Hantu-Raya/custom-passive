import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DEADLOCK_ITEMS } from '../src/data/deadlockItems.generated.js';
import { buildCompressedCustomPassivePackage } from '../src/lib/packageBuilder.js';
import { REMOVAL_EDITS, abilitiesEditsFor, patchAbilitiesInFiles } from '../src/lib/removalEdits.js';
import { buildAbilitiesFiles } from '../src/lib/shopBuild.js';
import { readPassiveFlagTemplate } from '../src/lib/source2PassiveFlags.js';
import { getPresetTemplate, PRESET_TEMPLATE_IDS } from '../src/lib/presetTemplates.js';

const VALID_IDS = new Set(DEADLOCK_ITEMS.map((item) => item.id));
const FIXTURE = new URL('fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);

async function templates() {
  const out = [{ label: 'fixture', bytes: new Uint8Array(await readFile(FIXTURE)) }];
  for (const id of Object.values(PRESET_TEMPLATE_IDS)) {
    const preset = getPresetTemplate(id);
    out.push({ label: id, bytes: new Uint8Array(await readFile(new URL(`../public/${preset.templatePath}`, import.meta.url))) });
  }
  return out;
}

// Removal used to build the compressed abilities.vdata_c, then decompress, blank and recompress it. It now blanks the
// uncompressed vdata before the single compression. The download must be byte-identical.
test('blanking before the one compression equals compress, patch, recompress, for every preset template', async () => {
  const everyRemoval = REMOVAL_EDITS.map((edit) => edit.id);
  assert.ok(abilitiesEditsFor(everyRemoval).length > 0, 'some removal edits abilities.vdata_c');
  let checked = 0;
  const subsets = [everyRemoval, everyRemoval.slice(0, 1), everyRemoval.slice(-2)];
  const itemSets = [[], ['upgrade_headshot_booster'], DEADLOCK_ITEMS.map((item) => item.id)];
  for (const { label, bytes: templateBytes } of await templates()) {
    const { offsets } = readPassiveFlagTemplate(templateBytes, VALID_IDS);
    for (const selectedItemIds of itemSets) {
      const old = await buildCompressedCustomPassivePackage({ templateBytes, selectedItemIds, offsets });
      for (const removalIds of subsets) {
        const abilityEdits = abilitiesEditsFor(removalIds);
        if (abilityEdits.length === 0) continue;
        const before = await patchAbilitiesInFiles(old.files, abilityEdits);
        const [after] = await buildAbilitiesFiles({ templateBytes, offsets, selectedItemIds, abilityEdits });
        assert.equal(after.path, before.path, label);
        assert.ok(!Buffer.from(before.bytes).equals(Buffer.from(old.files[0].bytes)), 'the edit changes the file');
        checked += 1;
        assert.ok(Buffer.from(after.bytes).equals(Buffer.from(before.bytes)), `${label}: ${selectedItemIds.length} items, removals ${removalIds.join(',')}`);
      }
      // No abilities edits: same as the plain compressed build.
      const [plain] = await buildAbilitiesFiles({ templateBytes, offsets, selectedItemIds });
      assert.ok(Buffer.from(plain.bytes).equals(Buffer.from(old.files[0].bytes)), `${label}: no edits`);
    }
  }
  assert.ok(checked >= 8, `compared ${checked} builds`);
});
