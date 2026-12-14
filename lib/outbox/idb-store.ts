import { createOutboxStore, type OutboxBackend, type StoredItem, type StoredPhoto } from "@/lib/outbox/photo-store";
import type { OutboxStore } from "@/lib/outbox/store";

const DB_NAME = "teepee-outbox";
const ITEMS = "items";
const PHOTOS = "photos";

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
  const req = indexedDB.open(DB_NAME, 2);
  req.onupgradeneeded = (event) => {
    if (event.oldVersion < 1) {
      const items = req.result.createObjectStore(ITEMS, { keyPath: "id" });
      items.createIndex("owner", ["userId", "tripId"]);
    }
    if (event.oldVersion < 2) req.result.createObjectStore(PHOTOS, { keyPath: "id" });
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

  const backend: OutboxBackend = {
    list: (userId, tripId) =>
      withDb((db) => request<StoredItem[]>(db.transaction(ITEMS, "readonly").objectStore(ITEMS).index("owner").getAll([userId, tripId]))),
    getItem: (id) => withDb((db) => request<StoredItem | undefined>(db.transaction(ITEMS, "readonly").objectStore(ITEMS).get(id))),
    getPhoto: (id) => withDb((db) => request<StoredPhoto | undefined>(db.transaction(PHOTOS, "readonly").objectStore(PHOTOS).get(id))),
    commit: (ops) =>
      withDb(async (db) => {
        const tx = db.transaction([ITEMS, PHOTOS], "readwrite");
        const items = tx.objectStore(ITEMS);
        const photos = tx.objectStore(PHOTOS);
        for (const op of ops) {
          if (op.op === "putItem") items.put(op.record);
          if (op.op === "deleteItem") items.delete(op.id);
          if (op.op === "putPhoto") photos.put(op.photo);
          if (op.op === "deletePhoto") photos.delete(op.id);
        }
        await done(tx);
      }),
  };

  return createOutboxStore(backend);
}
