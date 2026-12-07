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
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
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

// iOS Safari drops the connection when a backgrounded app resumes ("Connection to Indexed Database
// server lost"); the next use then throws, so reconnect once rather than fail until a reload.
function isLostConnection(error: unknown): boolean {
  return error instanceof DOMException && (error.name === "InvalidStateError" || error.name === "UnknownError");
}

export function createIdbOutboxStore(): OutboxStore {
  let cached: Promise<IDBDatabase> | null = null;

  const connect = () => {
    cached ??= open().then(
      (db) => {
        db.onclose = () => {
          cached = null;
        };
        db.onversionchange = () => {
          db.close();
          cached = null;
        };
        return db;
      },
      (error: unknown) => {
        cached = null;
        throw error;
      },
    );
    return cached;
  };

  const withDb = async <T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> => {
    try {
      return await run(await connect());
    } catch (error) {
      if (!isLostConnection(error)) throw error;
      cached = null;
      return run(await connect());
    }
  };

  return {
    listFor: (userId, tripId) =>
      withDb(async (db) => {
        const tx = db.transaction(STORE, "readonly");
        const items = await request<OutboxItem[]>(tx.objectStore(STORE).index("owner").getAll([userId, tripId]));
        return items.sort(byCreatedAt);
      }),
    put: (item) =>
      withDb(async (db) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(item);
        await done(tx);
      }),
    remove: (id) =>
      withDb(async (db) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(id);
        await done(tx);
      }),
  };
}
