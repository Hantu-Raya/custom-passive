import { toUint8Array } from './bytes.js';
import { removeFromFs, safeFileName, withSevenZip } from './sevenZipWasm.js';

function archiveFsName(archiveName) {
  const clean = safeFileName(archiveName, 'archive.7z');
  if (clean.toLowerCase().endsWith('.zip') || clean.toLowerCase().endsWith('.7z')) return clean;
  return `${clean}.7z`;
}


// Flat-extracts every *.vpk member and returns [{ name, bytes }] sorted by name.
export async function extractArchiveVpks(archiveBytes, archiveName) {
  const safeArchiveName = archiveFsName(archiveName);
  return withSevenZip((sevenZip) => {
    const input = `/in/${safeArchiveName}`;
    const cleanUp = () => {
      let outputs = [];
      try { outputs = sevenZip.FS.readdir('/out').filter((name) => name !== '.' && name !== '..').map((name) => `/out/${name}`); } catch { /* no /out */ }
      removeFromFs(sevenZip, [input, ...outputs], ['/in', '/out']);
    };
    cleanUp();
    try {
      sevenZip.FS.mkdir('/in');
      sevenZip.FS.mkdir('/out');
      sevenZip.FS.writeFile(input, toUint8Array(archiveBytes, 'Archive input'));
      const result = sevenZip.callMain(['e', '-y', '-bso0', '-bsp0', '-bse0', '-o/out', input, '*.vpk', '-r']);
      if (typeof result === 'number' && result !== 0) throw new Error(`Could not read ${safeArchiveName}`);
      return sevenZip.FS.readdir('/out')
        .filter((name) => name.toLowerCase().endsWith('.vpk'))
        .sort()
        .map((name) => ({ name, bytes: sevenZip.FS.readFile(`/out/${name}`) }));
    } finally {
      cleanUp();
    }
  });
}

export async function extractArchiveMember(archiveBytes, archiveName, memberName) {
  const safeArchiveName = archiveFsName(archiveName);
  return withSevenZip((sevenZip) => {
    removeFromFs(sevenZip, [safeArchiveName, memberName]);
    try {
      sevenZip.FS.writeFile(safeArchiveName, toUint8Array(archiveBytes, 'Archive input'));
      const result = sevenZip.callMain(['x', '-y', '-bso0', '-bsp0', '-bse0', safeArchiveName, memberName]);
      if (typeof result === 'number' && result !== 0) {
        throw new Error(`Could not extract ${memberName}`);
      }
      try {
        return sevenZip.FS.readFile(memberName);
      } catch {
        throw new Error(`Archive member not found: ${memberName}`);
      }
    } finally {
      removeFromFs(sevenZip, [safeArchiveName, memberName]);
    }
  });
}
