// APP-2: in the template gate a version check or upload that finished late overwrote the status of a newer upload or
// Refresh, and a failed upload that finished late started a second version check (5086b7c). The gate logic is
// createTemplateGateFlow (src/lib/templateGateFlow.js, used by Removal; the Shop shares its createActionSequence
// guard). Here fast-check's scheduler resolves every hash and version check in an arbitrary order.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createActionSequence } from '../../src/lib/actionSequence.js';
import { createTemplateGateFlow, isWebCheckBusy } from '../../src/lib/templateGateFlow.js';
import { versionCheckFailureMessage } from '../../src/lib/webVersion.js';
import { fc, SEED } from './helpers/fc.js';

const REQUIRED = 'templete_99_01.7z';
const GOOD = 'good-sha';
const CURRENT = Object.freeze({ buildId: 'b0', commit: 'c0', batch: '99_01', builtAt: null });
const DEPLOYED = Object.freeze({ buildId: 'b1', commit: 'c1', batch: '99_02', builtAt: null });
const batch = (value) => value.replace('_', '/');

// One version-check outcome per run (the deployed site does not change mid-run); an error message may already carry
// the prefix, as fetchDeployedWebVersion's own errors do.
const outcomeArb = fc.oneof(
  fc.constantFrom({ kind: 'current' }, { kind: 'newer' }),
  fc.constantFrom('Version check failed with HTTP 503.', 'Version check timed out after 8 seconds.', 'fetch failed', 'Web version response is missing commit.')
    .map((message) => ({ kind: 'error', message }))
);
const actionArb = fc.oneof(
  fc.boolean().map((good) => ({ kind: 'upload', good })),
  fc.constant({ kind: 'refresh' })
);

function mismatchOf(name) {
  return `SHA-256 of ${name} does not match ${REQUIRED}.`;
}

// What the last upload leaves on screen when nothing interferes with it.
function expectedAfterLastUpload(name, good, outcome) {
  if (good) return { open: false, status: `Checking ${name} SHA-256...` };
  if (outcome.kind === 'error') return { open: true, status: versionCheckFailureMessage(outcome.message) };
  return {
    open: true,
    status: outcome.kind === 'newer'
      ? `${mismatchOf(name)} A newer web version (batch ${batch(DEPLOYED.batch)}) is live; press Update to load it, then link the template again.`
      : `${mismatchOf(name)} This page is current; download ${REQUIRED} from GameBanana.`
  };
}

async function settledYet(runs) {
  const pending = Symbol('pending');
  const first = await Promise.race([Promise.allSettled(runs), new Promise((resolve) => setImmediate(() => resolve(pending)))]);
  return first !== pending;
}

async function runGate(scheduler, actions, outcome) {
  let latestStarted = -1;
  let resolvedHashOf = null;
  let inRefresh = false;
  const staleChecks = [];
  const skipped = new Set();
  const flow = createTemplateGateFlow({
    requiredFileName: REQUIRED,
    currentVersion: CURRENT,
    // The file's one byte is its action index, so a hash knows whose it is.
    sha256Hex: (bytes) => scheduler.schedule(Promise.resolve(bytes[0])).then((index) => {
      resolvedHashOf = index;
      return actions[index].good ? GOOD : `bad-${index}`;
    }),
    isRequiredSha256: (hash) => hash === GOOD,
    fetchDeployedWebVersion: () => {
      // A refresh checks synchronously as it starts; an upload checks right after its own hash resolved.
      if (!inRefresh && resolvedHashOf !== latestStarted) staleChecks.push(resolvedHashOf);
      return scheduler.schedule(Promise.resolve()).then(() => {
        if (outcome.kind === 'error') throw new Error(outcome.message);
        return outcome.kind === 'newer' ? DEPLOYED : CURRENT;
      });
    },
    isNewerWebVersion: (current, deployed) => deployed.buildId !== current.buildId,
    storeVerification: () => {},
    hasVerification: () => false,
    reload: () => {},
    formatBatch: batch
  });
  // The scheduler also decides when each action starts (in order), so earlier actions can get as far as their own
  // version check before a later one starts, or no distance at all.
  const runs = [];
  // The UI rules: the upload input and the Refresh button exist only while the gate is open, and a Refresh pressed
  // during a check is ignored (it starts no action). A skipped action is recorded and does not become the latest.
  const start = (action, index) => {
    const now = flow.getState();
    if (!now.open || (action.kind === 'refresh' && isWebCheckBusy(now.webCheck))) {
      skipped.add(index);
      return undefined;
    }
    latestStarted = index;
    const file = { name: `f${index}.7z`, arrayBuffer: async () => new Uint8Array([index]).buffer };
    if (action.kind === 'upload') return flow.onTemplateFile(file);
    inRefresh = true;
    try {
      return flow.onRefresh();
    } finally {
      inRefresh = false;
    }
  };
  let allStarted = false;
  scheduler.scheduleSequence(actions.map((action, index) => ({
    label: `start ${action.kind} f${index}`,
    builder: () => {
      runs.push(start(action, index));
      return Promise.resolve();
    }
  }))).task.then(() => { allStarted = true; });
  // Release one scheduled step at a time, in the scheduler's order, until every action has started and settled.
  for (let idle = 0; !allStarted || (await settledYet(runs)) === false; ) {
    await new Promise((resolve) => setImmediate(resolve));
    if (scheduler.count() > 0) {
      idle = 0;
      await scheduler.waitOne();
    } else if ((idle += 1) > 100) {
      throw new Error('gate actions stopped without settling');
    }
  }
  await Promise.all(runs);
  return { state: flow.getState(), staleChecks, skipped };
}

test('APP-2: whatever ran before and however late it finishes, the last upload decides the gate status', async () => {
  await fc.assert(fc.asyncProperty(fc.scheduler(), fc.array(actionArb, { maxLength: 5 }), fc.boolean(), outcomeArb, async (scheduler, earlier, lastGood, outcome) => {
    const { state, skipped } = await runGate(scheduler, [...earlier, { kind: 'upload', good: lastGood }], outcome);
    // An earlier upload verified the template and closed the gate, so the last upload could not happen.
    if (skipped.has(earlier.length)) return assert.equal(state.open, false);
    const expected = expectedAfterLastUpload(`f${earlier.length}.7z`, lastGood, outcome);
    assert.equal(state.status, expected.status, `schedule: ${scheduler.report().map((task) => task.label).join(' > ')}`);
    assert.equal(state.open, expected.open);
  }), { seed: SEED, numRuns: 400 });
});

test('APP-2: an upload whose hash finishes after a newer action started never starts a version check', async () => {
  await fc.assert(fc.asyncProperty(fc.scheduler(), fc.array(actionArb, { minLength: 1, maxLength: 5 }), outcomeArb, async (scheduler, earlier, outcome) => {
    const { staleChecks } = await runGate(scheduler, [...earlier, { kind: 'upload', good: false }], outcome);
    assert.deepEqual(staleChecks, []);
  }), { seed: SEED, numRuns: 400 });
});

test('APP-2: each start() supersedes every earlier action, and only the latest reports itself latest', () => {
  fc.assert(fc.property(fc.array(fc.nat({ max: 20 }), { maxLength: 30 }), (probes) => {
    const sequence = createActionSequence();
    const started = [];
    for (const probe of probes) {
      started.push(sequence.start());
      const index = probe % started.length;
      assert.equal(started[index](), index === started.length - 1);
    }
  }), { seed: SEED, numRuns: 300 });
});
