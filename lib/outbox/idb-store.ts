import { byCreatedAt, type OutboxStore } from "@/lib/outbox/store";
import type { OutboxItem } from "@/lib/outbox/types";

const DB_NAME = "teepee-outbox";
const STORE = "items";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function open(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    const items = req.result.createObjectStore(STORE, { keyPath: "id" });
    items.createIndex("owner", ["userId", "tripId"]);
  };
  return request(req);
}

export function createIdbOutboxStore(): OutboxStore {
  let db: Promise<IDBDatabase> | null = null;
  const connect = () => {
    db ??= open().catch((error: unknown) => {
      db = null;
      throw error;
    });
    return db;
  };

  return {
    async listFor(userId, tripId) {
      const tx = (await connect()).transaction(STORE, "readonly");
      const items = await request<OutboxItem[]>(tx.objectStore(STORE).index("owner").getAll([userId, tripId]));
      return items.sort(byCreatedAt);
    },
    async put(item) {
      const tx = (await connect()).transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(item);
      await done(tx);
    },
    async remove(id) {
      const tx = (await connect()).transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      await done(tx);
    },
  };
}
