// Takes live in IndexedDB until exported: a session is ~20 MB and a reload must not lose it.
import type { Take } from "./dataset.ts";

const STORE = "takes";

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("hand-sign", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result); // not req.onsuccess: a full disk fails at commit
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const addTake = (t: Take) => run("readwrite", (s) => s.add(t)) as Promise<number>;
export const deleteTake = (id: number) => run("readwrite", (s) => s.delete(id));
export const clearTakes = () => run("readwrite", (s) => s.clear());
export const allTakes = () => run("readonly", (s) => s.getAll()) as Promise<Take[]>;
