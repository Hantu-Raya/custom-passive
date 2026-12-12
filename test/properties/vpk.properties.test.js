// VPK writer/reader/crc32 properties (held invariants; bugs V8-V11 have their own files).
import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32 as zlibCrc32 } from 'node:zlib';
import { crc32 } from '../../src/lib/crc32.js';
import { readVpk } from '../../src/lib/vpkReader.js';
import { writeVpk } from '../../src/lib/vpkWriter.js';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { filesArb, normalizedKey, parseVpkTree } from './helpers/vpk.js';

test('crc32: equals zlib.crc32 for every byte string, and the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
  check(fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
    assert.equal(crc32(bytes), zlibCrc32(bytes));
  }), 300);
});

test('VPK: readVpk(writeVpk(files)) returns the same paths and bytes (as a set)', () => {
  check(fc.property(filesArb(), (files) => {
    const back = readVpk(writeVpk(files));
    const byPath = (list) => new Map(list.map((file) => [file.path, file.bytes]));
    assert.equal(back.length, files.length);
    const want = byPath(files);
    for (const file of back) assert.ok(want.has(file.path) && bytesEqual(want.get(file.path), file.bytes), file.path);
  }), 300);
});

test('VPK: header, tree and data sections are self-consistent (independent parse): sizes, CRCs, contiguous offsets in input order', () => {
  check(fc.property(filesArb(), (files) => {
    const vpk = writeVpk(files);
    const { header, entries, treeEndsAt, expectedTreeEnd } = parseVpkTree(vpk);
    assert.equal(header.magic, 0x55aa1234);
    assert.equal(header.version, 2);
    assert.equal(treeEndsAt, expectedTreeEnd);
    assert.equal(header.fileDataSize, files.reduce((sum, file) => sum + file.bytes.length, 0));
    assert.equal(vpk.length, 28 + header.treeSize + header.fileDataSize);
    assert.equal(entries.length, files.length);
    // the data section holds the files back to back in input order
    let offset = 0;
    const entryByKey = new Map(entries.map((entry) => [normalizedKey(`${entry.dir === ' ' ? '' : `${entry.dir}/`}${entry.name}.${entry.ext}`), entry]));
    for (const file of files) {
      const entry = entryByKey.get(normalizedKey(file.path));
      assert.ok(entry, file.path);
      assert.equal(entry.offset, offset);
      assert.equal(entry.length, file.bytes.length);
      assert.equal(entry.crc, zlibCrc32(file.bytes));
      assert.equal(entry.preload, 0);
      assert.equal(entry.archive, 0x7fff);
      assert.equal(entry.terminator, 0xffff);
      assert.ok(bytesEqual(vpk.subarray(28 + header.treeSize + entry.offset, 28 + header.treeSize + entry.offset + entry.length), file.bytes));
      offset += file.bytes.length;
    }
  }), 300);
});

test('VPK: the writer normalises backslashes and a leading slash, and needs an extension', () => {
  const arb = fc.tuple(filesArb(4), fc.constantFrom('', '/', '//', '\\'));
  check(fc.property(arb, ([files, lead]) => {
    const mangled = files.map((file) => ({ ...file, path: lead + file.path.replaceAll('/', lead === '\\' ? '\\' : '/') }));
    const back = readVpk(writeVpk(mangled));
    assert.deepEqual(back.map((file) => file.path).sort(), files.map((file) => file.path).sort());
  }), 150);
  for (const bad of ['noext', 'dir/noext', 'a/.hidden', 'a/b.']) assert.throws(() => writeVpk([{ path: bad, bytes: new Uint8Array(1) }]), /needs extension/);
});

test('VPK: readVpk on any single-byte corruption returns files or throws an Error (no hang, no other exception)', () => {
  const arb = fc.tuple(filesArb(4), fc.nat(), fc.integer({ min: 0, max: 255 }));
  check(fc.property(arb, ([files, position, value]) => {
    const vpk = writeVpk(files);
    vpk[position % vpk.length] = value;
    try {
      const result = readVpk(vpk);
      assert.ok(Array.isArray(result));
    } catch (error) {
      assert.ok(error instanceof Error && !(error instanceof TypeError) && !(error instanceof RangeError), `${error?.constructor?.name}: ${error?.message}`);
    }
  }), 400);
});
