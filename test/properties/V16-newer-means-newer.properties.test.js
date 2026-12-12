// V16, kept as the contract it documents: any deployed build that differs from the running one is an update,
// older ones included. A deployed build older than the page is a rollback of a bad deploy, and that is when open
// pages most need to reload (e2e: "a mismatched template on a stale page offers Update").
import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewerWebVersion } from '../../src/lib/webVersion.js';
import { check, fc } from './helpers/fc.js';

const build = fc.record({
  buildId: fc.string({ minLength: 1, maxLength: 12 }),
  builtAt: fc.oneof(fc.constant(null), fc.date({ noInvalidDate: true }).map((date) => date.toISOString()))
});

test('V16: a deployed build is an update exactly when its buildId differs, whatever the build times say', () => {
  check(fc.property(build, build, (current, deployed) => {
    assert.equal(isNewerWebVersion(current, deployed), deployed.buildId !== current.buildId);
  }));
});

test('V16: no deployed build is never an update', () => {
  check(fc.property(build, (current) => {
    assert.equal(isNewerWebVersion(current, null), false);
  }));
});
