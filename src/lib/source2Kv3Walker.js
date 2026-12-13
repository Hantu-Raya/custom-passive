// Read-only walk over an uncompressed Binary KV3 v5 resource. Reports every
// scalar node with its key path and, for strings, the absolute offset of the
// int32 string-id slot so callers can patch the value in a copy.
// `onStrings` (optional) receives the string table before the walk starts.
// `onNode` (optional) sees every node with the absolute offset of its type byte, so a caller can swap
// same-size types (e.g. DOUBLE_ONE for DOUBLE_ZERO). `onScalar` (optional) sees every scalar stored in a buffer
// ({ path, type, slotOffset, size }), so a caller can read a number. Binary blobs (animation clips) are skipped, not read.
// Used by /removal (generator, browser patching, tests) and by source2PassiveFlags.js (the one KV3 parser).
import { toUint8Array } from './bytes.js';
import { align, BINARY_KV3_HEADER_SIZE, parseSource2Blocks } from './source2BinaryKv3.js';

export const KV3_TYPE = Object.freeze({
  NULL: 1,
  BOOLEAN: 2,
  INT64: 3,
  UINT64: 4,
  DOUBLE: 5,
  STRING: 6,
  BINARY_BLOB: 7,
  ARRAY: 8,
  OBJECT: 9,
  ARRAY_TYPED: 10,
  INT32: 11,
  UINT32: 12,
  BOOLEAN_TRUE: 13,
  BOOLEAN_FALSE: 14,
  INT64_ZERO: 15,
  INT64_ONE: 16,
  DOUBLE_ZERO: 17,
  DOUBLE_ONE: 18,
  FLOAT: 19,
  INT16: 20,
  UINT16: 21,
  INT32_AS_BYTE: 23,
  ARRAY_TYPE_BYTE_LENGTH: 24,
  ARRAY_TYPE_AUXILIARY_BUFFER: 25
});

// Binary KV3 encodes an empty string as string id -1.
export const KV3_EMPTY_STRING_ID = -1;

const EMPTY_TYPES = new Set([
  KV3_TYPE.NULL,
  KV3_TYPE.BOOLEAN_TRUE,
  KV3_TYPE.BOOLEAN_FALSE,
  KV3_TYPE.INT64_ZERO,
  KV3_TYPE.INT64_ONE,
  KV3_TYPE.DOUBLE_ZERO,
  KV3_TYPE.DOUBLE_ONE
]);
const SCALAR_BUFFERS = new Map([
  [KV3_TYPE.BOOLEAN, ['bytes1', 1]],
  [KV3_TYPE.INT32_AS_BYTE, ['bytes1', 1]],
  [KV3_TYPE.INT16, ['bytes2', 2]],
  [KV3_TYPE.UINT16, ['bytes2', 2]],
  [KV3_TYPE.INT32, ['bytes4', 4]],
  [KV3_TYPE.UINT32, ['bytes4', 4]],
  [KV3_TYPE.FLOAT, ['bytes4', 4]],
  [KV3_TYPE.STRING, ['bytes4', 4]],
  [KV3_TYPE.INT64, ['bytes8', 8]],
  [KV3_TYPE.UINT64, ['bytes8', 8]],
  [KV3_TYPE.DOUBLE, ['bytes8', 8]]
]);
const TRAILER = 0xffeedd00;
const TEXT_DECODER = new TextDecoder('utf-8');

function fail(message) {
  throw new Error(message);
}

function segment(bytes, start, size, absoluteBase) {
  return { bytes: bytes.subarray(start, start + size), offset: 0, absoluteBase };
}

function take(seg, size, label) {
  if (seg.offset + size > seg.bytes.byteLength) fail(`Binary KV3 truncated while reading ${label}`);
  const start = seg.offset;
  seg.offset += size;
  return seg.bytes.subarray(start, start + size);
}

function readUint8(seg, label) {
  return take(seg, 1, label)[0];
}

function readInt32(seg, label = 'int32') {
  const bytes = take(seg, 4, label);
  return new DataView(bytes.buffer, bytes.byteOffset, 4).getInt32(0, true);
}

