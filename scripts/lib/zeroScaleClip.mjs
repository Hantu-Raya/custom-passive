// Rewrites a compiled animation clip (.vnmclip_c) so every bone has scale 0 for the whole clip: the unit
// vanishes while the clip plays, and stays gone when the clip's last frame is held (death clips).
//
// The clip's DATA is Binary KV3 v5, LZ4-compressed, with the pose data in a binary blob. Each bone's
// m_trackCompressionSettings entry has a static scale (m_bIsScaleStatic) stored as m_scaleRange.m_flRangeStart,
// which stock clips encode as the bare type DOUBLE_ONE. Swapping that type byte for DOUBLE_ZERO changes no
// size or offset. Only buffer 2 (which holds the types) is decompressed, patched and written back as a
// literal-only LZ4 block; buffer 1, the blob section and every block before DATA stay byte-for-byte.
import { toUint8Array } from '../../src/lib/bytes.js';
import { parseSource2Blocks, rebuildSource2Resource } from '../../src/lib/source2BinaryKv3.js';
import { KV3_TYPE, walkBinaryKv3Strings } from '../../src/lib/source2Kv3Walker.js';
import { decompressLz4Block } from '../../src/lib/lz4Block.js';

const HEADER_SIZE = 120;
const LZ4 = 1;

function fail(message) {
  throw new Error(message);
}

// A valid LZ4 block that is one literal-only sequence (any LZ4 decoder reads it back unchanged).
export function lz4LiteralBlock(bytes) {
  const head = [(Math.min(bytes.length, 15) << 4) & 0xff];
  if (bytes.length >= 15) {
    let rest = bytes.length - 15;
    while (rest >= 255) {
      head.push(255);
      rest -= 255;
    }
    head.push(rest);
  }
  const block = new Uint8Array(head.length + bytes.length);
  block.set(head, 0);
  block.set(bytes, head.length);
  return block;
}

// Decompresses a clip's main buffers into a walkable copy. Returns the parts zeroScaleClip needs and
// `scales`: every bone's static-scale node ({ path, type, typeOffset }), with `buffer2At(node)` mapping a
// node's type byte to its index in `buffer2`.
export function readClipScales(clipBytes) {
  const raw = toUint8Array(clipBytes, 'Clip');
  const blocks = parseSource2Blocks(raw);
  const dataIndex = blocks.findIndex((block) => block.type === 'DATA');
  if (dataIndex < 0) fail('Clip has no DATA block');
  const dataBlock = blocks[dataIndex];
  if (dataBlock.offset + dataBlock.size !== raw.byteLength) fail('Clip DATA is not the last block');
  const data = dataBlock.bytes;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if ((view.getUint32(0, true) & 0xff) !== 5) fail('Clip DATA is not Binary KV3 v5');
  if (view.getUint32(20, true) !== LZ4) fail('Clip DATA is not LZ4-compressed');
  const size1 = view.getInt32(72, true);
  const compressed1 = view.getInt32(76, true);
  const size2 = view.getInt32(80, true);
  const compressed2 = view.getInt32(84, true);
  // The main buffers are each one LZ4 block whatever their size; only blobs are chunked by the frame size.
  const buffer1 = decompressLz4Block(data.slice(HEADER_SIZE, HEADER_SIZE + compressed1), size1);
  const buffer2 = new Uint8Array(decompressLz4Block(data.slice(HEADER_SIZE + compressed1, HEADER_SIZE + compressed1 + compressed2), size2));

  // Walk an uncompressed copy to find the type byte of every bone's static scale.
  const header = data.slice(0, HEADER_SIZE);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(20, 0, true);
  headerView.setUint16(26, 0, true);
  headerView.setInt32(76, size1, true);
  headerView.setInt32(84, size2, true);
  const flat = new Uint8Array(HEADER_SIZE + size1 + size2);
  flat.set(header, 0);
  flat.set(buffer1, HEADER_SIZE);
  flat.set(buffer2, HEADER_SIZE + size1);
  const walkable = rebuildSource2Resource(blocks.map((block, index) => (index === dataIndex ? { ...block, bytes: flat } : block)));
  const walkableData = parseSource2Blocks(walkable).find((block) => block.type === 'DATA');
  const buffer2Start = walkableData.offset + HEADER_SIZE + size1;
  const tracks = [];
  const scales = [];
  walkBinaryKv3Strings(walkable, () => {}, {
    onNode: (node) => {
      const [field, index, key, leaf] = node.path;
      if (field !== 'm_trackCompressionSettings') return;
      if (node.path.length === 2) tracks.push(index);
      if (key === 'm_scaleRange' && leaf === 'm_flRangeStart') scales.push(node);
      if (key === 'm_bIsScaleStatic' && node.path.length === 3 && node.type !== KV3_TYPE.BOOLEAN_TRUE) fail(`Bone ${index} has an animated scale`);
    }
  });
  if (tracks.length === 0 || scales.length !== tracks.length) fail(`Expected one scale per bone: ${scales.length} scales, ${tracks.length} bones`);
  return { raw, dataBlock, data, compressed1, compressed2, buffer2, scales, buffer2At: (node) => node.typeOffset - buffer2Start };
}

// Returns { bytes, bones }: the patched clip and how many bone scales were zeroed.
export function zeroScaleClip(clipBytes) {
  const { raw, dataBlock, data, compressed1, compressed2, buffer2, scales, buffer2At } = readClipScales(clipBytes);
  for (const node of scales) {
    const at = buffer2At(node);
    if (node.type !== KV3_TYPE.DOUBLE_ONE || buffer2[at] !== KV3_TYPE.DOUBLE_ONE) fail(`Bone ${node.path[1]} scale is not 1.0 (type ${node.type})`);
    buffer2[at] = KV3_TYPE.DOUBLE_ZERO;
  }
  const staticScale = scales;

  // Same DATA with buffer 2 swapped; then the original file with only its size and the DATA size updated.
  const block2 = lz4LiteralBlock(buffer2);
  const tail = data.slice(HEADER_SIZE + compressed1 + compressed2);
  const nextData = new Uint8Array(HEADER_SIZE + compressed1 + block2.length + tail.length);
  nextData.set(data.slice(0, HEADER_SIZE + compressed1), 0);
  nextData.set(block2, HEADER_SIZE + compressed1);
  nextData.set(tail, HEADER_SIZE + compressed1 + block2.length);
  const nextView = new DataView(nextData.buffer);
  nextView.setInt32(84, block2.length, true);
  nextView.setInt32(52, compressed1 + block2.length, true);

  const out = new Uint8Array(dataBlock.offset + nextData.length);
  out.set(raw.subarray(0, dataBlock.offset), 0);
  out.set(nextData, dataBlock.offset);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, out.byteLength, true);
  const blockTable = 8 + outView.getUint32(8, true);
  const blockCount = outView.getUint32(12, true);
  let found = false;
  for (let index = 0; index < blockCount; index += 1) {
    const entry = blockTable + index * 12;
    if (String.fromCharCode(...out.subarray(entry, entry + 4)) !== 'DATA') continue;
    outView.setUint32(entry + 8, nextData.length, true);
    found = true;
  }
  if (!found) fail('Clip block table has no DATA entry');
  return { bytes: out, bones: staticScale.length };
}
