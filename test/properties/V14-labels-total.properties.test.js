// V14: formatTimeLeft(NaN) gave "NaNm", formatTimeLeft(Infinity) "Infinityh NaNm", describeAge(NaN) "NaN days ago".
// A label must be well-formed text for every number a clock or a corrupt record can hand it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { describeAge } from '../../src/lib/buildHandoff.js';
import { formatTimeLeft } from '../../src/lib/webVersion.js';
import { check, fc } from './helpers/fc.js';

const numberArb = fc.oneof(fc.double(), fc.constantFrom(NaN, Infinity, -Infinity, 0, -0, Number.MAX_VALUE, -Number.MAX_VALUE, Number.MIN_VALUE), fc.integer(), fc.constantFrom(undefined, null));

test('V14: formatTimeLeft returns "<h>h <mm>m" or "<m>m" for every value, with no NaN/Infinity text', () => {
  check(fc.property(numberArb, (ms) => {
    const text = formatTimeLeft(ms);
    assert.match(text, /^(\d+h \d{2}m|[1-9]\d*m)$/);
  }), 1000);
  assert.equal(formatTimeLeft(NaN), formatTimeLeft(0));
});

test('V14: describeAge returns known phrasing for every timestamp/clock pair, with no NaN/Infinity text', () => {
  check(fc.property(numberArb, numberArb, (builtAt, now) => {
    assert.match(describeAge(builtAt, now), /^(just now|\d+ min ago|\d+ h ago|\d+ days? ago|a while ago)$/);
  }), 1000);
  assert.equal(describeAge(undefined, 1000), 'a while ago');
});

test('V14: describeAge is monotone in age and stays within rounding of the real elapsed time', () => {
  const MIN = 60000;
  const unit = { 'min ago': 1, 'h ago': 60, 'day ago': 1440, 'days ago': 1440, 'just now': 0 };
  const minutesOf = (text) => {
    if (text === 'just now') return 0;
    const [, value, suffix] = /^(\d+) (.*)$/.exec(text);
    return Number(value) * unit[suffix];
  };
  check(fc.property(fc.integer({ min: 0, max: 400 * 24 * 60 * MIN }), fc.integer({ min: 0, max: 400 * 24 * 60 * MIN }), (a, b) => {
    const [young, old] = a <= b ? [a, b] : [b, a];
    assert.ok(minutesOf(describeAge(0, young)) <= minutesOf(describeAge(0, old)));
    const shown = minutesOf(describeAge(0, old));
    const step = shown >= 1440 ? 1440 : shown >= 60 ? 60 : 1;
    assert.ok(Math.abs(shown - old / MIN) <= step + 1, `${old / MIN} min shown as ${shown}`);
  }), 1000);
});
