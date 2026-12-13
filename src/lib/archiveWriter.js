import { toUint8Array } from './bytes.js';
import { removeFromFs, safeFileName, withSevenZip } from './sevenZipWasm.js';


// `extraMembers`: [{ name, bytes }] stored beside the VPK (the README).
export async function writeSevenZipArchive({ archiveFileName, memberFileName, memberBytes, extraMembers = [] }) {
  const archiveName = safeFileName(archiveFileName, 'archive.7z');
  const memberName = safeFileName(memberFileName, 'pak_dir.vpk');
  const extras = extraMembers.map((member) => ({ name: safeFileName(member.name, 'README.txt'), bytes: member.bytes }));
  const names = [memberName, ...extras.map((member) => member.name)];
  return withSevenZip((sevenZip) => {
    // An archive left by an earlier run would be updated, not replaced.
    removeFromFs(sevenZip, [archiveName, ...names]);
    try {
      sevenZip.FS.writeFile(memberName, toUint8Array(memberBytes, memberName));
      for (const member of extras) sevenZip.FS.writeFile(member.name, toUint8Array(member.bytes, member.name));
      const result = sevenZip.callMain(['a', '-t7z', '-mx=9', '-bso0', '-bsp0', '-bse0', archiveName, ...names]);
      if (typeof result === 'number' && result !== 0) throw new Error(`Could not create ${archiveName}`);
      return sevenZip.FS.readFile(archiveName);
    } finally {
      removeFromFs(sevenZip, [archiveName, ...names]);
    }
  });
}
