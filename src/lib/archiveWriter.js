import { toUint8Array } from './bytes.js';
import { removeFromFs, safeFileName, withSevenZip } from './sevenZipWasm.js';


export async function writeSevenZipArchive({ archiveFileName, memberFileName, memberBytes }) {
  const archiveName = safeFileName(archiveFileName, 'archive.7z');
  const memberName = safeFileName(memberFileName, 'pak_dir.vpk');
  return withSevenZip((sevenZip) => {
    // An archive left by an earlier run would be updated, not replaced.
    removeFromFs(sevenZip, [archiveName, memberName]);
    try {
      sevenZip.FS.writeFile(memberName, toUint8Array(memberBytes, memberName));
      const result = sevenZip.callMain(['a', '-t7z', '-mx=9', '-bso0', '-bsp0', '-bse0', archiveName, memberName]);
      if (typeof result === 'number' && result !== 0) throw new Error(`Could not create ${archiveName}`);
      return sevenZip.FS.readFile(archiveName);
    } finally {
      removeFromFs(sevenZip, [archiveName, memberName]);
    }
  });
}
