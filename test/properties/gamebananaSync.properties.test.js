// SYNC-1..6: GameBanana file classification, request URLs, retry/fallback state machine, template fallback order.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildGameBananaApiRequestUrl, classifyGameBananaFile, downloadFile, fetchGameBananaApi, patchableTemplateBytes, syncGameBananaMod
} from '../../scripts/sync-gamebanana-mod.mjs';
import { GAMEBANANA_MOD_SOURCE, GAMEBANANA_PRESET_SOURCES, REQUIRED_GAMEBANANA_TEMPLATE_SOURCE } from '../../src/data/gamebananaSources.generated.js';
import { check, fc } from './helpers/fc.js';
import { md5, withScriptedFetch } from './helpers/network.js';

const RETRYABLE = [408, 425, 429, 500, 502, 503, 504, 520, 522, 523, 524, 530];
const PERMANENT = [400, 401, 403, 404, 405, 410, 418, 422, 451];
const KINDS = [
  { key: 'passiveOnly', role: 'passive-only', prefixes: ['filter_for_passive_items_'] },
  { key: 'passiveAndActive', role: 'passive-and-active', prefixes: ['filter_for_passive_and_active_items_yes_behaviour_', 'filter_for_passive_and_active_items_yes_behavior_', 'filter_for_passive_and_active_items_yesbehaviour_', 'filter_for_passive_and_active_items_yesbehavior_'] },
  { key: 'passiveAndActiveNoBehavior', role: 'passive-and-active-no-behavior', prefixes: ['filter_for_passive_and_active_items_'] },
  { key: 'requiredTemplate', role: 'required-template', prefixes: ['template_', 'templete_'] }
];
const hex = fc.array(fc.constantFrom(...'0123456789abcdef'), { minLength: 5, maxLength: 5 }).map((c) => c.join(''));
const dateTag = fc.tuple(fc.integer({ min: 0, max: 99 }), fc.integer({ min: 0, max: 99 })).map(([a, b]) => `${String(a).padStart(2, '0')}_${String(b).padStart(2, '0')}`);
const mixCase = (text, flips) => [...text].map((ch, i) => (flips[i % flips.length] ? ch.toUpperCase() : ch)).join('');

test('SYNC-1: every kind x date tag x optional 5-hex re-upload suffix classifies to its key/role/tag (any letter case)', () => {
  const arb = fc.tuple(fc.constantFrom(...KINDS), fc.nat(), dateTag, fc.option(hex, { nil: '' }), fc.array(fc.boolean(), { minLength: 1, maxLength: 6 }));
  check(fc.property(arb, ([kind, pick, tag, suffix, flips]) => {
    const prefix = kind.prefixes[pick % kind.prefixes.length];
    const name = mixCase(`${prefix}${tag}${suffix ? `_${suffix}` : ''}.7z`, flips);
    assert.deepEqual({ ...classifyGameBananaFile(name) }, { key: kind.key, role: kind.role, dateTag: tag });
  }), 1000);
});

test('SYNC-1: anything else is rejected: wrong suffix length/charset, other extensions, extra text, no extension', () => {
  const arb = fc.tuple(fc.constantFrom(...KINDS), dateTag, fc.oneof(
    fc.constantFrom('_extra', '_abcd', '_abcdef', '_ABCDG', '_zzzzz', '-abcde', '_', '__abcde', ' ', '(1)', '_abcde_abcde'),
    fc.array(fc.constantFrom(...'0123456789abcdef'), { minLength: 1, maxLength: 4 }).map((c) => `_${c.join('')}`),
    fc.array(fc.constantFrom(...'0123456789abcdef'), { minLength: 6, maxLength: 9 }).map((c) => `_${c.join('')}`)
  ));
  check(fc.property(arb, ([kind, tag, junk]) => {
    assert.equal(classifyGameBananaFile(`${kind.prefixes[0]}${tag}${junk}.7z`), null);
  }), 500);
  check(fc.property(fc.constantFrom(...KINDS), dateTag, fc.constantFrom('.zip', '.7', '.7zz', '', '.7z.txt', '.rar', ' .7z'), (kind, tag, ext) => {
    assert.equal(classifyGameBananaFile(`${kind.prefixes[0]}${tag}${ext}`), null);
  }), 100);
  check(fc.property(fc.oneof(fc.string(), fc.constant(null), fc.constant(undefined), fc.integer()), (value) => {
    const result = classifyGameBananaFile(value);
    assert.ok(result === null || typeof result.key === 'string');
  }), 200);
});

