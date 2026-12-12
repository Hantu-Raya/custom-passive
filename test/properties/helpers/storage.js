// In-memory Web Storage stand-in installed on globalThis (and window), with switchable failures
// (blocked or full storage throws on access in real browsers).
export function installStorage({ items = {}, failGet = false, failSet = false, failRemove = false, name = 'localStorage' } = {}) {
  const map = new Map(Object.entries(items));
  const storage = {
    getItem(key) { if (storage.failGet) throw new Error('blocked'); return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { if (storage.failSet) throw new Error('quota'); map.set(key, String(value)); },
    removeItem(key) { if (storage.failRemove) throw new Error('blocked'); map.delete(key); },
    failGet, failSet, failRemove, map
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, name, { value: storage, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: { localStorage: storage, sessionStorage: storage }, configurable: true, writable: true });
  storage.restore = () => {
    if (previous) Object.defineProperty(globalThis, name, previous); else delete globalThis[name];
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow); else delete globalThis.window;
  };
  return storage;
}

export function withStorage(options, body) {
  const storage = installStorage(options);
  try {
    return body(storage);
  } finally {
    storage.restore();
  }
}
