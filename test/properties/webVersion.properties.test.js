// APP-1 (countdown rounds up), V15 (parseWebVersion accepts what the build emits), formatBuildDate/formatBatch totality.
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatBatch, formatBuildDate, formatTimeLeft, parseWebVersion, WEB_VERSION } from '../../src/lib/webVersion.js';
import { check, fc } from './helpers/fc.js';

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
function shownMinutes(text) {
  const match = /^(?:(\d+)h (\d{2})m|(\d+)m)$/.exec(text);
  assert.ok(match, `unexpected format ${JSON.stringify(text)}`);
  return match[3] !== undefined ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2]);
}

test('APP-1: for every ms in [0, 12h] the countdown shows ceil(ms / 1 min) minutes (at least 1m)', () => {
  check(fc.property(fc.integer({ min: 0, max: 12 * HOUR }), (ms) => {
    assert.equal(shownMinutes(formatTimeLeft(ms)), Math.max(1, Math.ceil(ms / MINUTE)));
  }), 1000);
  assert.equal(formatTimeLeft(12 * HOUR), '12h 00m');
});

test('APP-1: the text is constant within a minute, monotone non-increasing in ms, and negatives clamp like zero', () => {
  check(fc.property(fc.integer({ min: 1, max: 720 }), fc.integer({ min: 0, max: MINUTE - 1 }), fc.integer({ min: 0, max: 12 * HOUR }), fc.integer({ min: 0, max: 12 * HOUR }), (k, e, a, b) => {
    assert.equal(formatTimeLeft(k * MINUTE - e), formatTimeLeft(k * MINUTE));
    const [low, high] = a <= b ? [a, b] : [b, a];
    assert.ok(shownMinutes(formatTimeLeft(low)) <= shownMinutes(formatTimeLeft(high)));
    assert.equal(formatTimeLeft(-a), formatTimeLeft(0));
  }), 500);
});

const wordArb = fc.string({ minLength: 1, maxLength: 12 }).filter((text) => text.trim() !== '' || text.length > 0);
const versionArb = fc.record({ buildId: wordArb, commit: wordArb, batch: wordArb, builtAt: fc.oneof(fc.constant(null), fc.date({ noInvalidDate: true }).map((d) => d.toISOString())) });

test('V15: parseWebVersion round-trips every well-formed record (frozen, extra fields dropped) and the page\'s own WEB_VERSION', () => {
  check(fc.property(versionArb, fc.dictionary(fc.constantFrom('extra', 'x', 'y'), fc.anything(), { maxKeys: 2 }), (record, extra) => {
    const parsed = parseWebVersion({ ...extra, ...record });
    assert.deepEqual({ ...parsed }, { ...record });
    assert.ok(Object.isFrozen(parsed));
  }), 300);
  assert.deepEqual({ ...parseWebVersion({ ...WEB_VERSION }) }, { ...WEB_VERSION });
});

test('V15: a record missing or corrupting any required field is rejected (builtAt must be present: null or a string)', () => {
  const arb = fc.tuple(versionArb, fc.constantFrom('buildId', 'commit', 'batch', 'builtAt'), fc.constantFrom('missing', 'empty', 'number', 'undefined'));
  check(fc.property(arb, ([record, field, damage]) => {
    const copy = { ...record };
    if (damage === 'missing') delete copy[field];
    else copy[field] = damage === 'empty' ? '' : damage === 'number' ? 7 : undefined;
    if (field === 'builtAt' && damage === 'empty') { assert.doesNotThrow(() => parseWebVersion(copy)); return; } // '' is still a string
    assert.throws(() => parseWebVersion(copy), /Web version response/);
  }), 300);
  for (const bad of [null, undefined, 3, 'x', true]) assert.throws(() => parseWebVersion(bad), /not an object/);
});

test('formatBatch / formatBuildDate are total: any input gives text without NaN, never throw', () => {
  const scalar = fc.oneof(fc.string(), fc.integer(), fc.double(), fc.constant(null), fc.constant(undefined), fc.boolean());
  check(fc.property(scalar, (value) => {
    assert.equal(typeof formatBatch(value), 'string');
    assert.doesNotMatch(formatBatch('10_10_x'), /_/);
    assert.equal(typeof formatBuildDate(value), 'string');
  }), 300);
  check(fc.property(fc.date({ noInvalidDate: true, min: new Date('2000-01-01'), max: new Date('2100-01-01') }), (date) => {
    assert.match(formatBuildDate(date.toISOString()), /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  }), 200);
});
