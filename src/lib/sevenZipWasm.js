export function sevenZipOptions() {
  if (typeof window === 'undefined') return undefined;
  const baseUrl = typeof import.meta.env?.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/';
  return {
    locateFile(path) {
      return path.endsWith('.wasm') ? `${baseUrl.replace(/\/?$/, '/')}7zz.wasm` : path;
    }
  };
}

export function safeFileName(fileName, fallback) {
  const clean = String(fileName || fallback).replace(/[\\/:*?"<>|]+/g, '_');
  return clean || fallback;
}

// One 7z-wasm instance per page: the first use fetches and compiles 7zz.wasm, later clicks reuse it. Uses run one at a
// time because they share the instance's in-memory file system; each use removes the files it created.
let instancePromise = null;
let queue = Promise.resolve();

function sevenZipInstance() {
  if (!instancePromise) {
    instancePromise = import('7z-wasm').then(({ default: SevenZip }) => SevenZip(sevenZipOptions()));
    instancePromise.catch(() => { instancePromise = null; });
  }
  return instancePromise;
}

export function withSevenZip(use) {
  const run = queue.then(async () => {
    const sevenZip = await sevenZipInstance();
    try {
      return await use(sevenZip);
    } catch (error) {
      // A failed run may leave the instance's file system or runtime in an unknown state: start fresh next time.
      instancePromise = null;
      throw error;
    }
  });
  queue = run.catch(() => {});
  return run;
}

// Deletes files, then the directories, ignoring ones that are not there.
export function removeFromFs(sevenZip, files, dirs = []) {
  for (const file of files) {
    try { sevenZip.FS.unlink(file); } catch { /* already gone */ }
  }
  for (const dir of dirs) {
    try { sevenZip.FS.rmdir(dir); } catch { /* already gone */ }
  }
}
