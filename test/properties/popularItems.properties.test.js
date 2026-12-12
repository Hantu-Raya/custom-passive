// popularItems.js: the pure window/validation/selection functions, the cache and the "latest request wins" guard.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLatestPopularRequest, createPopularItemsClient, getPopularItems, POPULAR_CACHE_TTL_MS, popularCacheKey, popularityWindow, validatePopularRows } from '../../src/lib/popularItems.js';
import { check, fc } from './helpers/fc.js';

const DAY = 86400;
const itemsArb = fc.uniqueArray(fc.integer({ min: 1, max: 2 ** 32 - 1 }), { minLength: 1, maxLength: 10 })
  .chain((ids) => fc.array(fc.string({ minLength: 1, maxLength: 6 }), { minLength: ids.length, maxLength: ids.length }).map((labels) => ids.map((statsId, i) => ({ id: `item_${i}`, statsId, label: labels[i] }))));

test('popularityWindow: hour-aligned, within one hour of now - 30 days, monotone in now', () => {
  check(fc.property(fc.integer({ min: 0, max: 4_000_000_000_000 }), fc.integer({ min: 0, max: 10_000_000 }), (now, later) => {
    const window = popularityWindow(now);
    assert.ok(window % 3600 === 0);
    const target = now / 1000 - 30 * DAY;
    assert.ok(window <= target && target - window < 3600);
    assert.ok(popularityWindow(now + later) >= window);
  }), 1000);
});

test('validatePopularRows: sums players per known id, drops unknown ids, rejects any malformed row', () => {
  const rowArb = fc.record({ item_id: fc.integer({ min: 1, max: 2 ** 32 - 1 }), players: fc.nat(1_000_000) });
  check(fc.property(itemsArb, fc.array(rowArb, { maxLength: 15 }), (items, rows) => {
    const known = new Set(items.map((item) => item.statsId));
    const mixed = rows.map((row, i) => (i % 2 === 0 && items.length ? { ...row, item_id: items[i % items.length].statsId } : row));
    const out = validatePopularRows(mixed, items);
    assert.equal(new Set(out.map((row) => row.item_id)).size, out.length);
    const sums = new Map();
    for (const row of mixed) if (known.has(row.item_id)) sums.set(row.item_id, (sums.get(row.item_id) || 0) + row.players);
    assert.deepEqual(new Map(out.map((row) => [row.item_id, row.players])), sums);
    for (const bad of [{ item_id: 1.5, players: 1 }, { item_id: 1, players: -1 }, { item_id: 1, players: 2 ** 60 }, { item_id: '1', players: 1 }, null, 7]) {
      assert.throws(() => validatePopularRows([...mixed, bad], items), /Invalid popularity data/);
    }
  }), 300);
  for (const notArray of [null, undefined, {}, 'x', 3]) assert.throws(() => validatePopularRows(notArray, []), /expected an array/);
});

test('getPopularItems: exactly the items with players > 0 and >= 22% of the maximum, sorted by label', () => {
  const arb = itemsArb.chain((items) => fc.array(fc.nat(1000), { minLength: items.length, maxLength: items.length }).map((counts) => ({ items, rows: items.map((item, i) => ({ item_id: item.statsId, players: counts[i] })) })));
  // counts clustered around the 22% line (max fixed at 100) so a changed threshold is visible
  const nearLine = itemsArb.chain((items) => fc.array(fc.integer({ min: 18, max: 26 }), { minLength: items.length, maxLength: items.length }).map((counts) => ({ items, rows: [{ item_id: items[0].statsId, players: 100 }, ...items.slice(1).map((item, i) => ({ item_id: item.statsId, players: counts[i + 1] }))] })));
  check(fc.property(fc.oneof(arb, nearLine), ({ items, rows }) => {
    const out = getPopularItems(rows, items);
    const max = Math.max(0, ...rows.map((row) => row.players));
    const players = new Map(rows.map((row) => [row.item_id, row.players]));
    const expected = items.filter((item) => players.get(item.statsId) > 0 && players.get(item.statsId) >= max * 0.22);
    assert.deepEqual(new Set(out), new Set(expected));
    assert.equal(out.length, expected.length);
    for (let i = 1; i < out.length; i += 1) assert.ok(out[i - 1].label.localeCompare(out[i].label, 'en') <= 0);
    if (max > 0) assert.ok(out.some((item) => players.get(item.statsId) === max), 'the most popular item is always included');
  }), 300);
});

