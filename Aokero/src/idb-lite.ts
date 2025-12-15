// Minimal IndexedDB helper to avoid external deps
export interface SimpleDB {
  put: (store: string, value: any) => Promise<void>;
  getAll: <T>(store: string) => Promise<T[]>;
  clear: (store: string) => Promise<void>;
}

export function openDB(name: string, version: number, upgrade: (db: IDBDatabase) => void): Promise<SimpleDB> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => {
      if (req.result) upgrade(req.result);
    };
    req.onsuccess = () => resolve(wrap(req.result));
    req.onerror = () => reject(req.error);
  });
}

function wrap(db: IDBDatabase): SimpleDB {
  return {
    put(store, value) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    getAll(store) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readonly');
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result as any);
        req.onerror = () => reject(req.error);
      });
    },
    clear(store) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  };
}
