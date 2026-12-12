// Scans each committed preset template for its passive-flag offsets, so the browser need not (a scan is about 40 ms
// per build). Needs no game files: Not committed: `npm run derive:templates` (prebuild, pretest, predev) regenerates it.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { DEADLOCK_ITEM_IDS } from '../src/data/deadlockItemIds.generated.js';
import { PRESET_TEMPLATES } from '../src/lib/presetTemplates.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } from '../src/lib/source2PassiveFlags.js';
import { presetPassiveFlagOffsetsSource } from './lib/presetOffsetsSource.mjs';

const entries = [];
for (const preset of PRESET_TEMPLATES) {
  const bytes = new Uint8Array(await readFile(new URL(`../public/${preset.templatePath}`, import.meta.url)));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== preset.templateSha256) throw new Error(`${preset.id}: template is ${sha256}, expected ${preset.templateSha256}`);
  const { offsets } = readPassiveFlagTemplate(bytes, DEADLOCK_ITEM_IDS);
  assertCompletePassiveFlagOffsets(offsets, DEADLOCK_ITEM_IDS);
  entries.push({ id: preset.id, templateSha256: preset.templateSha256, offsets: DEADLOCK_ITEM_IDS.map((id) => offsets[id]) });
}
await writeFile('src/data/presetPassiveFlagOffsets.generated.js', presetPassiveFlagOffsetsSource(entries));
console.log(`Wrote passive-flag offsets for ${entries.length} presets.`);
