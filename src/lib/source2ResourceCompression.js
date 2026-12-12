import { compress, decompress, init } from '@bokuweb/zstd-wasm';
import xxhash from 'xxhash-wasm';
import { toUint8Array } from './bytes.js';
import {
  BINARY_KV3_COMPRESSION_ZSTD,
  BINARY_KV3_HEADER_SIZE,
  parseSource2Blocks,
  rebuildSource2Resource,
  source2DataBlockIndex,
  splitUncompressedKv3Data,
  uncompressSource2Resource
} from './source2BinaryKv3.js';

const ZSTD_LEVEL = 10;

let zstdReadyPromise = null;
let xxhashReadyPromise = null;

async function ensureZstdReady() {
  zstdReadyPromise ??= init(`${import.meta.env?.BASE_URL || '/'}zstd.wasm`);
  await zstdReadyPromise;
}

async function ensureXxhashReady() {
  xxhashReadyPromise ??= xxhash();
  return xxhashReadyPromise;
}

const ZSTD_FRAME_MAGIC = 0xfd2fb528;
const ZSTD_DESCRIPTOR_RESERVED_BIT = 0x08;
const ZSTD_DESCRIPTOR_CHECKSUM_BIT = 0x04;

// Marks a single zstd frame as carrying a content checksum and appends `checksum` (low 32 bits of xxh64 of the
// uncompressed bytes). A frame whose descriptor already has the checksum bit keeps the checksum the encoder wrote.
export function withZstdContentChecksum(frame, checksum) {
  const bytes = toUint8Array(frame, 'zstd frame');
  if (bytes.byteLength < 6 || new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) !== ZSTD_FRAME_MAGIC) throw new Error('Not a zstd frame');
  const descriptor = bytes[4];
  if (descriptor & ZSTD_DESCRIPTOR_RESERVED_BIT) throw new Error('Invalid zstd frame header');
  if (descriptor & ZSTD_DESCRIPTOR_CHECKSUM_BIT) return bytes;
  const out = new Uint8Array(bytes.byteLength + 4);
  out.set(bytes, 0);
  out[4] |= ZSTD_DESCRIPTOR_CHECKSUM_BIT;
  new DataView(out.buffer).setUint32(out.byteLength - 4, checksum >>> 0, true);
  return out;
}

async function addZstdContentChecksum(compressedBytes, uncompressedBytes) {
  const { h64Raw } = await ensureXxhashReady();
  return withZstdContentChecksum(compressedBytes, Number(h64Raw(uncompressedBytes, 0n) & 0xffffffffn));
}

// The inverse for our own (zstd) resources, such as a Shop build's abilities.vdata_c. Stock LZ4 resources are not
// supported here; the Removal page only reads files the Shop compiled.
export async function uncompressSource2ResourceZstd(resourceBytes) {
  await ensureZstdReady();
  return uncompressSource2Resource(resourceBytes, { decompressZstd: (bytes) => decompress(bytes) });
}

// Plain zstd decompression for the preset templates, which ship as .zst; shares the one wasm init with compression.
export async function decompressZstdBytes(bytes) {
  await ensureZstdReady();
  return decompress(bytes);
}

export async function compressSource2Resource(resourceBytes) {
  const blocks = parseSource2Blocks(resourceBytes);
  const dataIndex = source2DataBlockIndex(blocks);
  const kv3 = splitUncompressedKv3Data(blocks[dataIndex].bytes);
  if (!kv3) return toUint8Array(resourceBytes, 'Source 2 resource');

  await ensureZstdReady();
  const compressedBuffer1 = await addZstdContentChecksum(compress(kv3.buffer1, ZSTD_LEVEL), kv3.buffer1);
  const compressedBuffer2 = await addZstdContentChecksum(compress(kv3.buffer2, ZSTD_LEVEL), kv3.buffer2);
  const compressedTotalSize = compressedBuffer1.byteLength + compressedBuffer2.byteLength;

  const headerView = new DataView(kv3.header.buffer, kv3.header.byteOffset, kv3.header.byteLength);
  headerView.setUint32(20, BINARY_KV3_COMPRESSION_ZSTD, true);
  headerView.setUint16(24, 0, true);
  headerView.setUint16(26, 0, true);
  headerView.setInt32(52, compressedTotalSize, true);
  headerView.setInt32(76, compressedBuffer1.byteLength, true);
  headerView.setInt32(84, compressedBuffer2.byteLength, true);

  const compressedData = new Uint8Array(BINARY_KV3_HEADER_SIZE + compressedTotalSize);
  compressedData.set(kv3.header, 0);
  compressedData.set(compressedBuffer1, BINARY_KV3_HEADER_SIZE);
  compressedData.set(compressedBuffer2, BINARY_KV3_HEADER_SIZE + compressedBuffer1.byteLength);

  const compressedBlocks = blocks.map((block, index) => (index === dataIndex ? { ...block, bytes: compressedData } : block));
  return rebuildSource2Resource(compressedBlocks);
}
