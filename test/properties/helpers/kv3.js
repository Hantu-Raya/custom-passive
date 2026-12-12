// Synthetic Binary KV3 v5 writer for property tests, written from the format description (Valve's
// binary KV3 v5 as handled by ValveResourceFormat), NOT by calling any src/lib reader.
//
//   DATA = header(120) | buffer1 | buffer2 | blob data
//   buffer1 = bytes1(strings, aux bytes) | bytes2 | bytes4(string count, aux ints) | bytes8      (segments aligned 1/2/4/8)
//   buffer2 = object lengths(4 each) | bytes1 | bytes2 | bytes4 | bytes8 | types | blob lengths(4 each) | trailer
//   header: 28 bytes1, 32 bytes4, 36 bytes8, 40 types, 56 blobs, 60 blob total, 64 bytes2, 72/76 buffer1 sizes,
//           80/84 buffer2 sizes, 88/92/96/100 buffer2 counts, 108 buffer2 objects
//
// Tree nodes:  { k: 'null'|'bool'|'int64'|'uint64'|'double'|'int32'|'uint32'|'float'|'int16'|'uint16'|'byte'|'string', v, long?, flag? }
//              { k: 'obj', entries: [[key, node], ...] }   { k: 'arr', items: [node] }
//              { k: 'typed', sub, items: [raw values], byteLength? }  (one shared type byte)
//              { k: 'aux', sub, items: [raw values] }                  (values live in buffer 1)
//              { k: 'blob', bytes }
import { zstdCompressSync } from 'node:zlib';
import { lz4Encode } from './lz4.js';

export const TYPE = Object.freeze({
  NULL: 1, BOOLEAN: 2, INT64: 3, UINT64: 4, DOUBLE: 5, STRING: 6, BLOB: 7, ARRAY: 8, OBJECT: 9, TYPED: 10,
  INT32: 11, UINT32: 12, TRUE: 13, FALSE: 14, INT64_ZERO: 15, INT64_ONE: 16, DOUBLE_ZERO: 17, DOUBLE_ONE: 18,
  FLOAT: 19, INT16: 20, UINT16: 21, BYTE: 23, TYPED_BYTE_LENGTH: 24, AUX: 25
});
export const TRAILER = 0xffeedd00;
const HEADER = 120;
const MAGIC = 0x4b563305;

const PAYLOAD = { bool: ['b1', 1], byte: ['b1', 1], int16: ['b2', 2], uint16: ['b2', 2], int32: ['b4', 4], uint32: ['b4', 4], float: ['b4', 4], string: ['b4', 4], int64: ['b8', 8], uint64: ['b8', 8], double: ['b8', 8] };
const TYPE_OF = { bool: TYPE.BOOLEAN, byte: TYPE.BYTE, int16: TYPE.INT16, uint16: TYPE.UINT16, int32: TYPE.INT32, uint32: TYPE.UINT32, float: TYPE.FLOAT, string: TYPE.STRING, int64: TYPE.INT64, uint64: TYPE.UINT64, double: TYPE.DOUBLE };

export const kv = {
  null: (flag) => ({ k: 'null', flag }),
  bool: (v, long = false, flag) => ({ k: 'bool', v, long, flag }),
  int64: (v, long = false, flag) => ({ k: 'int64', v, long, flag }),
  uint64: (v) => ({ k: 'uint64', v }),
  double: (v, long = false, flag) => ({ k: 'double', v, long, flag }),
  int32: (v) => ({ k: 'int32', v }),
  uint32: (v) => ({ k: 'uint32', v }),
  float: (v) => ({ k: 'float', v }),
  int16: (v) => ({ k: 'int16', v }),
  uint16: (v) => ({ k: 'uint16', v }),
  byte: (v) => ({ k: 'byte', v }),
  string: (v, flag) => ({ k: 'string', v, flag }),
  obj: (entries, flag) => ({ k: 'obj', entries, flag }),
  arr: (items) => ({ k: 'arr', items }),
  typed: (sub, items, byteLength = false) => ({ k: 'typed', sub, items, byteLength }),
  aux: (sub, items) => ({ k: 'aux', sub, items }),
  blob: (bytes) => ({ k: 'blob', bytes })
};

