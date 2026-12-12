// BIN-6: zeroScaleClip changes only the DOUBLE_ONE type bytes of the bones' static scales, plus the size words that follow.
// Run over synthetic clips (LZ4, blob tail, random noise) and over every shipped clip template.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { decompressLz4Block } from '../../scripts/lib/lz4Block.mjs';
import { readClipScales, zeroScaleClip } from '../../scripts/lib/zeroScaleClip.mjs';
import { parseSource2Blocks } from '../../src/lib/source2BinaryKv3.js';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { buildKv3V5, kv, TYPE } from './helpers/kv3.js';
import { treeArb } from './helpers/kv3Arb.js';

const noise = treeArb({ blobs: false, aux: false, maxDepth: 2, empty: true });
const trackArb = noise.map((extra) => kv.obj([
  ['m_scaleRange', kv.obj([['m_flRangeStart', kv.double(1)], ['m_flRangeLength', kv.double(0)]])],
  ['m_bIsScaleStatic', kv.bool(true)],
  ['m_noise', extra]
]));
const clipArb = fc.tuple(fc.array(trackArb, { minLength: 1, maxLength: 5 }), noise, fc.uint8Array({ minLength: 1, maxLength: 60 }), fc.array(fc.nat(), { maxLength: 3 }))
  .map(([tracks, rest, blob, plan]) => ({
    tree: kv.obj([['m_trackCompressionSettings', kv.arr(tracks)], ['m_other', rest], ['m_data', kv.blob(blob)]]),
    tracks: tracks.length, plan
  }));

function dataOf(resource) {
  const blocks = parseSource2Blocks(resource);
  return { block: blocks.at(-1), blocks };
}

function assertPatchInvariants(clip, label) {
  const patched = zeroScaleClip(clip);
  const out = patched.bytes;
  const before = dataOf(clip);
  const after = dataOf(out);
  assert.equal(new DataView(out.buffer).getUint32(0, true), out.length, `${label}: file size word`);
  assert.deepEqual(after.blocks.map((b) => [b.type, b.offset]), before.blocks.map((b) => [b.type, b.offset]), `${label}: block layout`);
  assert.equal(after.block.offset + after.block.size, out.length, `${label}: DATA is last and sized`);
  // everything before DATA is identical except the file size word and the DATA entry's size word
  const dataEntry = 16 + (before.blocks.length - 1) * 12 + 8;
  const diff = [];
  for (let i = 0; i < before.block.offset; i += 1) if (out[i] !== clip[i]) diff.push(i);
  for (const i of diff) assert.ok(i < 4 || (i >= dataEntry && i < dataEntry + 4), `${label}: byte ${i} before DATA changed`);
  const d1 = before.block.bytes;
  const d2 = after.block.bytes;
  const v1 = new DataView(d1.buffer, d1.byteOffset, d1.byteLength);
  const v2 = new DataView(d2.buffer, d2.byteOffset, d2.byteLength);
  const c1 = v1.getInt32(76, true);
  const oldC2 = v1.getInt32(84, true);
  const newC2 = v2.getInt32(84, true);
  const headerDiff = [];
  for (let i = 0; i < 120; i += 1) if (d1[i] !== d2[i]) headerDiff.push(i);
  for (const i of headerDiff) assert.ok((i >= 52 && i < 56) || (i >= 84 && i < 88), `${label}: header byte ${i} changed`);
  assert.equal(v2.getInt32(52, true), c1 + newC2, `${label}: field 52`);
  assert.equal(d2.length, 120 + c1 + newC2 + (d1.length - 120 - c1 - oldC2), `${label}: DATA length`);
  // buffer 1 and the tail (blobs) are byte-identical
  assert.ok(bytesEqual(d2.subarray(120, 120 + c1), d1.subarray(120, 120 + c1)), `${label}: buffer 1`);
  assert.ok(bytesEqual(d2.subarray(120 + c1 + newC2), d1.subarray(120 + c1 + oldC2)), `${label}: blob tail`);
  // buffer 2 differs exactly at the scale type bytes, DOUBLE_ONE -> DOUBLE_ZERO
  const b1 = decompressLz4Block(d1.subarray(120 + c1, 120 + c1 + oldC2), v1.getInt32(80, true));
  const b2 = decompressLz4Block(d2.subarray(120 + c1, 120 + c1 + newC2), v2.getInt32(80, true));
  assert.equal(b1.length, b2.length);
  const scaleOffsets = readClipScales(clip).scales.map((node) => readClipScales(clip).buffer2At(node));
  const changed = [];
  for (let i = 0; i < b1.length; i += 1) if (b1[i] !== b2[i]) changed.push(i);
  assert.deepEqual(changed, [...scaleOffsets].sort((a, b) => a - b), `${label}: changed bytes`);
  for (const at of scaleOffsets) assert.deepEqual([b1[at], b2[at]], [TYPE.DOUBLE_ONE, TYPE.DOUBLE_ZERO]);
  // the result reads back as all zero and cannot be zeroed twice
  assert.ok(readClipScales(out).scales.every((node) => node.type === TYPE.DOUBLE_ZERO));
  assert.equal(readClipScales(out).scales.length, patched.bones);
  assert.throws(() => zeroScaleClip(out), /not 1\.0/);
  return patched;
}