test('SYNC-3: the API URL keeps every original parameter, carries _sync = the timestamp exactly once, and different timestamps differ', () => {
  const params = fc.array(fc.tuple(fc.constantFrom('itemtype', 'fields', 'format', 'a b', 'x', '_sync', 'return_keys'), fc.string({ maxLength: 8 })), { maxLength: 6 });
  check(fc.property(params, fc.integer({ min: 0, max: 2 ** 50 }), fc.integer({ min: 1, max: 1000 }), (pairs, t, dt) => {
    const base = new URL('https://api.gamebanana.com/Core/Item/Data');
    for (const [key, value] of pairs) base.searchParams.append(key, value);
    const url = buildGameBananaApiRequestUrl(base.toString(), t);
    assert.deepEqual(url.searchParams.getAll('_sync'), [String(t)]);
    const originals = pairs.filter(([key]) => key !== '_sync');
    for (const [key, value] of originals) assert.ok(url.searchParams.getAll(key).includes(value));
    assert.equal([...url.searchParams].filter(([key]) => key !== '_sync').length, originals.length);
    assert.notEqual(String(buildGameBananaApiRequestUrl(base.toString(), t + dt)), String(url));
    assert.equal(url.origin + url.pathname, 'https://api.gamebanana.com/Core/Item/Data');
  }), 400);
});

const ATTEMPT_VALUES = [undefined, null, NaN, Infinity, -Infinity, -3, 0, 1, 2.7, 3, '5', '', 'abc', true];
const expectedAttempts = (value, fallback = 4) => {
  const n = Number(value ?? fallback);
  return Number.isFinite(n) ? Math.max(1, Math.floor(n)) : fallback;
};

test('SYNC-2/4: attempts are a finite integer >= 1 for any option; a transient failure then success succeeds in exactly 2 calls', async () => {
  const file = (bytes) => ({ id: 'p', fileName: 'x.7z', downloadUrl: 'https://example.invalid/x', md5: md5(bytes) });
  const bytes = new Uint8Array([1, 2, 3]);
  for (const status of RETRYABLE) {
    await withScriptedFetch([{ status }, { status: 200, body: bytes }], async (calls) => {
      const result = await downloadFile(file(bytes), { retryDelayMs: 0, dryRun: true });
      assert.equal(calls.length, 2, `status ${status}`);
      assert.deepEqual([...result.bytes], [...bytes]);
    });
    await withScriptedFetch([{ status }, { status: 200, json: { ok: true } }], async (calls) => {
      assert.deepEqual(await fetchGameBananaApi('https://api.invalid/x?a=1', { retryDelayMs: 0 }), { ok: true });
      assert.equal(calls.length, 2, `api status ${status}`);
    });
  }
  for (const value of ATTEMPT_VALUES) {
    await withScriptedFetch([{ status: 503 }], async (calls) => {
      await assert.rejects(downloadFile(file(bytes), { retryDelayMs: 0, dryRun: true, downloadAttempts: value }));
      assert.equal(calls.length, expectedAttempts(value), `downloadAttempts ${String(value)}`);
    });
    await withScriptedFetch([{ status: 503 }], async (calls) => {
      await assert.rejects(fetchGameBananaApi('https://api.invalid/x', { retryDelayMs: 0, attempts: value }));
      assert.equal(calls.length, expectedAttempts(value), `attempts ${String(value)}`);
    });
  }
});

test('SYNC-2: permanent 4xx and MD5 mismatches are tried once and flagged as not "GameBanana unavailable"; transient exhaustion is flagged unavailable', async () => {
  const bytes = new Uint8Array([9, 9]);
  const file = { id: 'p', fileName: 'x.7z', downloadUrl: 'https://example.invalid/x', md5: md5(bytes) };
  await fc.assert(fc.asyncProperty(fc.constantFrom(...PERMANENT), fc.integer({ min: 1, max: 6 }), async (status, attempts) => {
    await withScriptedFetch([{ status }], async (calls) => {
      await assert.rejects(downloadFile(file, { retryDelayMs: 0, dryRun: true, downloadAttempts: attempts }), (error) => error.status === status && error.gameBananaUnavailable === false);
      assert.equal(calls.length, 1);
    });
    await withScriptedFetch([{ status: 200, body: new Uint8Array([1]) }], async (calls) => {
      await assert.rejects(downloadFile(file, { retryDelayMs: 0, dryRun: true, downloadAttempts: attempts }), (error) => /MD5 mismatch/.test(error.message) && error.gameBananaUnavailable === false);
      assert.equal(calls.length, 1);
    });
  }), { seed: 20261213, numRuns: 30 });
  await fc.assert(fc.asyncProperty(fc.constantFrom(...RETRYABLE), fc.integer({ min: 1, max: 5 }), async (status, attempts) => {
    await withScriptedFetch([{ status }], async (calls) => {
      await assert.rejects(downloadFile(file, { retryDelayMs: 0, dryRun: true, downloadAttempts: attempts }), (error) => error.gameBananaUnavailable === true);
      assert.equal(calls.length, attempts);
    });
  }), { seed: 20261213, numRuns: 30 });
});

