// V16: isNewerWebVersion only tested `buildId !==`, so a rollback (deployed build older than the page's) or any other
// different build read as "newer", prompting a reload into an OLDER version.
import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewerWebVersion } from '../../src/lib/webVersion.js';
import { check, fc } from './helpers/fc.js';

const BASE = Date.parse('2026-01-01T00:00:00Z');
const stamp = fc.integer({ min: 0, max: 400 * 86400 * 1000 }).map((offset) => new Date(BASE + offset).toISOString());
const version = (id, builtAt) => ({ buildId: id, commit: id, builtAt, batch: '10_10' });

test('V16: a deployed build is newer iff its id differs and it was not built before the running one', () => {
  check(fc.property(fc.string({ minLength: 1, maxLength: 6 }), fc.string({ minLength: 1, maxLength: 6 }), stamp, stamp, (a, b, ta, tb) => {
    fc.pre(a !== b);
    const current = version(a, ta);
    const deployed = version(b, tb);
    assert.equal(isNewerWebVersion(current, deployed), tb > ta, `current ${ta} deployed ${tb}`);
  }), 500);
});

test('V16: the same build is never newer, and "newer" is antisymmetric', () => {
  check(fc.property(fc.string({ minLength: 1, maxLength: 6 }), fc.string({ minLength: 1, maxLength: 6 }), fc.oneof(stamp, fc.constant(null)), fc.oneof(stamp, fc.constant(null)), (a, b, ta, tb) => {
    assert.equal(isNewerWebVersion(version(a, ta), version(a, ta)), false);
    const forward = isNewerWebVersion(version(a, ta), version(b, tb));
    const backward = isNewerWebVersion(version(b, tb), version(a, ta));
    if (ta !== null && tb !== null) assert.ok(!(forward && backward));
  }), 500);
});

test('V16: a build with no timestamp (local dev) is older than any deployed build with a different id; nothing deployed means nothing newer', () => {
  check(fc.property(fc.string({ minLength: 1, maxLength: 6 }), stamp, (id, t) => {
    fc.pre(id !== 'local');
    assert.equal(isNewerWebVersion(version('local', null), version(id, t)), true);
    assert.equal(isNewerWebVersion(version('local', null), null), false);
    assert.equal(isNewerWebVersion(version('local', null), undefined), false);
  }), 100);
});
