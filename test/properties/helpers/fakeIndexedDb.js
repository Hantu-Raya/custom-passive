// Just enough IndexedDB (open / createObjectStore / transaction / put / get) for src/lib/buildHandoff.js.
// Values go through structuredClone like the real thing, so Uint8Array fields behave as in a browser.
export function installFakeIndexedDb() {
  const databases = new Map();
  const previous = globalThis.indexedDB;
  globalThis.indexedDB = {
    open(name) {
      const request = {};
      queueMicrotask(() => {
        const isNew = !databases.has(name);
        if (isNew) databases.set(name, new Map());
        const stores = databases.get(name);
        const db = {
          objectStoreNames: { contains: (store) => stores.has(store) },
          createObjectStore: (store) => stores.set(store, new Map()),
          close() {},
          transaction(store) {
            const tx = {};
            const map = stores.get(store);
            const finish = () => queueMicrotask(() => tx.oncomplete?.());
            tx.objectStore = () => ({
              put(value, key) {
                map.set(key, structuredClone(value));
                finish();
                return {};
              },
              get(key) {
                const result = map.has(key) ? structuredClone(map.get(key)) : undefined;
                finish();
                return { result };
              }
            });
            return tx;
          }
        };
        request.result = db;
        if (isNew) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  };
  return {
    databases,
    restore() {
      if (previous === undefined) delete globalThis.indexedDB;
      else globalThis.indexedDB = previous;
    }
  };
}