test('BIN-6: synthetic clips (LZ4 + blob tail, random noise, 1..5 bones): only the scale type bytes and size words change', () => {
  check(fc.property(clipArb, ({ tree, tracks, plan }) => {
    const clip = buildKv3V5(tree, { compression: 'lz4', lz4Plan: plan, extraBlocks: [{ type: 'REDI', bytes: Uint8Array.from([1, 2, 3, 4, 5]) }] }).bytes;
    const patched = assertPatchInvariants(clip, 'synthetic');
    assert.equal(patched.bones, tracks);
  }), 120);
});

test('BIN-6: a bone whose scale is not 1.0, or not static, makes zeroScaleClip refuse the clip', () => {
  const arb = fc.tuple(clipArb, fc.nat(), fc.constantFrom('scale', 'static'));
  check(fc.property(arb, ([{ tree, tracks, plan }, pick, what]) => {
    const settings = tree.entries[0][1];
    const items = settings.items.map((track, index) => {
      if (index !== pick % tracks) return track;
      return kv.obj(track.entries.map(([key, node]) => {
        if (what === 'scale' && key === 'm_scaleRange') return [key, kv.obj([['m_flRangeStart', kv.double(0.5)], ['m_flRangeLength', kv.double(0)]])];
        if (what === 'static' && key === 'm_bIsScaleStatic') return [key, kv.bool(false)];
        return [key, node];
      }));
    });
    const broken = kv.obj([['m_trackCompressionSettings', kv.arr(items)], ...tree.entries.slice(1)]);
    const clip = buildKv3V5(broken, { compression: 'lz4', lz4Plan: plan }).bytes;
    assert.throws(() => zeroScaleClip(clip), /not 1\.0|animated scale/);
  }), 80);
});

test('BIN-6 (class a): every shipped clip template is a finished patch: all bones scale 0, sizes consistent, counts match the generated data, sha pinned', async () => {
  const { createHash } = await import('node:crypto');
  const { NPC_REMOVAL } = await import('../../src/data/npcRemoval.generated.js');
  const declared = Object.values(NPC_REMOVAL.clipOverrides).flatMap((byGroup) => Object.values(byGroup).flat());
  const files = readdirSync('public/templates/removal/clips', { recursive: true }).filter((name) => name.endsWith('.vnmclip_c.template'));
  assert.equal(files.length, declared.length, 'every shipped clip is declared, and every declared clip ships');
  for (const clip of declared) {
    const bytes = new Uint8Array(readFileSync(`public/${clip.templatePath}`));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), clip.templateSha256, clip.path);
    const { scales, dataBlock, data } = readClipScales(bytes);
    assert.equal(scales.length, clip.bones, clip.path);
    assert.ok(scales.every((node) => node.type === TYPE.DOUBLE_ZERO), `${clip.path}: a bone keeps its scale`);
    assert.equal(new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), bytes.length, 'file size word');
    assert.equal(dataBlock.offset + dataBlock.size, bytes.length, 'DATA is the last block');
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    assert.equal(view.getInt32(52, true), view.getInt32(76, true) + view.getInt32(84, true), `${clip.path}: header 52 = 76 + 84`);
    assert.ok(data.length >= 120 + view.getInt32(76, true) + view.getInt32(84, true), `${clip.path}: blob tail kept`);
    assert.ok(view.getInt32(56, true) > 0, `${clip.path}: still carries its pose blob`);
    assert.throws(() => zeroScaleClip(bytes), /not 1\.0/, 'already zeroed clips are refused');
  }
});
