// V10: readVpk only checked that an entry ends inside the file, so with header.fileDataSize = 0 it still returned the
// file bytes (and could read bytes that belong to trailing data). An entry must lie inside the declared data section.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readVpk } from '../../src/lib/vpkReader.js';
import { writeVpk } from '../../src/lib/vpkWriter.js';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { filesArb } from './helpers/vpk.js';

test('V10: shrinking header.fileDataSize below the end of any entry is rejected; at or above the last entry end it is accepted', () => {
  const arb = fc.tuple(filesArb(6), fc.nat(), fc.uint8Array({ maxLength: 12 }));
  check(fc.property(arb, ([files, pick, trailing]) => {
    fc.pre(files.length > 0);
    const original = writeVpk(files);
    const dataSize = files.reduce((sum, file) => sum + file.bytes.length, 0);
    const withTrailing = new Uint8Array(original.length + trailing.length);
    withTrailing.set(original);
    withTrailing.set(trailing, original.length);
    const declared = pick % (dataSize + 1); // 0..dataSize
    const view = new DataView(withTrailing.buffer);
    view.setUint32(12, declared, true);
    // an entry is fine iff it ends inside the declared section
    let offset = 0;
    let fits = true;
    for (const file of files) {
      offset += file.bytes.length;
      if (offset > declared) fits = false;
    }
    if (fits) {
      const back = readVpk(withTrailing);
      assert.equal(back.length, files.length);
      for (const file of back) assert.ok(bytesEqual(file.bytes, files.find((f) => f.path.toLowerCase() === file.path.toLowerCase()).bytes));
    } else {
      assert.throws(() => readVpk(withTrailing), /Malformed VPK entry data/);
    }
  }), 300);
});

test('V10: the data section may be larger than its entries (padding is not an error)', () => {
  check(fc.property(filesArb(4), fc.integer({ min: 0, max: 16 }), (files, padding) => {
    const original = writeVpk(files);
    const padded = new Uint8Array(original.length + padding);
    padded.set(original);
    new DataView(padded.buffer).setUint32(12, new DataView(original.buffer).getUint32(12, true) + padding, true);
    assert.equal(readVpk(padded).length, files.length);
  }), 100);
});
