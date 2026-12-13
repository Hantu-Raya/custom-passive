// Overwrites doubles in a compiled Source 2 resource whose DATA block is Binary KV3 v5 (vmat_c and the like), the
// way snow_lite/build.py in Deadlock-mods-collection does: decompress, replace each double found by its stock value,
// and write DATA back uncompressed (method 0, what resourcecompiler itself writes for small files). Later blocks keep
// 16-byte alignment; their offsets and the file size are fixed.
import { decompressLz4Block } from '../../src/lib/lz4Block.js';

const KV3_V5_MAGIC = 0x4b563305; // "\x053VK"
const KV3_V5_HEADER = 120;

function blockTable(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blockOffset = view.getUint32(8, true);
  const count = view.getUint32(12, true);
  const out = [];
  for (let index = 0, entry = 8 + blockOffset; index < count; index += 1, entry += 12) {
    const tag = String.fromCharCode(...bytes.subarray(entry, entry + 4));
    out.push({ tag, offset: entry + 4 + view.getUint32(entry + 4, true), size: view.getUint32(entry + 8, true), entry });
  }
  return out;
}

// edits: [{ name, from, to }]; `from` matches a stored double within `tolerance` (Source2Viewer prints six decimals).
// Each `from` must match exactly one double, or the patch is refused.
export function patchKv3Doubles(resource, edits, { tolerance = 1e-6 } = {}) {
  const bytes = Uint8Array.from(resource);
  const blocks = blockTable(bytes);
  const dataBlock = blocks.find((block) => block.tag === 'DATA') || (() => { throw new Error('No DATA block'); })();
  const data = bytes.subarray(dataBlock.offset, dataBlock.offset + dataBlock.size);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== KV3_V5_MAGIC) throw new Error('DATA is not Binary KV3 v5');
  if (view.getUint32(56, true) !== 0) throw new Error(`KV3 has ${view.getUint32(56, true)} blobs; not handled`);
  const method = view.getUint32(20, true);
  const [size0, compressed0, size1, compressed1] = [72, 76, 80, 84].map((offset) => view.getUint32(offset, true));
  let buffer0;
  let buffer1;
  let tail;
  const start = KV3_V5_HEADER;
  if (method === 1) {
    buffer0 = decompressLz4Block(data.subarray(start, start + compressed0), size0);
    buffer1 = Uint8Array.from(decompressLz4Block(data.subarray(start + compressed0, start + compressed0 + compressed1), size1));
    tail = data.subarray(start + compressed0 + compressed1);
  } else if (method === 0) {
    buffer0 = data.subarray(start, start + size0);
    buffer1 = Uint8Array.from(data.subarray(start + size0, start + size0 + size1));
    tail = data.subarray(start + size0 + size1);
  } else {
    throw new Error(`KV3 compression method ${method} not handled`);
  }
  const values = new DataView(buffer1.buffer, buffer1.byteOffset, buffer1.byteLength);
  for (const { name, from, to } of edits) {
    const hits = [];
    for (let index = 0; index + 8 <= buffer1.byteLength; index += 1) {
      const value = values.getFloat64(index, true);
      if (Number.isFinite(value) && Math.abs(value - from) <= tolerance * Math.max(1, Math.abs(from))) hits.push(index);
    }
    if (hits.length !== 1) throw new Error(`${name}: ${from} found ${hits.length} times in the KV3 buffer; refusing to guess`);
    values.setFloat64(hits[0], to, true);
  }
  const header = Uint8Array.from(data.subarray(0, KV3_V5_HEADER));
  const headerView = new DataView(header.buffer);
  headerView.setUint32(20, 0, true);
  headerView.setUint16(24, 0, true);
  headerView.setUint16(26, 0, true);
  headerView.setUint32(72, buffer0.byteLength, true);
  headerView.setUint32(76, 0, true);
  headerView.setUint32(80, buffer1.byteLength, true);
  headerView.setUint32(84, 0, true);
  headerView.setUint32(52, headerView.getUint32(48, true), true);
  const newData = concat([header, buffer0, buffer1, tail]);

  const later = blocks.filter((block) => block.offset > dataBlock.offset).sort((a, b) => a.offset - b.offset);
  const parts = [bytes.subarray(0, dataBlock.offset), newData];
  let length = dataBlock.offset + newData.byteLength;
  const moved = [];
  for (const block of later) {
    const pad = (16 - (length % 16)) % 16;
    if (pad) parts.push(new Uint8Array(pad));
    length += pad;
    moved.push([block, length]);
    parts.push(bytes.subarray(block.offset, block.offset + block.size));
    length += block.size;
  }
  const out = concat(parts);
  const outView = new DataView(out.buffer);
  outView.setUint32(dataBlock.entry + 8, newData.byteLength, true);
  for (const [block, at] of moved) outView.setUint32(block.entry + 4, at - (block.entry + 4), true);
  outView.setUint32(0, out.byteLength, true);
  return out;
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}