test('SYNC-4: k transient failures (HTTP, network error, truncated JSON) then success succeed whenever k < attempts, with the _sync param and no-store on every request', async () => {
  const failure = fc.constantFrom({ status: 503 }, { status: 520 }, { throws: new TypeError('fetch failed') }, { status: 200, badJson: true });
  await fc.assert(fc.asyncProperty(fc.array(failure, { maxLength: 4 }), fc.integer({ min: 1, max: 6 }), async (failures, attempts) => {
    const k = failures.length;
    await withScriptedFetch([...failures, { status: 200, json: { done: true } }], async (calls) => {
      const run = fetchGameBananaApi('https://api.invalid/x?a=1', { retryDelayMs: 0, attempts });
      if (k < attempts) {
        assert.deepEqual(await run, { done: true });
        assert.equal(calls.length, k + 1);
      } else {
        await assert.rejects(run);
        assert.equal(calls.length, attempts);
      }
      for (const call of calls) {
        assert.equal(call.init.cache, 'no-store');
        assert.equal(new URL(call.url).searchParams.get('a'), '1');
        assert.match(new URL(call.url).searchParams.get('_sync'), /^\d+$/);
      }
    });
  }), { seed: 20261213, numRuns: 80 });
});

test('SYNC-5: stale metadata is used if and only if --allow-stale-metadata is set AND GameBanana was unavailable; every other failure propagates', async () => {
  const scenarios = [
    { name: 'transient 503', steps: [{ status: 503 }], unavailable: true },
    { name: 'cloudflare 520', steps: [{ status: 520 }], unavailable: true },
    { name: 'network error', steps: [{ throws: new TypeError('fetch failed') }], unavailable: true },
    { name: 'permanent 404', steps: [{ status: 404 }], unavailable: false },
    { name: 'no complete batch', steps: [{ status: 200, json: { 'Files().aFiles()': {} } }], unavailable: false },
    { name: 'malformed payload', steps: [{ status: 200, json: {} }], unavailable: false }
  ];
  for (const scenario of scenarios) {
    for (const allowStaleMetadata of [false, true]) {
      await withScriptedFetch(scenario.steps, async () => {
        const options = { retryDelayMs: 0, attempts: 2, dryRun: true, allowStaleMetadata };
        if (allowStaleMetadata && scenario.unavailable) {
          const result = await syncGameBananaMod(options);
          assert.equal(result.modSource, GAMEBANANA_MOD_SOURCE);
          assert.equal(result.requiredTemplate, REQUIRED_GAMEBANANA_TEMPLATE_SOURCE);
          assert.equal(result.presetSources, GAMEBANANA_PRESET_SOURCES);
        } else {
          await assert.rejects(syncGameBananaMod(options), (error) => error instanceof Error, `${scenario.name} stale=${allowStaleMetadata}`);
        }
      });
    }
  }
});

// SYNC-6: the first patchable of candidate, required template, generated fallback wins; none -> error; only the generated one is never rewritten.
test('SYNC-6 (class a, all 12 combinations): patchableTemplateBytes returns the first patchable source in order and never asks to rewrite the generated fallback', async () => {
  const good = new Uint8Array(readFileSync('public/templates/gamebanana/passive-only/scripts/abilities.vdata_c.template'));
  const bad = new Uint8Array(readFileSync('public/templates/gamebanana/passive-only/scripts/abilities.vdata_c.template').subarray(0, 400));
  mkdirSync('.tmp/props', { recursive: true });
  writeFileSync('.tmp/props/bad.template', bad);
  const realWarn = console.warn;
  console.warn = () => {};
  try {
    for (const candidate of ['good', 'bad']) {
      for (const fallback of ['none', 'good', 'bad']) {
        for (const generated of ['good', 'bad']) {
          const spec = { templatePath: generated === 'good' ? 'templates/gamebanana/passive-only/scripts/abilities.vdata_c.template' : '../.tmp/props/bad.template' };
          const options = fallback === 'none' ? {} : { fallbackTemplateBytes: fallback === 'good' ? good : bad };
          const run = () => patchableTemplateBytes(candidate === 'good' ? good : bad, spec, 'x.7z', '10_10', options);
          const expected = candidate === 'good' ? ['candidate', true] : fallback === 'good' ? ['fallback', true] : generated === 'good' ? ['generated', false] : null;
          if (!expected) {
            await assert.rejects(run(), /cannot be used as a full patch template/, `${candidate}/${fallback}/${generated}`);
            continue;
          }
          const result = await run();
          assert.equal(result.shouldWrite, expected[1], `${candidate}/${fallback}/${generated}`);
          if (expected[0] === 'candidate') assert.equal(result.bytes, good);
          if (expected[0] === 'fallback') assert.equal(result.bytes, options.fallbackTemplateBytes);
          if (expected[0] === 'generated') assert.deepEqual(result.bytes, good);
        }
      }
    }
  } finally {
    console.warn = realWarn;
  }
});
