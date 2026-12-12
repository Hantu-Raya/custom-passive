// APP-3: the "Version check failed" prefix doubled ("Version check failed: Version check failed with HTTP 500.")
// because fetchDeployedWebVersion's own errors already carry it. The gate's message builder is
// versionCheckFailureMessage (src/lib/webVersion.js), used by the Shop, Removal and templateGateFlow.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchDeployedWebVersion, versionCheckFailureMessage } from '../../src/lib/webVersion.js';
import { check, fc } from './helpers/fc.js';

const PREFIX = 'Version check';
const DOUBLED = /^Version check failed: Version check/;

// Reasons biased toward the bug: ones that already start with the prefix, start with part of it, or repeat it.
const reasonArb = fc.oneof(
  fc.string(),
  fc.string().map((tail) => `${PREFIX}${tail}`),
  fc.string().map((tail) => `Version check failed: ${tail}`),
  fc.constantFrom('Version', 'version check failed: x', ' Version check failed: x', 'Version checks', '')
);

test('APP-3: the message keeps the reason, starts with "Version check" and never doubles the prefix, for any reason', () => {
  check(fc.property(reasonArb, (reason) => {
    const message = versionCheckFailureMessage(reason);
    assert.ok(message.startsWith(PREFIX));
    assert.ok(message.endsWith(reason));
    assert.ok(!DOUBLED.test(message), message);
    assert.equal(message, reason.startsWith(PREFIX) ? reason : `Version check failed: ${reason}`);
  }), 500);
});

test('APP-3: building the message again changes nothing (the prefix appears once however often it is applied)', () => {
  check(fc.property(reasonArb, fc.integer({ min: 1, max: 4 }), (reason, times) => {
    let message = versionCheckFailureMessage(reason);
    for (let i = 0; i < times; i += 1) message = versionCheckFailureMessage(message);
    assert.equal(message, versionCheckFailureMessage(reason));
  }), 300);
});

// Every way the real fetch can fail: HTTP status, network error, bad JSON, a malformed body, a timeout, no fetch.
const failureArb = fc.oneof(
  fc.integer({ min: 300, max: 599 }).map((status) => ({ kind: 'http', status })),
  fc.string().map((message) => ({ kind: 'throws', message })),
  fc.constant({ kind: 'badJson' }),
  fc.constantFrom({}, { buildId: 'x' }, { buildId: 'x', commit: 'c', batch: '99_01', builtAt: 5 }, null, 3).map((body) => ({ kind: 'body', body })),
  fc.constant({ kind: 'abort' }),
  fc.constant({ kind: 'noFetch' })
);

function fetchFor(failure) {
  if (failure.kind === 'noFetch') return null;
  return async () => {
    if (failure.kind === 'http') return { ok: false, status: failure.status, json: async () => ({}) };
    if (failure.kind === 'throws') throw new TypeError(failure.message);
    if (failure.kind === 'abort') throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    if (failure.kind === 'badJson') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } };
    return { ok: true, status: 200, json: async () => failure.body };
  };
}

test('APP-3: for every way fetchDeployedWebVersion fails, the gate status names the version check exactly once at the start', async () => {
  await fc.assert(fc.asyncProperty(failureArb, async (failure) => {
    const error = await fetchDeployedWebVersion({ fetchImpl: fetchFor(failure), now: 1 }).then(
      () => assert.fail('expected the version check to fail'),
      (caught) => caught
    );
    const message = versionCheckFailureMessage(error?.message || String(error));
    assert.ok(message.startsWith(PREFIX), message);
    assert.ok(!DOUBLED.test(message), message);
    if (failure.kind === 'http') assert.equal(message, `Version check failed with HTTP ${failure.status}.`);
  }), { seed: 20261213, numRuns: 300 });
});