function scalarType(kind, v, long) {
  if (kind === 'null') return TYPE.NULL;
  if (kind === 'bool') return long ? TYPE.BOOLEAN : (v ? TYPE.TRUE : TYPE.FALSE);
  if (kind === 'int64') return !long && v === 0n ? TYPE.INT64_ZERO : (!long && v === 1n ? TYPE.INT64_ONE : TYPE.INT64);
  if (kind === 'double') return !long && v === 0 ? TYPE.DOUBLE_ZERO : (!long && v === 1 ? TYPE.DOUBLE_ONE : TYPE.DOUBLE);
  return TYPE_OF[kind];
}

class Segments {
  constructor() {
    this.b1 = []; this.b2 = []; this.b4 = []; this.b8 = []; this.objects = [];
  }

  write(segment, width, value, kind) {
    const at = this[segment].length;
    const view = new DataView(new ArrayBuffer(width));
    if (kind === 'double') view.setFloat64(0, value, true);
    else if (kind === 'float') view.setFloat32(0, value, true);
    else if (kind === 'int64') view.setBigInt64(0, value, true);
    else if (kind === 'uint64') view.setBigUint64(0, value, true);
    else if (width === 1) view.setUint8(0, Number(value) & 0xff);
    else if (width === 2) view.setUint16(0, Number(value) & 0xffff, true);
    else view.setInt32(0, Number(value) | 0, true);
    this[segment].push(...new Uint8Array(view.buffer));
    return at;
  }
}

function assemble(seg, withObjects) {
  const out = [];
  const starts = {};
  const pad = (to) => { while (out.length % to !== 0) out.push(0); };
  if (withObjects) {
    starts.objects = 0;
    for (const length of seg.objects) out.push(length & 0xff, (length >>> 8) & 0xff, (length >>> 16) & 0xff, (length >>> 24) & 0xff);
  }
  starts.b1 = out.length; out.push(...seg.b1);
  if (seg.b2.length) pad(2);
  starts.b2 = out.length; out.push(...seg.b2);
  if (seg.b4.length) pad(4);
  starts.b4 = out.length; out.push(...seg.b4);
  if (seg.b8.length) pad(8);
  starts.b8 = out.length; out.push(...seg.b8);
  return { bytes: out, starts };
}

function collectStrings(node, table) {
  const add = (text) => { if (text !== '' && !table.has(text)) table.set(text, table.size); };
  if (node.k === 'string') add(node.v);
  else if (node.k === 'obj') for (const [key, child] of node.entries) { add(key); collectStrings(child, table); }
  else if (node.k === 'arr') for (const child of node.items) collectStrings(child, table);
  else if ((node.k === 'typed' || node.k === 'aux') && node.sub === 'string') for (const text of node.items) add(text);
}

