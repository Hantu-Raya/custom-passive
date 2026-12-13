import { toUint8Array } from './bytes.js';

// Hands the last Shop build to /removal without a re-upload. The exact VPK the
// Shop downloaded is kept in this browser's IndexedDB; nothing leaves the device.
export const HANDOFF_DB = 'custom-passive';
export const HANDOFF_STORE = 'handoff';
export const HANDOFF_KEY = 'last-build';
const HANDOFF_VERSION = 1;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is unavailable'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDOFF_DB, HANDOFF_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(HANDOFF_STORE)) request.result.createObjectStore(HANDOFF_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open IndexedDB'));
  });
}

function run(mode, action) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(HANDOFF_STORE, mode);
    const request = action(tx.objectStore(HANDOFF_STORE));
    tx.oncomplete = () => { db.close(); resolve(request?.result); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('IndexedDB transaction failed')); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('IndexedDB transaction aborted')); };
  }));
}

// record: { archiveFileName, memberFileName, vpkBytes, presetLabel, selectedCount }
// Resolves true when saved; false when this browser cannot keep it (the download is unaffected).
export async function saveLastBuild(record) {
  try {
    const vpkBytes = toUint8Array(record.vpkBytes, 'Build').slice();
    if (vpkBytes.byteLength === 0) return false;
    const value = {
      archiveFileName: String(record.archiveFileName),
      memberFileName: String(record.memberFileName),
      vpkBytes,
      presetLabel: String(record.presetLabel || ''),
      selectedCount: Number(record.selectedCount) || 0,
      builtAt: Date.now()
    };
    await run('readwrite', (store) => store.put(value, HANDOFF_KEY));
    return true;
  } catch {
    return false;
  }
}

// Resolves the saved record or null.
export async function loadLastBuild() {
  try {
    const value = await run('readonly', (store) => store.get(HANDOFF_KEY));
    if (!value || !(value.vpkBytes instanceof Uint8Array) || value.vpkBytes.byteLength === 0 || !value.archiveFileName || !value.memberFileName) return null;
    return value;
  } catch {
    return null;
  }
}

const MAX_AGE_DAYS = 36500;

export function describeAge(builtAt, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - builtAt) / 60000));
  // An unknown time (NaN) or an absurd one (a corrupt record) has no honest "N days ago".
  if (Number.isNaN(minutes) || minutes / (60 * 24) > MAX_AGE_DAYS) return 'a while ago';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

// The player's Deadlock folder (a FileSystemDirectoryHandle from showDirectoryPicker, Chromium only), kept so a
// later visit can read their game files again after one permission prompt. Never throws.
const GAME_FOLDER_KEY = 'game-folder';

export async function saveGameFolder(handle) {
  try {
    await run('readwrite', (store) => store.put(handle, GAME_FOLDER_KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadGameFolder() {
  try {
    const value = await run('readonly', (store) => store.get(GAME_FOLDER_KEY));
    return value && value.kind === 'directory' && typeof value.getFileHandle === 'function' ? value : null;
  } catch {
    return null;
  }
}

export async function forgetGameFolder() {
  try {
    await run('readwrite', (store) => store.delete(GAME_FOLDER_KEY));
  } catch {
    // Nothing kept.
  }
}
