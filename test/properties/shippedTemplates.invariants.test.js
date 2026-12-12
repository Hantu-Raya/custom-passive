// Class (a): exhaustive checks over every shipped template and the generated item catalog.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { murmurHash2 } from '../../scripts/lib/murmurhash2.mjs';
import { DEADLOCK_ITEMS, PASSIVE_FLAG_TYPE_OFFSETS, TIER_COSTS } from '../../src/data/deadlockItems.generated.js';
import { GAMEBANANA_PRESET_SOURCES } from '../../src/data/gamebananaSources.generated.js';
import { PRESET_TEMPLATES, REQUIRED_GAMEBANANA_TEMPLATE } from '../../src/lib/presetTemplates.js';
import { parseSource2Blocks } from '../../src/lib/source2BinaryKv3.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } from '../../src/lib/source2PassiveFlags.js';

const IDS = DEADLOCK_ITEMS.map((item) => item.id);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const load = (preset) => new Uint8Array(readFileSync(`public/${preset.templatePath}`));

test('SYNC-8: every preset template matches its pinned sha-256, which equals the synced metadata (64 hex)', () => {
  assert.equal(PRESET_TEMPLATES.length, 3);
  for (const preset of PRESET_TEMPLATES) {
    assert.match(preset.templateSha256, /^[0-9a-f]{64}$/);
    assert.equal(sha(load(preset)), preset.templateSha256, preset.id);
  }
  for (const source of Object.values(GAMEBANANA_PRESET_SOURCES)) {
    const preset = PRESET_TEMPLATES.find((candidate) => candidate.id === source.id);
    assert.equal(preset.templateSha256, source.templateSha256, source.id);
    assert.equal(preset.templatePath, source.templatePath);
  }
  assert.match(REQUIRED_GAMEBANANA_TEMPLATE.sha256, /^[0-9a-f]{64}$/);
});

test('V4/V6 (class a): in every preset template all 156 flags are located, unique, in range, 13/14 with the 0x80 bit clear, and complete', () => {
  assert.equal(IDS.length, 156);
  for (const preset of PRESET_TEMPLATES) {
    const bytes = load(preset);
    const { offsets, selectedItemIds } = readPassiveFlagTemplate(bytes, IDS);
    assertCompletePassiveFlagOffsets(offsets, IDS);
    const where = Object.values(offsets);
    assert.equal(where.length, 156);
    assert.equal(new Set(where).size, 156, `${preset.id}: offsets collide`);
    for (const [id, offset] of Object.entries(offsets)) {
      assert.ok(Number.isInteger(offset) && offset >= 0 && offset < bytes.length, `${preset.id} ${id}`);
      assert.ok(bytes[offset] === 13 || bytes[offset] === 14, `${preset.id} ${id}: byte ${bytes[offset]}`);
      assert.equal(bytes[offset] & 0x80, 0);
    }
    assert.deepEqual([...selectedItemIds], [], `${preset.id}: shipped templates are normalised to all-false`);
    assert.ok(preset.presetItemIds.length > 0 && preset.presetItemIds.every((id) => IDS.includes(id)), `${preset.id}: declared default selection`);
  }
});

test('V2 (documented finding, class a): the static PASSIVE_FLAG_TYPE_OFFSETS table is valid for the passive-only template only', () => {
  const [passiveOnly] = PRESET_TEMPLATES.filter((preset) => preset.id === 'passive-only');
  assert.deepEqual({ ...readPassiveFlagTemplate(load(passiveOnly), IDS).offsets }, { ...PASSIVE_FLAG_TYPE_OFFSETS });
  for (const preset of PRESET_TEMPLATES.filter((candidate) => candidate.id !== 'passive-only')) {
    const scanned = readPassiveFlagTemplate(load(preset), IDS).offsets;
    assert.ok(IDS.some((id) => scanned[id] !== PASSIVE_FLAG_TYPE_OFFSETS[id]), `${preset.id} unexpectedly shares the static table: update the finding`);
  }
});

test('BIN-9 (class a): every preset template carries the stock RERL block with at least 561 external references', () => {
  for (const preset of PRESET_TEMPLATES) {
    const rerl = parseSource2Blocks(load(preset)).find((block) => block.type === 'RERL');
    assert.ok(rerl, `${preset.id}: no RERL`);
    const count = new DataView(rerl.bytes.buffer, rerl.bytes.byteOffset, rerl.bytes.byteLength).getUint32(4, true);
    assert.ok(count >= 561, `${preset.id}: ${count} refs`);
    assert.ok(8 + count * 16 <= rerl.size);
  }
});

test('catalog (class a): ids and statsIds unique, statsId = murmurHash2(lowercase id) and fits 32 bits, tier 1-4 costs match, icons exist', () => {
  assert.equal(new Set(IDS).size, IDS.length);
  assert.equal(new Set(DEADLOCK_ITEMS.map((item) => item.statsId)).size, IDS.length);
  for (const item of DEADLOCK_ITEMS) {
    assert.ok(Number.isInteger(item.statsId) && item.statsId > 0 && item.statsId <= 0xffffffff, item.id);
    assert.equal(item.statsId, murmurHash2(item.id.toLowerCase()), item.id);
    assert.ok([1, 2, 3, 4].includes(item.tier), item.id);
    assert.equal(item.cost, TIER_COSTS[item.tier], item.id);
    if (item.iconUrl) assert.ok(existsSync(`public/${item.iconUrl.replace(/^\//, '')}`) || existsSync(item.iconUrl.replace(/^\//, '')), `${item.id}: ${item.iconUrl}`);
  }
});
