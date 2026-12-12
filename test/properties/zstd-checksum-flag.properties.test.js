// The Shop appends a zstd content checksum to each compressed KV3 buffer (the game's decoder wants it). The old code did
// `out[4] |= 0x04` and appended 4 more bytes unconditionally, assuming the encoder never sets the checksum flag itself.
// A frame that already has a checksum would end up with the flag set and an extra, unparseable 4 bytes.
// Oracle: Node's own libzstd (zlib.zstdDecompressSync verifies content checksums).
import assert from 'node:assert/strict';
import test from 'node:test';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { withZstdContentChecksum } from '../../src/lib/source2ResourceCompression.js';
import { bytesEqual, check, fc } from './helpers/fc.js';

const frameOf = (data, { checksum, contentSize }) => zstdCompressSync(data, { params: { [constants.ZSTD_c_checksumFlag]: checksum ? 1 : 0, [constants.ZSTD_c_contentSizeFlag]: contentSize ? 1 : 0 } });
const dataArb = fc.oneof(fc.uint8Array({ maxLength: 300 }), fc.integer({ min: 0, max: 5000 }).map((n) => new Uint8Array(n).fill(n & 0xff)));

test('zstd checksum: whatever the encoder did with its checksum flag, the result decodes and the checksum is enforced', () => {
  const arb = fc.tuple(dataArb, fc.boolean(), fc.boolean(), fc.nat());
  check(fc.property(arb, ([data, alreadyChecksummed, contentSize, flip]) => {
    const plain = frameOf(data, { checksum: false, contentSize });
    const reference = frameOf(data, { checksum: true, contentSize });
    const checksum = new DataView(reference.buffer, reference.byteOffset, reference.byteLength).getUint32(reference.byteLength - 4, true);
    const out = withZstdContentChecksum(alreadyChecksummed ? reference : plain, checksum);
    assert.ok(bytesEqual(zstdDecompressSync(out), data));
    assert.ok(out[4] & 0x04, 'checksum flag not set');
    assert.equal(out.byteLength, reference.byteLength, 'exactly one 4-byte checksum');
    // the stored checksum is real: corrupting it makes libzstd reject the frame
    const broken = out.slice();
    broken[broken.length - 1 - (flip % 4)] ^= 0x01;
    assert.throws(() => zstdDecompressSync(broken));
  }), 300);
});

test('zstd checksum: a frame that already carries a checksum is returned unchanged', () => {
  check(fc.property(dataArb, (data) => {
    const reference = frameOf(data, { checksum: true, contentSize: true });
    assert.ok(bytesEqual(withZstdContentChecksum(reference, 0xdeadbeef), reference));
  }), 100);
});

test('zstd checksum: input that is not a plain zstd frame is rejected', () => {
  assert.throws(() => withZstdContentChecksum(new Uint8Array(10), 0), /Not a zstd frame/);
  assert.throws(() => withZstdContentChecksum(Uint8Array.from([0x28, 0xb5, 0x2f, 0xfd, 0x08, 0, 0, 0]), 0), /Invalid zstd frame header/);
  check(fc.property(fc.uint8Array({ maxLength: 5 }), (bytes) => {
    assert.throws(() => withZstdContentChecksum(bytes, 0), /Not a zstd frame/);
  }), 50);
});
