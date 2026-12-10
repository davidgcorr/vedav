import type { SyncBaseline } from "./types";

const databases = new WeakMap<IDBFactory, Promise<IDBDatabase>>();
const open = (factory: IDBFactory) => {
  let pending = databases.get(factory);
  if (!pending) {
    pending = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open("vedav-cloud-sync", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("baselines");
      };
      request.onerror = () => {
        databases.delete(factory);
        reject(request.error);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          databases.delete(factory);
        };
        resolve(db);
      };
    });
    databases.set(factory, pending);
  }
  return pending;
};
export const readSyncBaseline = async (
  factory: IDBFactory,
  key: string,
): Promise<SyncBaseline> => {
  const db = await open(factory);
  return new Promise((resolve, reject) => {
    const request = db
      .transaction("baselines")
      .objectStore("baselines")
      .get(key);
    request.onsuccess = () => resolve(request.result ?? {});
    request.onerror = () => reject(request.error);
  });
};
export const saveSyncBaseline = async (
  factory: IDBFactory,
  key: string,
  value: SyncBaseline,
) => {
  const db = await open(factory);
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("baselines", "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
    transaction.objectStore("baselines").put(value, key);
  });
};
