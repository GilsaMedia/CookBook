/**
 * The offline book (Phase 3). What the app loads from Supabase is kept in
 * the browser's IndexedDB, so with no signal the library and recipes seen
 * before still open. Each entry remembers whose it is: another account on
 * the same device never sees it, and signing out clears everything.
 * Photos aren't kept (they come from signed links that expire).
 */

export type Backend = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  clear(): Promise<void>;
};

type Entry<T> = { userId: string; savedAt: string; data: T };

/** A store over any backend; the app uses IndexedDB, tests a Map. */
export function createStore(backend: Backend, userId: () => Promise<string | null>) {
  return {
    async save<T>(key: string, data: T): Promise<void> {
      try {
        const id = await userId();
        if (!id) return;
        const entry: Entry<T> = { userId: id, savedAt: new Date().toISOString(), data };
        await backend.set(key, entry);
      } catch {
        // Full or blocked storage: the app works the same, just not offline.
      }
    },
    /** What was kept for this user, or null (nothing, or someone else's). */
    async load<T>(key: string): Promise<{ data: T; savedAt: string } | null> {
      try {
        const id = await userId();
        const entry = (await backend.get(key)) as Entry<T> | undefined;
        if (!id || !entry || entry.userId !== id) return null;
        return { data: entry.data, savedAt: entry.savedAt };
      } catch {
        return null;
      }
    },
    async clear(): Promise<void> {
      try {
        await backend.clear();
      } catch {
        // Nothing to clear.
      }
    },
  };
}

/** Whether the browser itself says there's no connection. */
export const knownOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Whether a failure looks like having no connection (as opposed to a real refusal). */
export function looksOffline(error: unknown): boolean {
  if (knownOffline()) return true;
  const text =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(text);
}

const DB = "cookbook-offline";
const STORE = "kv";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = work(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export const indexedDbBackend: Backend = {
  get: (key) => run("readonly", (s) => s.get(key)),
  set: (key, value) => run("readwrite", (s) => s.put(value, key)).then(() => undefined),
  clear: () => run("readwrite", (s) => s.clear()).then(() => undefined),
};
