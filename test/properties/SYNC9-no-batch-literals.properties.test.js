// SYNC-9: tests hard-coded the batch date of the day (07_10), so they failed as soon as the sync wrote a newer batch
// (b92a78d, dcced0c). Tests must derive batch names from the generated metadata (GAMEBANANA_MOD_SOURCE, the preset
// sources, WEB_VERSION) and use made-up tags (like 99_01) for self-contained inputs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as SOURCES from '../../src/data/gamebananaSources.generated.js';
import { check, fc } from './helpers/fc.js';

// Every MM_DD batch tag the sync has written into the metadata.
const METADATA_TAGS = [...new Set(JSON.stringify(SOURCES).match(/(?<!\d)\d\d_\d\d(?!\d)/g))];

// Finds a tag as MM_DD or MM/DD, also inside file names (filter_items_99_01.7z), but not inside a longer number.
function batchTagLiterals(text, tags) {
  const found = [];
  for (const tag of tags) {
    const [month, day] = tag.split('_');
    const pattern = new RegExp(`(?<!\\d)${month}[_/]${day}(?!\\d)`, 'g');
    for (const match of text.matchAll(pattern)) found.push({ tag, index: match.index, text: match[0] });
  }
  return found.sort((a, b) => a.index - b.index);
}

const tagArb = fc.tuple(fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 31 }))
  .map(([month, day]) => `${String(month).padStart(2, '0')}_${String(day).padStart(2, '0')}`);
const filler = fc.stringMatching(/^[a-z .'"(=,_-]{0,12}$/);

test('SYNC-9 scanner: a tag written as MM_DD or MM/DD is found wherever it appears, file names included', () => {
  check(fc.property(tagArb, filler, filler, fc.constantFrom('_', '/'), fc.constantFrom('', 'filter_items_', 'templete_'), fc.constantFrom('', '.7z', "'"), (tag, before, after, separator, prefix, suffix) => {
    const literal = `${prefix}${tag.replace('_', separator)}${suffix}`;
    const found = batchTagLiterals(`${before}${literal}${after}`, [tag]);
    assert.equal(found.length, 1);
    assert.equal(found[0].index, before.length + prefix.length);
  }), 400);
});

test('SYNC-9 scanner: text without the tag, or with it inside a longer number, has no hits', () => {
  check(fc.property(tagArb, filler, fc.integer({ min: 0, max: 9 }), (tag, text, digit) => {
    assert.deepEqual(batchTagLiterals(text, [tag]), []);
    assert.deepEqual(batchTagLiterals(`${digit}${tag}`, [tag]), []);
    assert.deepEqual(batchTagLiterals(`${tag}${digit}`, [tag]), []);
  }), 300);
});

function testFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return ['fixtures', '__screenshots__', 'node_modules'].includes(entry.name) ? [] : testFiles(full);
    return /\.(js|mjs)$/.test(entry.name) ? [full] : [];
  });
}

test('SYNC-9: no test or e2e spec hard-codes a batch tag that is in the current metadata', () => {
  assert.ok(METADATA_TAGS.length > 0, 'the metadata should carry at least one batch tag');
  const hits = ['test', 'e2e'].flatMap(testFiles).flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    return batchTagLiterals(text, METADATA_TAGS).map((hit) => `${file}:${text.slice(0, hit.index).split('\n').length}: ${hit.text}`);
  });
  assert.deepEqual(hits, []);
});
