// Found by checking implicit invariants (not a past bug yet): batch tags are "MM_DD" with no year, and the sync ranked
// them as MM*100+DD. After New Year the newest batch (01_05) ranked BELOW the old one (12_28): the sync kept picking
// December, and assertNoDowngrade refused January's batch ("older than current") until someone passed --allow-downgrade.
// Batches are dated by the year of their upload; a tag more than a week after its upload belongs to the year before.
import assert from 'node:assert/strict';
import test from 'node:test';
import { batchDateRank, isBatchDowngrade, selectLatestGameBananaFiles } from '../../scripts/sync-gamebanana-mod.mjs';
import { GAMEBANANA_MOD_SOURCE } from '../../src/data/gamebananaSources.generated.js';
import { check, fc } from './helpers/fc.js';

const DAY = 86400;
const tagOf = (ms) => { const d = new Date(ms); return `${String(d.getUTCMonth() + 1).padStart(2, '0')}_${String(d.getUTCDate()).padStart(2, '0')}`; };
const FILTERS = ['filter_for_passive_items_', 'filter_for_passive_and_active_items_yes_behaviour_', 'filter_for_passive_and_active_items_'];
const filesOf = (tag, uploadedAtSeconds, idBase) => [
  ...FILTERS.map((prefix, i) => ({ id: String(idBase + i), fileName: `${prefix}${tag}.7z`, size: 1, dateAdded: uploadedAtSeconds, downloadUrl: 'u', md5: '', isArchived: false, hasContents: true })),
  { id: String(idBase + 9), fileName: `templete_${tag}.7z`, size: 1, dateAdded: uploadedAtSeconds, downloadUrl: 'u', md5: '', isArchived: false, hasContents: true }
];

test('SYNC year wrap: of any batches uploaded within a year, the most recently uploaded one is selected, across New Year too', () => {
  const FIRST = Date.UTC(2026, 6, 1) / 1000;
  const arb = fc.tuple(fc.integer({ min: 0, max: 400 }), fc.uniqueArray(fc.integer({ min: 0, max: 300 }), { minLength: 1, maxLength: 5 }), fc.nat());
  check(fc.property(arb, ([start, offsets, rotate]) => {
    // dates in [start, start + 300] days after 1 July 2026: some windows straddle 31 December
    const uploads = offsets.map((offset) => FIRST + (start + offset) * DAY + 3600);
    const files = uploads.flatMap((t, i) => filesOf(tagOf(t * 1000), t, 100 * (i + 1)));
    const turned = [...files.slice(rotate % files.length), ...files.slice(0, rotate % files.length)];
    const newest = Math.max(...uploads);
    assert.equal(selectLatestGameBananaFiles(turned).batchDateTag, tagOf(newest * 1000));
  }), 500);
});

test('SYNC year wrap: December then January is an upgrade, January then December (a year apart in time) is a downgrade', () => {
  const dec = Date.UTC(2026, 11, 28, 12);
  const jan = Date.UTC(2027, 0, 5, 12);
  assert.equal(isBatchDowngrade({ tag: '01_05', uploadedAtMs: jan }, { tag: '12_28', uploadedAtMs: dec }), false);
  assert.equal(isBatchDowngrade({ tag: '12_28', uploadedAtMs: dec }, { tag: '01_05', uploadedAtMs: jan }), true);
  assert.equal(isBatchDowngrade({ tag: '12_28', uploadedAtMs: dec }, { tag: '12_28', uploadedAtMs: dec }), false);
  // the generated metadata's own pair (its batch tag, synced around the tag date) is never a downgrade of itself
  const current = { tag: GAMEBANANA_MOD_SOURCE.batchDateTag, uploadedAtMs: Date.parse(GAMEBANANA_MOD_SOURCE.syncedAt) };
  assert.equal(isBatchDowngrade(current, { ...current }), false);
});

test('SYNC year wrap: within one year the ranking is the old MM/DD order, and an unparsable tag ranks lowest', () => {
  check(fc.property(fc.integer({ min: 2020, max: 2040 }), fc.integer({ min: 0, max: 364 }), fc.integer({ min: 0, max: 364 }), (year, a, b) => {
    const t = (offset) => Date.UTC(year, 0, 1) + offset * DAY * 1000 + 1000;
    const rank = (offset) => batchDateRank(tagOf(t(offset)), t(offset));
    assert.equal(Math.sign(rank(a) - rank(b)), Math.sign(a - b));
  }), 500);
  assert.equal(batchDateRank('nope', Date.now()), -1);
  assert.equal(batchDateRank(undefined, Date.now()), -1);
});
