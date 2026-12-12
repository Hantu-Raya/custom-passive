import fc from 'fast-check';

const seg = fc.array(fc.constantFrom(...'abcxyzABCXYZ019_-'), { minLength: 1, maxLength: 5 }).map((c) => c.join(''));
const ext = fc.array(fc.constantFrom(...'abcvpdfCVPDF019'), { minLength: 1, maxLength: 4 }).map((c) => c.join(''));
export const pathArb = fc.tuple(fc.array(seg, { maxLength: 3 }), seg, ext).map(([dirs, name, extension]) => [...dirs, `${name}.${extension}`].join('/'));
export const normalizedKey = (path) => path.replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();

// Unique (case-insensitively) paths with random contents.
export const filesArb = (maxFiles = 8) => fc.uniqueArray(
  fc.record({ path: pathArb, bytes: fc.uint8Array({ maxLength: 24 }) }),
  { maxLength: maxFiles, selector: (file) => normalizedKey(file.path) }
);

// Independent parser of the VPK v2 tree, written from the format (not from vpkReader.js).
export function parseVpkTree(vpk) {
  const view = new DataView(vpk.buffer, vpk.byteOffset, vpk.byteLength);
  const header = { magic: view.getUint32(0, true), version: view.getUint32(4, true), treeSize: view.getUint32(8, true), fileDataSize: view.getUint32(12, true) };
  let at = 28;
  const end = 28 + header.treeSize;
  const text = () => {
    const start = at;
    while (vpk[at] !== 0) at += 1;
    const value = new TextDecoder().decode(vpk.subarray(start, at));
    at += 1;
    return value;
  };
  const entries = [];
  for (;;) {
    const extension = text();
    if (extension === '') break;
    for (;;) {
      const dir = text();
      if (dir === '') break;
      for (;;) {
        const name = text();
        if (name === '') break;
        entries.push({
          ext: extension, dir, name,
          crc: view.getUint32(at, true), preload: view.getUint16(at + 4, true), archive: view.getUint16(at + 6, true),
          offset: view.getUint32(at + 8, true), length: view.getUint32(at + 12, true), terminator: view.getUint16(at + 16, true)
        });
        at += 18;
      }
    }
  }
  return { header, entries, treeEndsAt: at, expectedTreeEnd: end };
}
