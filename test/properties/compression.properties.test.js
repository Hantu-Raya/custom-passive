// BIN-10: compressSource2Resource / uncompressSource2ResourceZstd keep every Source 2 size field consistent and write a
// zstd frame the game's decoder accepts (checked with Node's libzstd, which verifies content checksums).
import assert from 'node:assert/strict';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { getSource2DataBlock, parseSource2Blocks } from '../../src/lib/source2BinaryKv3.js';
import { compressSource2Resource, uncompressSource2ResourceZstd } from '../../src/lib/source2ResourceCompression.js';
import { bytesEqual, fc } from './helpers/fc.js';
import { buildKv3V5, kv } from './helpers/kv3.js';
import { treeArb } from './helpers/kv3Arb.js';

const asyncCheck = (property, runs) => fc.assert(property, { seed: Number(process.env.FC_SEED ?? 20261213), numRuns: Number(process.env.FC_RUNS ?? 0) || runs });
const blank = (data, fields) => { const copy = data.slice(); for (const f of fields) for (let i = 0; i < 4; i += 1) copy[f + i] = 0; return copy; };

test('BIN-10: for any KV3 resource, compress yields consistent size fields and valid, checksummed zstd frames', async () => {
  const extras = fc.array(fc.tuple(fc.constantFrom('RERL', 'REDI', 'NTRO'), fc.uint8Array({ maxLength: 30 })), { maxLength: 2 });
  await asyncCheck(fc.asyncProperty(treeArb({ blobs: false }), extras, async (tree, extraBlocks) => {
    const built = buildKv3V5(tree, { extraBlocks: extraBlocks.map(([type, bytes]) => ({ type, bytes })) });
    const packed = await compressSource2Resource(built.bytes);
    const view = new DataView(packed.buffer, packed.byteOffset, packed.byteLength);
    assert.equal(view.getUint32(0, true), packed.length, 'file size word');
    const blocks = parseSource2Blocks(packed);
    assert.deepEqual(blocks.map((b) => b.type), [...extraBlocks.map(([type]) => type), 'DATA']);
    // untouched blocks are byte-identical
    extraBlocks.forEach(([, bytes], index) => assert.ok(bytesEqual(blocks[index].bytes, bytes)));
    const data = blocks.at(-1).bytes;
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const [c1, c2] = [dv.getInt32(76, true), dv.getInt32(84, true)];
    assert.equal(dv.getUint32(20, true), 2);
    assert.equal(dv.getInt32(52, true), c1 + c2);
    assert.equal(data.length, 120 + c1 + c2);
    assert.equal(dv.getInt32(72, true), built.raw1.length);
    assert.equal(dv.getInt32(80, true), built.raw2.length);
    const frame1 = data.subarray(120, 120 + c1);
    const frame2 = data.subarray(120 + c1);
    assert.ok(bytesEqual(zstdDecompressSync(frame1), built.raw1));
    assert.ok(bytesEqual(zstdDecompressSync(frame2), built.raw2));
    assert.ok(frame1[4] & 0x04 && frame2[4] & 0x04, 'content checksum flag');
    const broken = frame2.slice();
    broken[broken.length - 1] ^= 0xff;
    assert.throws(() => zstdDecompressSync(broken), 'checksum must be verified');
  }), 40);
});

test('BIN-10: uncompress(compress(r)) is r again, apart from the compression bookkeeping fields', async () => {
  await asyncCheck(fc.asyncProperty(treeArb({ blobs: false }), async (tree) => {
    const built = buildKv3V5(tree);
    const back = await uncompressSource2ResourceZstd(await compressSource2Resource(built.bytes));
    assert.ok(bytesEqual(blank(getSource2DataBlock(back), [20, 52, 76, 84]), blank(built.data, [20, 52, 76, 84])));
  }), 40);
});

test('BIN-10: compressing an already compressed resource, or one with blobs, never produces a different resource silently', async () => {
  await asyncCheck(fc.asyncProperty(treeArb({ blobs: false }), fc.uint8Array({ minLength: 1, maxLength: 20 }), async (tree, blob) => {
    const packed = await compressSource2Resource(buildKv3V5(tree).bytes);
    assert.ok(bytesEqual(await compressSource2Resource(packed), packed));
    const withBlob = buildKv3V5(kv.obj([...tree.entries, ['m_blob', kv.blob(blob)]]));
    await assert.rejects(compressSource2Resource(withBlob.bytes), /sizes are invalid/);
  }), 30);
});