function readCString(seg) {
  const start = seg.offset;
  while (seg.offset < seg.bytes.byteLength && seg.bytes[seg.offset] !== 0) seg.offset += 1;
  if (seg.offset >= seg.bytes.byteLength) fail('Unterminated Binary KV3 string');
  const value = TEXT_DECODER.decode(seg.bytes.subarray(start, seg.offset));
  seg.offset += 1;
  return value;
}

function splitBuffer(bytes, counts, absoluteBase, includeObjectLengths) {
  let offset = 0;
  const out = {};
  if (includeObjectLengths) {
    const size = counts.countObjects * 4;
    out.objectLengths = segment(bytes, offset, size, absoluteBase + offset);
    offset += size;
  }
  out.bytes1 = segment(bytes, offset, counts.countBytes1, absoluteBase + offset);
  offset += counts.countBytes1;
  if (counts.countBytes2 > 0) offset = align(offset, 2);
  out.bytes2 = segment(bytes, offset, counts.countBytes2 * 2, absoluteBase + offset);
  offset += counts.countBytes2 * 2;
  if (counts.countBytes4 > 0) offset = align(offset, 4);
  out.bytes4 = segment(bytes, offset, counts.countBytes4 * 4, absoluteBase + offset);
  offset += counts.countBytes4 * 4;
  if (counts.countBytes8 > 0) offset = align(offset, 8);
  out.bytes8 = segment(bytes, offset, counts.countBytes8 * 8, absoluteBase + offset);
  offset += counts.countBytes8 * 8;
  out.endOffset = offset;
  return out;
}

function readType(ctx) {
  const typeOffset = ctx.dataBlockOffset + ctx.types.absoluteBase + ctx.types.offset;
  let type = readUint8(ctx.types, 'type');
  let flag = 0;
  if ((type & 0x80) > 0) {
    type &= 0x3f;
    flag = readUint8(ctx.types, 'flag');
  }
  return { type, flag, typeOffset };
}

function stringById(ctx, id) {
  if (id === KV3_EMPTY_STRING_ID) return '';
  if (id < 0 || id >= ctx.strings.length) fail(`Binary KV3 string id ${id} is out of bounds`);
  return ctx.strings[id];
}

function walkRepeated(ctx, length, typeInfo, path) {
  for (let index = 0; index < length; index += 1) walkValue(ctx, typeInfo, [...path, index]);
}

function walkValue(ctx, typeInfo, path) {
  const { type } = typeInfo;
  ctx.onNode?.({ path, type, typeOffset: typeInfo.typeOffset });
  if (EMPTY_TYPES.has(type)) return;
  const scalar = SCALAR_BUFFERS.get(type);
  if (scalar) {
    const seg = ctx.buffer[scalar[0]];
    const slotOffset = ctx.dataBlockOffset + seg.absoluteBase + seg.offset;
    const raw = take(seg, scalar[1], scalar[0]);
    ctx.onScalar?.({ path, type, slotOffset, size: scalar[1] });
    if (type === KV3_TYPE.STRING) {
      const stringId = new DataView(raw.buffer, raw.byteOffset, 4).getInt32(0, true);
      ctx.visit({ path, type, flag: typeInfo.flag, slotOffset, stringId, value: stringById(ctx, stringId) });
    }
    return;
  }
  if (type === KV3_TYPE.ARRAY) return walkArray(ctx, readInt32(ctx.buffer.bytes4, 'array length'), path);
  if (type === KV3_TYPE.ARRAY_TYPED || type === KV3_TYPE.ARRAY_TYPE_BYTE_LENGTH) {
    const length = type === KV3_TYPE.ARRAY_TYPE_BYTE_LENGTH ? readUint8(ctx.buffer.bytes1, 'typed array length') : readInt32(ctx.buffer.bytes4, 'typed array length');
    return walkRepeated(ctx, length, readType(ctx), path);
  }
  if (type === KV3_TYPE.ARRAY_TYPE_AUXILIARY_BUFFER) {
    const length = readUint8(ctx.buffer.bytes1, 'aux array length');
    const subType = readType(ctx);
    const previous = ctx.buffer;
    ctx.buffer = ctx.auxiliaryBuffer;
    ctx.auxiliaryBuffer = previous;
    walkRepeated(ctx, length, subType, path);
    ctx.auxiliaryBuffer = ctx.buffer;
    ctx.buffer = previous;
    return;
  }
  if (type === KV3_TYPE.OBJECT) {
    const length = readInt32(ctx.objectLengths, 'object length');
    for (let index = 0; index < length; index += 1) {
      const childType = readType(ctx);
      const childKey = stringById(ctx, readInt32(ctx.buffer.bytes4, 'object key'));
      walkValue(ctx, childType, [...path, childKey]);
    }
    return;
  }
  // Blob bytes live after the trailer; their lengths sit before it. Nothing to read here.
  if (type === KV3_TYPE.BINARY_BLOB) return;
  fail(`Unknown Binary KV3 node type ${type}`);
}

