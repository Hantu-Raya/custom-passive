import fc from 'fast-check';
import { kv } from './kv3.js';

const ALPHABET = [...'abcXYZ019_- é漢😀'];
export const textArb = fc.array(fc.constantFrom(...ALPHABET), { maxLength: 6 }).map((chars) => chars.join(''));
export const keyArb = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom('m_a', 'm_b', 'm_name', 'x', 'y', 'm_vec', 'id') },
  { weight: 2, arbitrary: textArb }
);
const flagArb = fc.option(fc.integer({ min: 1, max: 255 }), { nil: undefined, freq: 6 });

const SUB_VALUES = (text) => ({
  int32: fc.integer(),
  uint32: fc.integer({ min: 0, max: 2 ** 32 - 1 }),
  float: fc.float({ noNaN: true }),
  int16: fc.integer({ min: -32768, max: 32767 }),
  uint16: fc.integer({ min: 0, max: 65535 }),
  byte: fc.integer({ min: 0, max: 255 }),
  string: text,
  double: fc.double({ noNaN: true }),
  int64: fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n }),
  uint64: fc.bigInt({ min: 0n, max: 2n ** 64n - 1n }),
  bool: fc.boolean()
});

const scalarArb = (text) => fc.oneof(
  flagArb.map((flag) => kv.null(flag)),
  fc.tuple(fc.boolean(), fc.boolean(), flagArb).map(([v, long, flag]) => kv.bool(v, long, flag)),
  fc.tuple(fc.constantFrom(0n, 1n, -7n, 2n ** 40n), fc.boolean(), flagArb).map(([v, long, flag]) => kv.int64(v, long, flag)),
  fc.tuple(fc.constantFrom(0, 1, 0.5, -3.25, 1e300), fc.boolean(), flagArb).map(([v, long, flag]) => kv.double(v, long, flag)),
  fc.integer().map(kv.int32),
  fc.integer({ min: 0, max: 2 ** 32 - 1 }).map(kv.uint32),
  fc.float({ noNaN: true }).map(kv.float),
  fc.integer({ min: -32768, max: 32767 }).map(kv.int16),
  fc.integer({ min: 0, max: 65535 }).map(kv.uint16),
  fc.integer({ min: 0, max: 255 }).map(kv.byte),
  fc.bigInt({ min: 0n, max: 2n ** 64n - 1n }).map(kv.uint64),
  fc.tuple(text, flagArb).map(([value, flag]) => kv.string(value, flag))
);

const arrayOf = (text, maxLength) => fc.constantFrom('int32', 'uint32', 'float', 'int16', 'uint16', 'byte', 'string', 'double', 'int64', 'uint64', 'bool').chain((kind) => fc.array(SUB_VALUES(text)[kind], { maxLength }).map((items) => ({ kind, items })));

// A random tree. `blobs: true` also places binary blob nodes anywhere a value may appear.
export function treeArb({ blobs = false, aux = true, maxDepth = 3, empty = true } = {}) {
  const text = empty ? textArb : textArb.filter((value) => value !== '');
  const key = empty ? keyArb : keyArb.filter((value) => value !== '');
  const { node } = fc.letrec((tie) => ({
    node: fc.oneof(
      { depthSize: 'small', maxDepth },
      { weight: 5, arbitrary: scalarArb(text) },
      { weight: 3, arbitrary: fc.tuple(fc.array(fc.tuple(key, tie('node')), { maxLength: 4 }), flagArb).map(([entries, flag]) => kv.obj(entries, flag)) },
      { weight: 2, arbitrary: fc.array(tie('node'), { maxLength: 4 }).map(kv.arr) },
      { weight: 2, arbitrary: fc.tuple(arrayOf(text, 6), fc.boolean()).map(([{ kind, items }, byteLength]) => kv.typed(kind, items, byteLength)) },
      ...(aux ? [{ weight: 2, arbitrary: arrayOf(text, 6).map(({ kind, items }) => kv.aux(kind, items)) }] : []),
      ...(blobs ? [{ weight: 2, arbitrary: fc.uint8Array({ maxLength: 40 }).map(kv.blob) }] : [])
    )
  }));
  return fc.array(fc.tuple(key, node), { maxLength: 5 }).map((entries) => kv.obj(entries));
}

export function countBlobs(tree) {
  if (tree.k === 'blob') return 1;
  if (tree.k === 'obj') return tree.entries.reduce((sum, [, child]) => sum + countBlobs(child), 0);
  if (tree.k === 'arr') return tree.items.reduce((sum, child) => sum + countBlobs(child), 0);
  return 0;
}

// The same tree with every blob node removed (objects drop the member, arrays the element).
export function withoutBlobs(tree) {
  if (tree.k === 'obj') return { ...tree, entries: tree.entries.filter(([, child]) => child.k !== 'blob').map(([key, child]) => [key, withoutBlobs(child)]) };
  if (tree.k === 'arr') return { ...tree, items: tree.items.filter((child) => child.k !== 'blob').map(withoutBlobs) };
  return tree;
}
