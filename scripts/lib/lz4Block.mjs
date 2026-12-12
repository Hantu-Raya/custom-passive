// Decodes one raw LZ4 block (no frame header). Stock Binary KV3 v5 buffers are
// written as 16 KiB chained frames, which decode as a single block because
// back-references may reach any earlier output.
import { toUint8Array } from '../../src/lib/bytes.js';

export function decompressLz4Block(input, uncompressedSize) {
  const src = toUint8Array(input, 'LZ4 block');
  const out = new Uint8Array(uncompressedSize);
  let sp = 0;
  let op = 0;
  const readLength = (base) => {
    let length = base;
    if (base === 15) {
      let byte;
      do {
        if (sp >= src.byteLength) throw new Error('LZ4 length runs past input');
        byte = src[sp++];
        length += byte;
      } while (byte === 255);
    }
    return length;
  };
  while (sp < src.byteLength) {
    const token = src[sp++];
    const literalLength = readLength(token >> 4);
    if (sp + literalLength > src.byteLength || op + literalLength > out.byteLength) throw new Error('LZ4 literals run past buffer');
    out.set(src.subarray(sp, sp + literalLength), op);
    sp += literalLength;
    op += literalLength;
    if (sp >= src.byteLength) break;
    if (sp + 2 > src.byteLength) throw new Error('LZ4 match offset runs past input');
    const offset = src[sp] | (src[sp + 1] << 8);
    sp += 2;
    const matchLength = readLength(token & 15) + 4;
    if (offset === 0 || offset > op) throw new Error(`LZ4 match offset ${offset} is invalid at output ${op}`);
    if (op + matchLength > out.byteLength) throw new Error('LZ4 match runs past output');
    for (let index = 0; index < matchLength; index += 1) {
      out[op] = out[op - offset];
      op += 1;
    }
  }
  if (op !== uncompressedSize) throw new Error(`LZ4 produced ${op} bytes, expected ${uncompressedSize}`);
  return out;
}