function u32(value) {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

// Returns { data, header fields..., nodes } where nodes is the oracle: every node in walk order with its path,
// type, the offset of its type byte inside DATA and, for strings, the offset and value of its id slot.
export function buildKv3Data(root, { compression = 'none', lz4Plan = [] } = {}) {
  const strings = new Map();
  collectStrings(root, strings);
  const buffer1 = new Segments();
  const buffer2 = new Segments();
  for (const text of strings.keys()) buffer1.b1.push(...new TextEncoder().encode(text), 0);
  buffer1.write('b4', 4, strings.size, 'int32');
  const types = [];
  const blobs = [];
  const nodes = [];
  const state = { cur: buffer2, other: buffer1, curName: 'buffer2', otherName: 'buffer1' };
  const idOf = (text) => (text === '' ? -1 : strings.get(text));

  const writeType = (type, flag) => {
    const at = types.length;
    if (flag) types.push(type | 0x80, flag);
    else types.push(type);
    return at;
  };
  const record = (path, type, typeAt, slot) => nodes.push({ path, type, typeAt, slot });
  const payload = (kind, value, path, type, typeAt) => {
    const [segment, width] = PAYLOAD[kind];
    const id = kind === 'string' ? idOf(value) : value;
    const at = state.cur.write(segment, width, kind === 'bool' ? (value ? 1 : 0) : id, kind === 'string' ? 'int32' : kind);
    record(path, type, typeAt, kind === 'string' ? { buffer: state.curName, at, id, value } : null);
  };

  function emit(node, path, typeInfo) {
    // typeInfo is set for elements of typed/aux arrays: the shared type byte was already written.
    const { k } = node;
    if (k === 'blob') {
      const typeAt = typeInfo ? typeInfo.at : writeType(TYPE.BLOB, node.flag);
      blobs.push(node.bytes);
      record(path, TYPE.BLOB, typeAt, null);
    } else if (k === 'obj') {
      const typeAt = writeType(TYPE.OBJECT, node.flag);
      record(path, TYPE.OBJECT, typeAt, null);
      buffer2.objects.push(node.entries.length);
      for (const [key, child] of node.entries) emitEntry(child, key, path);
    } else if (k === 'arr') {
      const typeAt = writeType(TYPE.ARRAY, node.flag);
      record(path, TYPE.ARRAY, typeAt, null);
      state.cur.write('b4', 4, node.items.length, 'int32');
      node.items.forEach((child, index) => emit(child, [...path, index]));
    } else if (k === 'typed' || k === 'aux') {
      const aux = k === 'aux';
      const type = aux ? TYPE.AUX : (node.byteLength ? TYPE.TYPED_BYTE_LENGTH : TYPE.TYPED);
      const typeAt = writeType(type, node.flag);
      record(path, type, typeAt, null);
      if (aux || node.byteLength) state.cur.write('b1', 1, node.items.length, 'byte');
      else state.cur.write('b4', 4, node.items.length, 'int32');
      const subType = TYPE_OF[node.sub];
      const subAt = writeType(subType);
      const saved = { ...state };
      if (aux) Object.assign(state, { cur: saved.other, other: saved.cur, curName: saved.otherName, otherName: saved.curName });
      node.items.forEach((value, index) => payload(node.sub, value, [...path, index], subType, subAt));
      if (aux) Object.assign(state, saved);
    } else {
      const type = scalarType(k, node.v, node.long);
      const typeAt = writeType(type, node.flag);
      if (k === 'null' || type === TYPE.TRUE || type === TYPE.FALSE || type === TYPE.INT64_ZERO || type === TYPE.INT64_ONE || type === TYPE.DOUBLE_ZERO || type === TYPE.DOUBLE_ONE) {
        record(path, type, typeAt, null);
      } else {
        payload(k, node.v, path, type, typeAt);
      }
    }
  }

  // An object member writes the child's type (inside emit), the key id, then the child's value.
  function emitEntry(child, key, path) {
    state.cur.write('b4', 4, idOf(key), 'int32');
    emit(child, [...path, key]);
  }

  emit(root, []);

  const blobLengths = blobs.map((blob) => blob.byteLength);
  const b1 = assemble(buffer1, false);
  const b2 = assemble(buffer2, true);
  const typesStart = b2.bytes.length;
  const buffer2Bytes = [...b2.bytes, ...types];
  for (const length of blobLengths) buffer2Bytes.push(...u32(length));
  buffer2Bytes.push(...u32(TRAILER));
  const blobData = blobs.flatMap((blob) => [...blob]);

  const header = new Uint8Array(HEADER);
  const view = new DataView(header.buffer);
  view.setUint32(0, MAGIC, true);
  header.set([0x7c, 0x16, 0x12, 0x74, 0xe9, 0x06, 0x98, 0x46, 0xaf, 0xf2, 0xe6, 0x3e, 0xb5, 0x90, 0x37, 0xe7], 4);
  view.setInt32(28, buffer1.b1.length, true);
  view.setInt32(32, buffer1.b4.length / 4, true);
  view.setInt32(36, buffer1.b8.length / 8, true);
  view.setInt32(40, types.length, true);
  view.setInt32(56, blobs.length, true);
  view.setInt32(60, blobData.length, true);
  view.setInt32(64, buffer1.b2.length / 2, true);
  view.setInt32(72, b1.bytes.length, true);
  view.setInt32(80, buffer2Bytes.length, true);
  view.setInt32(88, buffer2.b1.length, true);
  view.setInt32(92, buffer2.b2.length / 2, true);
  view.setInt32(96, buffer2.b4.length / 4, true);
  view.setInt32(100, buffer2.b8.length / 8, true);
  view.setInt32(108, buffer2.objects.length, true);
  view.setInt32(48, b1.bytes.length + buffer2Bytes.length, true);

  const raw1 = Uint8Array.from(b1.bytes);
  const raw2 = Uint8Array.from(buffer2Bytes);
  let stored1 = raw1;
  let stored2 = raw2;
  if (compression === 'lz4') {
    stored1 = lz4Encode(raw1, lz4Plan);
    stored2 = lz4Encode(raw2, lz4Plan.slice().reverse());
    view.setUint32(20, 1, true);
  } else if (compression === 'zstd') {
    stored1 = zstdCompressSync(raw1);
    stored2 = zstdCompressSync(raw2);
    view.setUint32(20, 2, true);
  }
  view.setInt32(52, compression === 'none' ? raw1.length + raw2.length : stored1.length + stored2.length, true);
  view.setInt32(76, stored1.length, true);
  view.setInt32(84, stored2.length, true);

  const data = new Uint8Array(HEADER + stored1.length + stored2.length + blobData.length);
  data.set(header, 0);
  data.set(stored1, HEADER);
  data.set(stored2, HEADER + stored1.length);
  data.set(Uint8Array.from(blobData), HEADER + stored1.length + stored2.length);

  // Resolve the oracle to offsets inside DATA (uncompressed layout; for 'none' these are real offsets).
  const buffer1Start = HEADER;
  const buffer2Start = HEADER + b1.bytes.length;
  const resolved = nodes.map((node) => ({
    path: node.path,
    type: node.type,
    typeOffset: buffer2Start + typesStart + node.typeAt,
    slot: node.slot && {
      id: node.slot.id,
      value: node.slot.value,
      offset: node.slot.buffer === 'buffer2'
        ? buffer2Start + b2.starts.b4 + node.slot.at
        : buffer1Start + b1.starts.b4 + node.slot.at
    }
  }));
  return { data, nodes: resolved, strings: [...strings.keys()], blobs, raw1, raw2, stored1, stored2, blobData: Uint8Array.from(blobData), buffer2Start, typesStart, header };
}

// Wraps blocks into a Source 2 resource: 16-byte header, 12-byte block entries, 16-byte aligned blocks.
export function buildResource(blocks) {
  let cursor = 16 + blocks.length * 12;
  const placed = blocks.map((block) => {
    cursor = (cursor + 15) & ~15;
    const offset = cursor;
    cursor += block.bytes.length;
    return { ...block, offset };
  });
  const out = new Uint8Array(cursor);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length, true);
  view.setUint32(4, 12, true);
  view.setUint32(8, 8, true);
  view.setUint32(12, blocks.length, true);
  placed.forEach((block, index) => {
    const entry = 16 + index * 12;
    out.set(new TextEncoder().encode(block.type), entry);
    view.setUint32(entry + 4, block.offset - entry - 4, true);
    view.setUint32(entry + 8, block.bytes.length, true);
    out.set(block.bytes, block.offset);
  });
  return out;
}

// buildKv3V5(root, { compression, extraBlocks }) -> { bytes, dataOffset, nodes, ... }; DATA is the last block.
export function buildKv3V5(root, options = {}) {
  const built = buildKv3Data(root, options);
  const bytes = buildResource([...(options.extraBlocks ?? []), { type: 'DATA', bytes: built.data }]);
  const dataOffset = bytes.length - built.data.length;
  const nodes = built.nodes.map((node) => ({
    ...node,
    typeOffset: node.typeOffset + dataOffset,
    slot: node.slot && { ...node.slot, offset: node.slot.offset + dataOffset }
  }));
  return { ...built, bytes, dataOffset, nodes };
}
