// V8: writeVpk silently wrote the same path twice (also when the paths differ only by case, slash style or a leading
// slash). readVpk then returns both, callers use files.find(...) so the first silently wins. Source 2 resolves VPK paths
// case-insensitively, so two entries that normalise to the same lower-case path are ambiguous. Reject them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readVpk } from '../../src/lib/vpkReader.js';
import { writeVpk } from '../../src/lib/vpkWriter.js';
import { check, fc } from './helpers/fc.js';
import { filesArb, normalizedKey, pathArb } from './helpers/vpk.js';

const variants = [
  (path) => path,
  (path) => path.toUpperCase(),
  (path) => `/${path}`,
  (path) => path.replaceAll('/', '\\'),
  (path) => path.toLowerCase()
];

test('V8: any two files whose normalised paths collide make writeVpk throw, naming the path', () => {
  const arb = fc.tuple(filesArb(5), pathArb, fc.constantFrom(...variants.keys()), fc.constantFrom(...variants.keys()), fc.uint8Array({ maxLength: 8 }));
  check(fc.property(arb, ([others, path, first, second, bytes]) => {
    const files = [...others.filter((file) => normalizedKey(file.path) !== normalizedKey(path)), { path: variants[first](path), bytes }, { path: variants[second](path), bytes }];
    assert.throws(() => writeVpk(files), (error) => /Duplicate VPK path/.test(error.message) && error.message.toLowerCase().includes(normalizedKey(path)));
  }), 200);
});

test('V8: files with pairwise distinct normalised paths are never rejected, and read back one-to-one', () => {
  check(fc.property(filesArb(8), (files) => {
    const back = readVpk(writeVpk(files));
    assert.equal(new Set(back.map((file) => normalizedKey(file.path))).size, back.length);
    assert.equal(back.length, files.length);
  }), 200);
});