function fakeWorld({ failStorage = false } = {}) {
  const calls = [];
  const store = new Map();
  let now = 1_800_000_000_000;
  const storage = {
    getItem(key) { if (failStorage) throw new Error('blocked'); return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { if (failStorage) throw new Error('quota'); store.set(key, value); }
  };
  return {
    calls, store, storage,
    clock: () => now,
    advance(ms) { now += ms; },
    fetch: async (url) => { calls.push(String(url)); return { ok: true, json: async () => [] }; }
  };
}

test('cache: a result is reused for exactly the TTL, then refetched; concurrent calls share one fetch; storage failures only cost the cache', async () => {
  await fc.assert(fc.asyncProperty(fc.oneof(fc.integer({ min: 0, max: 2 * POPULAR_CACHE_TTL_MS }), fc.constantFrom(0, POPULAR_CACHE_TTL_MS - 1, POPULAR_CACHE_TTL_MS, POPULAR_CACHE_TTL_MS + 1)), fc.boolean(), async (wait, failStorage) => {
    const world = fakeWorld({ failStorage });
    const client = createPopularItemsClient({ items: [{ statsId: 1, label: 'a' }], fetch: world.fetch, storage: world.storage, clock: world.clock });
    await Promise.all([client.loadStats(null), client.loadStats(null)]);
    assert.equal(world.calls.length, 1, 'concurrent calls share one fetch');
    world.advance(wait);
    await client.loadStats(null);
    const cached = !failStorage && wait < POPULAR_CACHE_TTL_MS;
    assert.equal(world.calls.length, cached ? 1 : 2);
  }), { seed: 20261213, numRuns: 80 });
});

test('cache: garbage under the cache key is a miss, never a failed view', async () => {
  await fc.assert(fc.asyncProperty(fc.oneof(fc.string({ maxLength: 20 }), fc.jsonValue().map((v) => JSON.stringify(v))), async (garbage) => {
    const world = fakeWorld();
    const client = createPopularItemsClient({ items: [{ statsId: 1, label: 'a' }], fetch: world.fetch, storage: world.storage, clock: world.clock });
    const key = popularCacheKey(null, popularityWindow(world.clock()));
    world.store.set(key, garbage);
    const result = await client.loadStats(null);
    assert.ok(Array.isArray(result.rows));
  }), { seed: 20261213, numRuns: 100 });
});

test('createLatestPopularRequest: whatever order requests finish in, only the last started one reports (model-based)', async () => {
  await fc.assert(fc.asyncProperty(fc.array(fc.record({ fails: fc.boolean(), delay: fc.integer({ min: 0, max: 5 }), cancelAfter: fc.boolean() }), { minLength: 1, maxLength: 6 }), async (script) => {
    const pending = script.map(() => Promise.withResolvers());
    let started = 0;
    const client = { loadStats: () => pending[started++].promise };
    const latest = createLatestPopularRequest(client);
    const results = [];
    const errors = [];
    const runs = script.map((_, index) => latest.load(index, (r) => results.push(r), (e) => errors.push(e)));
    // complete in a scrambled order determined by the script delays
    const order = script.map((step, index) => [step.delay, index]).sort((a, b) => a[0] - b[0] || b[1] - a[1]).map(([, index]) => index);
    for (const index of order) {
      if (script[index].fails) pending[index].reject(`err${index}`); else pending[index].resolve(`ok${index}`);
      await Promise.resolve();
    }
    await Promise.all(runs);
    const last = script.length - 1;
    const delivered = [...results, ...errors];
    assert.deepEqual(delivered, [script[last].fails ? `err${last}` : `ok${last}`]);
  }), { seed: 20261213, numRuns: 150 });
});
