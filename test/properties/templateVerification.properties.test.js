// APP-9 (storage half) and V12: the 12-hour "template verified" record in localStorage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { REQUIRED_GAMEBANANA_TEMPLATE } from '../../src/lib/presetTemplates.js';
import { loadStoredTemplateVerification, loadStoredTemplateVerificationExpiry, storeTemplateVerification, TEMPLATE_VERIFICATION_STORAGE_KEY as KEY, TEMPLATE_VERIFICATION_TTL_MS as TTL } from '../../src/lib/templateVerification.js';
import { check, fc } from './helpers/fc.js';
import { withStorage } from './helpers/storage.js';

const SHA = REQUIRED_GAMEBANANA_TEMPLATE.sha256;
const record = (sha256, expiresAt) => JSON.stringify({ sha256, expiresAt });

test('APP-9: a record with the required sha and a future expiry is accepted as stored; the key stays', () => {
  check(fc.property(fc.integer({ min: 60_000, max: 10 * TTL }), (ahead) => {
    const expiresAt = Date.now() + ahead;
    withStorage({ items: { [KEY]: record(SHA, expiresAt) } }, (storage) => {
      assert.equal(loadStoredTemplateVerificationExpiry(), expiresAt);
      assert.equal(loadStoredTemplateVerification(), true);
      assert.ok(storage.map.has(KEY));
    });
  }), 200);
});

test('APP-9: garbage, wrong sha, expired or non-numeric expiry all read as "not verified" and the record is removed', () => {
  const stored = fc.oneof(
    fc.string({ minLength: 1, maxLength: 30 }),
    fc.jsonValue().map((value) => JSON.stringify(value)),
    fc.tuple(fc.string({ maxLength: 10 }), fc.integer({ min: 60_000, max: TTL })).map(([sha, ahead]) => record(sha, Date.now() + ahead)).filter((text) => !text.includes(SHA)),
    fc.integer({ min: 0, max: 10 * TTL }).map((ago) => record(SHA, Date.now() - ago - 1)),
    fc.constantFrom(null, 'abc', true, [], {}, 'Infinity', 'NaN').map((expiresAt) => record(SHA, expiresAt))
  );
  check(fc.property(stored, (text) => withStorage({ items: { [KEY]: text } }, (storage) => {
    assert.equal(loadStoredTemplateVerificationExpiry(), null);
    assert.equal(storage.map.has(KEY), false);
    assert.equal(loadStoredTemplateVerification(), false);
  })), 400);
});

test('APP-9: store then load gives the same expiry, within the 12-hour window', () => {
  withStorage({}, () => {
    const before = Date.now();
    const expiresAt = storeTemplateVerification();
    assert.ok(expiresAt >= before + TTL && expiresAt <= Date.now() + TTL);
    assert.equal(loadStoredTemplateVerificationExpiry(), expiresAt);
  });
});

test('no window (server render): nothing is verified and nothing throws', () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'window');
  delete globalThis.window;
  try {
    assert.equal(loadStoredTemplateVerificationExpiry(), null);
    assert.equal(storeTemplateVerification(), null);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'window', saved);
  }
});
