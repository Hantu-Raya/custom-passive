// BIN-7: uncompressSource2Resource decompresses the two main buffers and silently dropped everything after them, i.e. the
// binary blobs of an animation clip (AGENTS.md: "never round-trip a clip through it"). It must keep the blob or throw.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { decompressLz4Block } from '../../scripts/lib/lz4Block.mjs';
import { getSource2DataBlock, parseSource2Blocks, rebuildSource2Resource, uncompressSource2Resource } from '../../src/lib/source2BinaryKv3.js';
import { check, fc } from './helpers/fc.js';
import { buildKv3V5, kv } from './helpers/kv3.js';
import { countBlobs, treeArb } from './helpers/kv3Arb.js';

const OPTIONS = { decompressZstd: zstdDecompressSync, decompressLz4: decompressLz4Block };
const endsWith = (haystack, needle) => haystack.length >= needle.length && needle.every((byte, index) => haystack[haystack.length - needle.length + index] === byte);

test('BIN-7: for every resource with blobs and every compression method, uncompress keeps all blob bytes or throws', () => {
  const arb = fc.tuple(treeArb({ blobs: true }), fc.constantFrom('none', 'lz4', 'zstd'), fc.uint8Array({ minLength: 1, maxLength: 30 }), fc.array(fc.nat(), { maxLength: 3 }));
  check(fc.property(arb, ([generated, compression, extraBlob, plan]) => {
    const tree = kv.obj([...generated.entries, ['m_forced_blob', kv.blob(extraBlob)]]);
    assert.ok(countBlobs(tree) >= 1);
    const built = buildKv3V5(tree, { compression, lz4Plan: plan });
    let out;
    try {
      out = uncompressSource2Resource(built.bytes, OPTIONS);
    } catch (error) {
      assert.ok(error instanceof Error);
      return; // refusing is allowed
    }
    const data = getSource2DataBlock(out);
    assert.ok(endsWith(data, [...built.blobData]), `${compression}: blob bytes were dropped (${built.blobData.length} blob bytes in, DATA is ${data.length} bytes)`);
  }), 200);
});

test('BIN-7: without blobs every compression method still uncompresses to the same KV3 content', () => {
  const arb = fc.tuple(treeArb({ blobs: false }), fc.constantFrom('none', 'lz4', 'zstd'), fc.array(fc.nat(), { maxLength: 3 }));
  check(fc.property(arb, ([tree, compression, plan]) => {
    const plain = buildKv3V5(tree);
    const packed = buildKv3V5(tree, { compression, lz4Plan: plan });
    const back = getSource2DataBlock(uncompressSource2Resource(packed.bytes, OPTIONS));
    // identical except the compression bookkeeping fields in the 120-byte header
    const want = plain.data.slice();
    const got = back.slice();
    for (const field of [20, 24, 26, 52, 76, 84]) for (let i = 0; i < 4; i += 1) { want[field + i] = 0; got[field + i] = 0; }
    assert.deepEqual(got, want);
  }), 200);
});

test('BIN-7: parse -> rebuild preserves every block (type and bytes), also when extra blocks are present', () => {
  const arb = fc.tuple(treeArb({ blobs: true }), fc.array(fc.tuple(fc.constantFrom('RERL', 'REDI', 'NTRO', 'STAT'), fc.uint8Array({ maxLength: 40 })), { maxLength: 3 }));
  check(fc.property(arb, ([tree, extras]) => {
    const built = buildKv3V5(tree, { extraBlocks: extras.map(([type, bytes]) => ({ type, bytes })) });
    const blocks = parseSource2Blocks(built.bytes);
    const again = parseSource2Blocks(rebuildSource2Resource(blocks));
    assert.deepEqual(again.map((b) => [b.type, [...b.bytes]]), blocks.map((b) => [b.type, [...b.bytes]]));
  }), 150);
});

test('BIN-7 (class a): the shipped clip templates (LZ4 + blobs) are refused by uncompress', () => {
  const clips = readdirSync('public/templates/removal/clips', { recursive: true }).filter((name) => name.endsWith('.vnmclip_c.template')).map((name) => `public/templates/removal/clips/${name}`);
  assert.equal(clips.length, 5);
  for (const file of clips) {
    const bytes = new Uint8Array(readFileSync(file));
    assert.throws(() => uncompressSource2Resource(bytes, OPTIONS), /blob/i, file);
  }
});