// Untyped arrays carry a type per element.
function walkArray(ctx, length, path) {
  for (let index = 0; index < length; index += 1) walkValue(ctx, readType(ctx), [...path, index]);
}

// visit({ path, type, flag, slotOffset, stringId, value }) is called for every string node.
export function walkBinaryKv3Strings(resourceBytes, visit, { onNode, onStrings, onScalar } = {}) {
  const bytes = toUint8Array(resourceBytes, 'Source 2 resource');
  const dataBlock = parseSource2Blocks(bytes).find((block) => block.type === 'DATA');
  if (!dataBlock) fail('Compiled resource has no DATA block');
  const data = bytes.subarray(dataBlock.offset, dataBlock.offset + dataBlock.size);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const magic = view.getUint32(0, true);
  if ((magic & 0xffffff00) !== 0x4b563300 || (magic & 0xff) !== 5) fail('Unsupported Binary KV3 signature');
  if (view.getUint32(20, true) !== 0) fail('Binary KV3 walk requires uncompressed DATA');

  const counts = {
    countBytes1: view.getInt32(28, true),
    countBytes4: view.getInt32(32, true),
    countBytes8: view.getInt32(36, true),
    countTypes: view.getInt32(40, true),
    // 56 is the blob count and 60 their total size; the 2-byte value count is at 64.
    countBytes2: view.getInt32(64, true),
    countBlobs: view.getInt32(56, true),
    sizeBuffer1: view.getInt32(72, true),
    sizeBuffer2: view.getInt32(80, true),
    countBytes1Buffer2: view.getInt32(88, true),
    countBytes2Buffer2: view.getInt32(92, true),
    countBytes4Buffer2: view.getInt32(96, true),
    countBytes8Buffer2: view.getInt32(100, true),
    countObjectsBuffer2: view.getInt32(108, true)
  };
  const buffer1Start = BINARY_KV3_HEADER_SIZE;
  const buffer2Start = buffer1Start + counts.sizeBuffer1;
  const buffer1 = splitBuffer(data.subarray(buffer1Start, buffer2Start), counts, buffer1Start, false);
  const stringCount = readInt32(buffer1.bytes4, 'string count');
  const strings = [];
  for (let index = 0; index < stringCount; index += 1) strings.push(readCString(buffer1.bytes1));
  onStrings?.(strings);

  const buffer2 = splitBuffer(data.subarray(buffer2Start, buffer2Start + counts.sizeBuffer2), {
    countBytes1: counts.countBytes1Buffer2,
    countBytes2: counts.countBytes2Buffer2,
    countBytes4: counts.countBytes4Buffer2,
    countBytes8: counts.countBytes8Buffer2,
    countObjects: counts.countObjectsBuffer2
  }, buffer2Start, true);
  const typesStart = buffer2Start + buffer2.endOffset;
  // Files with blobs keep one uint32 length per blob between the types and the trailer.
  if (view.getUint32(typesStart + counts.countTypes + counts.countBlobs * 4, true) !== TRAILER) fail('Binary KV3 trailer is invalid');

  const ctx = {
    strings,
    types: segment(data, typesStart, counts.countTypes, typesStart),
    buffer: buffer2,
    auxiliaryBuffer: buffer1,
    objectLengths: buffer2.objectLengths,
    dataBlockOffset: dataBlock.offset,
    visit,
    onNode,
    onScalar
  };
  walkValue(ctx, readType(ctx), []);
  return { strings };
}
