// Binary inputs in every shape a caller may legitimately hold: ArrayBuffer, Uint8Array, a Uint8Array view at an
// offset inside a larger buffer, and non-byte typed arrays / DataViews over the same bytes.
import fc from 'fast-check';

export const VIEW_KINDS = ['arraybuffer', 'uint8', 'uint8-offset', 'int8', 'uint16', 'int16', 'uint32', 'float32', 'float64', 'dataview'];
const WIDTH = { uint16: 2, int16: 2, uint32: 4, float32: 4, float64: 8 };

// Returns { input, expected }: `input` is a view of `kind` whose bytes are exactly `expected`.
export function makeView(bytes, kind, prefix = 0) {
  const width = WIDTH[kind] ?? 1;
  const length = bytes.length - (bytes.length % width);
  const expected = bytes.slice(0, length);
  const backing = new Uint8Array(prefix + length + 8);
  backing.fill(0xa5);
  backing.set(expected, prefix);
  const buffer = backing.buffer;
  const count = length / width;
  switch (kind) {
    case 'arraybuffer': return { input: expected.buffer.slice(expected.byteOffset, expected.byteOffset + length), expected };
    case 'uint8': return { input: expected.slice(), expected };
    case 'uint8-offset': return { input: new Uint8Array(buffer, prefix, length), expected };
    case 'int8': return { input: new Int8Array(buffer, prefix, length), expected };
    case 'uint16': return { input: new Uint16Array(buffer, prefix, count), expected };
    case 'int16': return { input: new Int16Array(buffer, prefix, count), expected };
    case 'uint32': return { input: new Uint32Array(buffer, prefix, count), expected };
    case 'float32': return { input: new Float32Array(buffer, prefix, count), expected };
    case 'float64': return { input: new Float64Array(buffer, prefix, count), expected };
    case 'dataview': return { input: new DataView(buffer, prefix, length), expected };
    default: throw new Error(kind);
  }
}

export const viewKindArb = fc.constantFrom(...VIEW_KINDS);
export const prefixArb = fc.constantFrom(0, 8, 16, 24);
