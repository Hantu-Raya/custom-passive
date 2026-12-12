// V12: reading or writing the verification record must not throw when storage is blocked or full (the effect that calls it ran unguarded).
import assert from 'node:assert/strict';
import test from 'node:test';
import { REQUIRED_GAMEBANANA_TEMPLATE } from '../../src/lib/presetTemplates.js';
import { loadStoredTemplateVerification, loadStoredTemplateVerificationExpiry, storeTemplateVerification, TEMPLATE_VERIFICATION_STORAGE_KEY as KEY, TEMPLATE_VERIFICATION_TTL_MS as TTL } from '../../src/lib/templateVerification.js';
import { check, fc } from './helpers/fc.js';
import { withStorage } from './helpers/storage.js';

const SHA = REQUIRED_GAMEBANANA_TEMPLATE.sha256;
const record = (sha256, expiresAt) => JSON.stringify({ sha256, expiresAt });

test('V12: blocked or full storage never throws; a failed write still gives the page a 12-hour expiry for this visit', () => {
  const arb = fc.record({ failGet: fc.boolean(), failSet: fc.boolean(), failRemove: fc.boolean(), stored: fc.oneof(fc.constant(undefined), fc.string({ minLength: 1, maxLength: 10 }), fc.constant(record(SHA, Date.now() + TTL))) });
  check(fc.property(arb, ({ stored, ...failures }) => withStorage({ ...failures, items: stored === undefined ? {} : { [KEY]: stored } }, () => {
    assert.doesNotThrow(() => loadStoredTemplateVerificationExpiry());
    assert.doesNotThrow(() => loadStoredTemplateVerification());
    let expiresAt;
    assert.doesNotThrow(() => { expiresAt = storeTemplateVerification(); });
    assert.ok(Number.isFinite(expiresAt) && expiresAt > Date.now());
    if (failures.failGet) assert.equal(loadStoredTemplateVerificationExpiry(), null);
  })), 300);
});

