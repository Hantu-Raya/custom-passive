// Reads a multi-archive VPK directory (pak01_dir.vpk) without touching the archives: path -> { crc, size, archive }.
// `crc` is printed the way Source2Viewer's `-l` and GameTracking's pak01_dir.txt print it ("00" plus eight hex
// digits), and `size` counts preload bytes too, so a manifest entry compares directly with a GameTracking line.
import { readFileSync } from 'node:fs';

const VPK_SIGNATURE = 0x55aa1234;
const DIR_ARCHIVE = 0x7fff;

export function parseVpkDirectory(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== VPK_SIGNATURE) throw new Error('Not a VPK directory');
  const version = view.getUint32(4, true);
  if (version !== 2 && version !== 1) throw new Error(`VPK version ${version} not handled`);
  let position = version === 2 ? 28 : 12;
  const decoder = new TextDecoder();
  const readString = () => {
    const end = data.indexOf(0, position);
    const value = decoder.decode(data.subarray(position, end));
    position = end + 1;
    return value;
  };
  const entries = new Map();
  for (let extension = readString(); extension; extension = readString()) {
    for (let folder = readString(); folder; folder = readString()) {
      for (let name = readString(); name; name = readString()) {
        const crc = view.getUint32(position, true);
        const preload = view.getUint16(position + 4, true);
        const archive = view.getUint16(position + 6, true);
        const length = view.getUint32(position + 12, true);
        position += 18 + preload;
        const filePath = `${folder === ' ' ? '' : `${folder}/`}${name}.${extension}`;
        entries.set(filePath, { crc: crc.toString(16).padStart(10, '0'), size: preload + length, archive: archive === DIR_ARCHIVE ? null : archive });
      }
    }
  }
  return entries;
}

export function readVpkDirectory(dirPath) {
  return parseVpkDirectory(readFileSync(dirPath));
}

// A GameTracking pak01_dir.txt (`<path> CRC:<crc> size:<n>` per line) as the same map, archive unknown.
export function parsePak01DirText(text) {
  const entries = new Map();
  for (const line of text.split('\n')) {
    const match = line.match(/^(.+) CRC:([0-9a-f]+) size:(\d+)\s*$/);
    if (match) entries.set(match[1], { crc: match[2], size: Number(match[3]), archive: null });
  }
  return entries;
}
