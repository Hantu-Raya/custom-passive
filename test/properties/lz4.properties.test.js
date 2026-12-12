// BIN-4 / BIN-5: the LZ4 block decoder and the literal-only encoder used for patched clips.
import assert from 'node:assert/strict';
import test from 'node:test';
import { decompressLz4Block } from '../../scripts/lib/lz4Block.mjs';
import { lz4LiteralBlock } from '../../scripts/lib/zeroScaleClip.mjs';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { lz4Encode } from './helpers/lz4.js';

const BOUNDARY_LENGTHS = [0, 1, 14, 15, 16, 269, 270, 271, 524, 525, 526, 779, 780, 781, 4094, 4095, 4096, 65535, 65536];

test('BIN-4: decompress(lz4LiteralBlock(x), |x|) == x at every token / length-extension boundary', () => {
  for (const length of BOUNDARY_LENGTHS) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 31 + 7) & 0xff);
    assert.ok(bytesEqual(decompressLz4Block(lz4LiteralBlock(bytes), length), bytes), `length ${length}`);
  }
  // exhaustive over every length up to the second extension byte plus margin
  for (let length = 0; length <= 1100; length += 1) {
    const bytes = new Uint8Array(length).fill(length & 0xff);
    assert.ok(bytesEqual(decompressLz4Block(lz4LiteralBlock(bytes), length), bytes), `length ${length}`);
  }
});

test('BIN-4: literal-only blocks decode for random contents and lengths', () => {
  check(fc.property(fc.uint8Array({ maxLength: 1000 }), (bytes) => {
    assert.ok(bytesEqual(decompressLz4Block(lz4LiteralBlock(bytes), bytes.length), bytes));
  }), 300);
});

test('BIN-5: any valid encoding with matches (overlap offset 1, far references, runs) decodes to the original', () => {
  const repetitive = fc.array(fc.tuple(fc.uint8Array({ minLength: 1, maxLength: 6 }), fc.integer({ min: 1, max: 40 })), { maxLength: 30 })
    .map((runs) => Uint8Array.from(runs.flatMap(([unit, times]) => Array.from({ length: times }, () => [...unit]).flat())));
  const arb = fc.tuple(fc.oneof(fc.uint8Array({ maxLength: 400 }), repetitive), fc.array(fc.nat(), { maxLength: 6 }));
  check(fc.property(arb, ([data, plan]) => {
    assert.ok(bytesEqual(decompressLz4Block(lz4Encode(data, plan), data.length), data));
  }), 400);
});

test('BIN-5: truncated input throws instead of returning partial data; so does any wrong uncompressedSize', () => {
  const arb = fc.tuple(fc.uint8Array({ minLength: 1, maxLength: 200 }), fc.array(fc.nat(), { maxLength: 4 }), fc.nat(), fc.integer({ min: -3, max: 3 }));
  check(fc.property(arb, ([data, plan, cut, delta]) => {
    const encoded = lz4Encode(data, plan);
    assert.throws(() => decompressLz4Block(encoded.subarray(0, cut % encoded.length), data.length));
    fc.pre(delta !== 0);
    fc.pre(data.length + delta >= 0);
    assert.throws(() => decompressLz4Block(encoded, data.length + delta));
  }), 400);
});

test('BIN-5: a match that points before the start of the output is rejected', () => {
  // token: 1 literal + match len 4, offset 5 but only 1 byte written so far
  assert.throws(() => decompressLz4Block(Uint8Array.from([0x10, 0x41, 0x05, 0x00]), 5), /offset 5 is invalid/);
  assert.throws(() => decompressLz4Block(Uint8Array.from([0x10, 0x41, 0x00, 0x00]), 5), /offset 0 is invalid/);
});
