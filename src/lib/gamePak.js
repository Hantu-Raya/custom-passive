// Reads one file out of the player's own Deadlock install, in the browser: the directory (pak01_dir.vpk, about
// 8.5 MB, read whole) names the archive and the byte range; only that slice of the archive (pak01_NNN.vpk, about
// 84 MB) is read, and its CRC-32 is checked against the directory.
import { crc32 } from './crc32.js';

const VPK_SIGNATURE = 0x55aa1234;
const DIR_ARCHIVE = 0x7fff;

// path -> { crc (number), archive (number | null when the data sits in the directory), offset, length, preload }
export function parseVpkDirectoryEntries(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== VPK_SIGNATURE) throw new Error('This is not a VPK directory. Pick pak01_dir.vpk from Deadlock\\game\\citadel.');
  const version = view.getUint32(4, true);
  if (version !== 2 && version !== 1) throw new Error(`VPK version ${version} is not supported`);
  const headerSize = version === 2 ? 28 : 12;
  const treeSize = view.getUint32(8, true);
  let position = headerSize;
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
        const preloadLength = view.getUint16(position + 4, true);
        const archive = view.getUint16(position + 6, true);
        const offset = view.getUint32(position + 8, true);
        const length = view.getUint32(position + 12, true);
        const preload = data.subarray(position + 18, position + 18 + preloadLength);
        position += 18 + preloadLength;
        const filePath = `${folder === ' ' ? '' : `${folder}/`}${name}.${extension}`;
        entries.set(filePath, {
          crc,
          archive: archive === DIR_ARCHIVE ? null : archive,
          // Data kept in the directory itself starts after the tree.
          offset: archive === DIR_ARCHIVE ? headerSize + treeSize + offset : offset,
          length,
          preload
        });
      }
    }
  }
  return entries;
}

export const archiveFileName = (archive) => `pak01_${String(archive).padStart(3, '0')}.vpk`;

// The bytes of `entry` (from parseVpkDirectoryEntries). `archiveFile`: the File (or Blob) the entry names; for data
// in the directory, the directory's own File. Reads only the entry's slice; throws on a CRC mismatch.
export async function readPakEntry(entry, archiveFile) {
  const slice = new Uint8Array(await archiveFile.slice(entry.offset, entry.offset + entry.length).arrayBuffer());
  if (slice.byteLength !== entry.length) throw new Error(`${archiveFile.name || 'The archive'} is shorter than its directory says; pick the files from the same install.`);
  const bytes = new Uint8Array(entry.preload.byteLength + slice.byteLength);
  bytes.set(entry.preload, 0);
  bytes.set(slice, entry.preload.byteLength);
  if (crc32(bytes) !== entry.crc) throw new Error(`${archiveFile.name || 'The archive'} does not match pak01_dir.vpk (CRC check failed); pick both files from the same, up-to-date install.`);
  return bytes;
}
