import assert from 'node:assert/strict';
import test from 'node:test';
import { DISABLED_REASON, GAME_STATUS_URL, GAMETRACKING_STEAM_INF_URL, STALE_REASON, UNCHECKED_NOTICE, UNKNOWN_NOTICE, UNVERIFIED_REASON, gameAvailability, loadGameAvailability, parseSteamInfBuild } from '../src/lib/gameStatus.js';

const cardIds = ['trooper-effects', 'walker-effects', 'hero-effects', 'snow'];
const builds = { data: 6913, presets: 6913, removal: 6913 };
const now = Date.parse('2026-12-20T12:00:00Z');
const status = (fields = {}) => ({
  format: 1, checkedAt: '2026-12-20T11:30:00Z', gt: { build: 6913 }, builtFor: builds, state: 'current',
  staleCards: [], shop: { state: 'current', upstream: false }, disabledCards: [], ...fields
});
const check = (args) => gameAvailability({ cardIds, builds, now, ...args });

test('a fresh current status blocks nothing and shows no notice', () => {
  const result = check({ status: status() });
  assert.deepEqual(result.blocked, {});
  assert.equal(result.notice, null);
  assert.equal(result.shop.stale, false);
});

test('a fresh stale status blocks its cards and marks the Shop', () => {
  const result = check({ status: status({ state: 'stale', gt: { build: 6950 }, staleCards: ['trooper-effects', 'walker-effects'], shop: { state: 'stale', upstream: true } }) });
  assert.deepEqual(result.blocked, { 'trooper-effects': STALE_REASON, 'walker-effects': STALE_REASON });
  assert.deepEqual(result.shop, { stale: true, upstream: true, builtFor: 6913, liveBuild: 6950 });
});

test('"unknown" keeps the last known blocks and says it could not check', () => {
  const result = check({ status: status({ state: 'unknown', staleCards: ['snow'] }) });
  assert.deepEqual(result.blocked, { snow: STALE_REASON });
  assert.equal(result.notice, UNKNOWN_NOTICE);
});

test('without a fresh status a newer GameTracking build blocks every card as unverified', () => {
  for (const old of [null, status({ checkedAt: '2026-12-20T08:59:00Z' }), status({ builtFor: { ...builds, removal: 6905 } })]) {
    const result = check({ status: old, gtBuild: 6950 });
    assert.deepEqual(Object.keys(result.blocked), cardIds);
    assert.equal(result.blocked.snow, UNVERIFIED_REASON);
    assert.equal(result.shop.stale, true);
  }
  assert.deepEqual(check({ status: null, gtBuild: 6913 }).blocked, {});
});

test('nothing reachable: a notice, and builds stay allowed', () => {
  const result = check({ status: null, gtBuild: null });
  assert.deepEqual(result.blocked, {});
  assert.equal(result.notice, UNCHECKED_NOTICE);
});

test('the kill switch applies from any status, with its reason; "*" switches every card off', () => {
  const one = check({ status: status({ disabledCards: [{ id: 'walker-effects', reason: 'Crashes the Hideout.', issue: 31 }, { id: 'unknown-card', reason: 'x', issue: 32 }] }) });
  assert.deepEqual(one.blocked, { 'walker-effects': 'Crashes the Hideout.' });
  const old = check({ status: status({ checkedAt: '2026-12-01T00:00:00Z', disabledCards: [{ id: '*', reason: '' }] }), gtBuild: null });
  assert.deepEqual(Object.values(old.blocked), cardIds.map(() => DISABLED_REASON));
});

test('steam.inf gives the build', () => {
  assert.equal(parseSteamInfBuild('ClientVersion=6913\r\nServerVersion=6913'), 6913);
  assert.equal(parseSteamInfBuild(null), null);
});

function fakeFetch(responses) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([url, options.cache]);
    const body = responses[url];
    if (body instanceof Error) throw body;
    return { ok: body !== undefined, text: async () => body };
  };
  return { calls, fetchImpl };
}

test('the loader reads the status with no-store and asks GameTracking only when the status is not fresh', async () => {
  const fresh = fakeFetch({ [GAME_STATUS_URL]: JSON.stringify(status({ staleCards: ['snow'] })) });
  assert.deepEqual((await loadGameAvailability({ cardIds, builds, now, fetchImpl: fresh.fetchImpl })).blocked, { snow: STALE_REASON });
  assert.deepEqual(fresh.calls, [[GAME_STATUS_URL, 'no-store']]);

  const missing = fakeFetch({ [GAMETRACKING_STEAM_INF_URL]: 'ClientVersion=6950\n' });
  assert.equal((await loadGameAvailability({ cardIds, builds, now, fetchImpl: missing.fetchImpl })).blocked.snow, UNVERIFIED_REASON);
  assert.equal(missing.calls.length, 2);

  const offline = fakeFetch({ [GAME_STATUS_URL]: new Error('offline'), [GAMETRACKING_STEAM_INF_URL]: new Error('offline') });
  assert.equal((await loadGameAvailability({ cardIds, builds, now, fetchImpl: offline.fetchImpl })).notice, UNCHECKED_NOTICE);

  const garbage = fakeFetch({ [GAME_STATUS_URL]: '<html>', [GAMETRACKING_STEAM_INF_URL]: 'ClientVersion=6913' });
  assert.deepEqual((await loadGameAvailability({ cardIds, builds, now, fetchImpl: garbage.fetchImpl })).blocked, {});
});
