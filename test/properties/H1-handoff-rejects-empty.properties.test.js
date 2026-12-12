// H1 (found while checking invariants): saveLastBuild turned a missing vpkBytes into an empty Uint8Array and
// loadLastBuild then accepted it, so /removal opened a "last build" with zero bytes. Only a non-empty VPK is a build.
import assert from 'node:assert/strict';
import test from 'node:test';
import { HANDOFF_DB, HANDOFF_KEY, HANDOFF_STORE, loadLastBuild, saveLastBuild } from '../../src/lib/buildHandoff.js';
import { fc } from './helpers/fc.js';
import { installFakeIndexedDb } from './helpers/fakeIndexedDb.js';

const names = fc.string({ minLength: 1, maxLength: 8 });

test('H1: saving anything but a non-empty binary build resolves false and stores nothing; loading then gives null', async () => {
  const fake = installFakeIndexedDb();
  try {
    const bad = fc.oneof(fc.constant(undefined), fc.constant(null), fc.constant(new Uint8Array(0)), fc.constant(new ArrayBuffer(0)), fc.string(), fc.integer(), fc.array(fc.nat(255)));
    await fc.assert(fc.asyncProperty(bad, names, names, async (vpkBytes, archiveFileName, memberFileName) => {
      fake.databases.clear();
      assert.equal(await saveLastBuild({ archiveFileName, memberFileName, vpkBytes, presetLabel: 'p', selectedCount: 1 }), false);
      assert.equal(await loadLastBuild(), null);
    }), { seed: 20261213, numRuns: 100 });
  } finally {
    fake.restore();
  }
});

test('H1: a stored record is returned only if it has names and non-empty Uint8Array bytes', async () => {
  const fake = installFakeIndexedDb();
  try {
    const record = fc.record({
      archiveFileName: fc.oneof(names, fc.constant(''), fc.constant(undefined)),
      memberFileName: fc.oneof(names, fc.constant(''), fc.constant(undefined)),
      vpkBytes: fc.oneof(fc.uint8Array({ maxLength: 6 }), fc.constant(undefined), fc.constant([1, 2]), fc.constant('x')),
      presetLabel: fc.constant('p'), selectedCount: fc.constant(1), builtAt: fc.constant(1)
    });
    await fc.assert(fc.asyncProperty(record, async (value) => {
      fake.databases.clear();
      // Seed the store the way a (possibly older or corrupted) page version would have.
      await saveLastBuild({ archiveFileName: 'seed', memberFileName: 'seed', vpkBytes: new Uint8Array(1) });
      fake.databases.get(HANDOFF_DB).get(HANDOFF_STORE).set(HANDOFF_KEY, structuredClone(value));
      const loaded = await loadLastBuild();
      const valid = value.vpkBytes instanceof Uint8Array && value.vpkBytes.byteLength > 0 && value.archiveFileName && value.memberFileName;
      assert.equal(loaded !== null, Boolean(valid));
    }), { seed: 20261213, numRuns: 200 });
  } finally {
    fake.restore();
  }
});
