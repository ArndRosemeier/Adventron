/**
 * Larger things kept in this browser (IndexedDB, not the small settings' local storage, which holds a few MB at
 * most): bytes by key, such as the people's saved minds (app/peopleSave.ts). Storage can be missing or refuse (private
 * windows, blocked site data, full): then reads give null and writes are dropped, and the game goes on without them.
 */
const DB = 'adventron';
const STORE = 'kept';

let opened: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  opened ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      const idb = globalThis.indexedDB;
      if (!idb) return resolve(null);
      const req = idb.open(DB, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opened;
}

function inStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T | null> {
  return db().then((d) => new Promise<T | null>((resolve) => {
    if (!d) return resolve(null);
    try {
      const tx = d.transaction(STORE, mode), req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve((req.result as T | undefined) ?? null);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
}

/** Keeps `bytes` under `key`; true once written. */
export async function keepBytes(key: string, bytes: Uint8Array): Promise<boolean> {
  return (await inStore<IDBValidKey>('readwrite', (s) => s.put(bytes, key))) !== null;
}

/** The bytes kept under `key`, if any. */
export async function keptBytes(key: string): Promise<Uint8Array | null> {
  const v = await inStore<unknown>('readonly', (s) => s.get(key));
  return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null;
}
