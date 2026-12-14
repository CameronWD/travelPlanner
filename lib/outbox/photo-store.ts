import { byCreatedAt, PhotoNotKeptError, type OutboxStore } from "@/lib/outbox/store";
import { UNREADABLE_PHOTO, type OutboxItem, type OutboxPhoto } from "@/lib/outbox/types";

export const PHOTO_READ_TIMEOUT_MS = 5_000;

export interface StoredPhoto {
  id: string;
  bytes: ArrayBuffer;
  small: ArrayBuffer | null;
}

// An item's record. New shape: `photo` is `{ id, name, type } | null`. Legacy shape: `photo` is an OutboxPhoto (it has `file`).
export type StoredItem = Record<string, unknown> & { id: string; userId: string; tripId: string };

export type BackendOp =
  | { op: "putItem"; record: StoredItem }
  | { op: "deleteItem"; id: string }
  | { op: "putPhoto"; photo: StoredPhoto }
  | { op: "deletePhoto"; id: string };

export interface OutboxBackend {
  list(userId: string, tripId: string): Promise<StoredItem[]>;
  getItem(id: string): Promise<StoredItem | undefined>;
  getPhoto(id: string): Promise<StoredPhoto | undefined>;
  commit(ops: BackendOp[]): Promise<void>;
}

type PhotoRef = { id: string; name: string; type: string };
type Blobs = { file: Blob; small: Blob | null };
type LegacyRead = { file: ArrayBuffer; small: ArrayBuffer | null } | "unreadable" | "gave up";

function storedPhoto(record: StoredItem | undefined): PhotoRef | OutboxPhoto | null {
  return (record?.photo as PhotoRef | OutboxPhoto | null | undefined) ?? null;
}

function isLegacy(photo: PhotoRef | OutboxPhoto): photo is OutboxPhoto {
  return "file" in photo;
}

function refOf({ id, name, type }: PhotoRef): PhotoRef {
  return { id, name, type };
}

function toRecord(item: OutboxItem): StoredItem {
  if (item.kind === "verdict") return { ...item };
  return { ...item, photo: item.photo && refOf(item.photo) };
}

function toItem(record: StoredItem, photo?: OutboxPhoto): OutboxItem {
  return (photo ? { ...record, photo } : { ...record }) as unknown as OutboxItem;
}

function blobsFrom(bytes: ArrayBuffer, small: ArrayBuffer | null, type: string): Blobs {
  return { file: new Blob([bytes], { type }), small: small && new Blob([small], { type: "image/webp" }) };
}

function holds(stored: StoredPhoto | undefined, size: number, smallSize: number | null): boolean {
  return stored !== undefined && stored.bytes.byteLength === size && (stored.small?.byteLength ?? null) === smallSize;
}

function emptyBlobs(type: string): Blobs {
  return { file: new Blob([], { type }), small: null };
}

async function readLegacy(photo: OutboxPhoto): Promise<LegacyRead> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<LegacyRead>((resolve) => {
    timer = setTimeout(() => resolve("gave up"), PHOTO_READ_TIMEOUT_MS);
  });
  const reads = Promise.all([photo.file.arrayBuffer(), photo.small ? photo.small.arrayBuffer().catch(() => null) : null]).then(
    ([file, small]): LegacyRead => ({ file, small }),
    (): LegacyRead => "unreadable",
  );
  try {
    return await Promise.race([reads, gaveUp]);
  } finally {
    clearTimeout(timer);
  }
}

export function createOutboxStore(backend: OutboxBackend): OutboxStore {
  const cache = new Map<string, Blobs>();
  const gaveUp = new Map<string, string>();

  const remember = (id: string, blobs: Blobs): Blobs => {
    if (!cache.has(id)) cache.set(id, blobs);
    return cache.get(id)!;
  };

  const blobsFor = async ({ id, type }: PhotoRef): Promise<Blobs> => {
    const cached = cache.get(id);
    if (cached) return cached;
    const stored = await backend.getPhoto(id);
    return remember(id, stored ? blobsFrom(stored.bytes, stored.small, type) : emptyBlobs(type));
  };

  const keep = async (photo: StoredPhoto): Promise<boolean> => {
    await backend.commit([{ op: "putPhoto", photo }]);
    if (holds(await backend.getPhoto(photo.id), photo.bytes.byteLength, photo.small?.byteLength ?? null)) return true;
    await backend.commit([{ op: "deletePhoto", id: photo.id }]);
    return false;
  };

  const unreadableView = (record: StoredItem, photo: PhotoRef): OutboxItem =>
    toItem({ ...record, status: "failed", error: UNREADABLE_PHOTO }, { ...refOf(photo), ...emptyBlobs(photo.type) });

  const writeConverted = async (record: StoredItem, photo: OutboxPhoto, read: Exclude<LegacyRead, "gave up">): Promise<OutboxItem | null> => {
    const ref = refOf(photo);
    if (read === "unreadable") {
      const converted = record.status === "failed" ? { ...record, photo: ref } : { ...record, status: "failed", error: UNREADABLE_PHOTO, photo: ref };
      await backend.commit([{ op: "putItem", record: converted }]);
      return toItem(converted, { ...ref, ...remember(photo.id, emptyBlobs(photo.type)) });
    }
    if (!(await keep({ id: photo.id, bytes: read.file, small: read.small }))) return null;
    const converted = { ...record, photo: ref };
    await backend.commit([{ op: "putItem", record: converted }]);
    return toItem(converted, { ...ref, ...remember(photo.id, blobsFrom(read.file, read.small, photo.type)) });
  };

  const convert = async (record: StoredItem, photo: OutboxPhoto): Promise<OutboxItem> => {
    const read = await readLegacy(photo);
    if (read !== "gave up") {
      try {
        const converted = await writeConverted(record, photo, read);
        if (converted) return converted;
      } catch {
        // A write that fails (a full disk) leaves the old record as stored for the next store to try again.
      }
    }
    gaveUp.set(record.id, photo.id);
    return unreadableView(record, photo);
  };

  const conversions = new Map<string, Promise<OutboxItem>>();
  let queue: Promise<unknown> = Promise.resolve();

  const load = async (record: StoredItem): Promise<OutboxItem> => {
    const photo = storedPhoto(record);
    if (!photo) return toItem(record);
    if (!isLegacy(photo)) return toItem(record, { ...photo, ...(await blobsFor(photo)) });
    if (record.status === "sent") return toItem(record);
    let conversion = conversions.get(record.id);
    if (!conversion) {
      conversion = queue.then(() => convert(record, photo));
      conversions.set(record.id, conversion);
      queue = conversion;
    }
    return conversion;
  };

  return {
    async listFor(userId, tripId) {
      const records = await backend.list(userId, tripId);
      return (await Promise.all(records.map(load))).sort(byCreatedAt);
    },

    async put(item) {
      const photo = item.kind === "verdict" ? null : item.photo;
      if (photo && gaveUp.get(item.id) === photo.id) throw new Error(UNREADABLE_PHOTO);
      const previous = await backend.getItem(item.id);
      const previousPhotoId = storedPhoto(previous)?.id ?? null;
      const dropPrevious = previousPhotoId !== null && previousPhotoId !== (photo?.id ?? null);
      const record = toRecord(item);

      if (photo && photo.file.size > 0 && cache.get(photo.id)?.file !== photo.file) {
        const smallSize = photo.small?.size ?? null;
        if (!holds(await backend.getPhoto(photo.id), photo.file.size, smallSize)) {
          const bytes = await photo.file.arrayBuffer();
          const small = photo.small ? await photo.small.arrayBuffer() : null;
          if (!(await keep({ id: photo.id, bytes, small }))) throw new PhotoNotKeptError();
        }
        cache.set(photo.id, { file: photo.file, small: photo.small });
      }

      await backend.commit([{ op: "putItem", record }, ...(dropPrevious ? [{ op: "deletePhoto" as const, id: previousPhotoId }] : [])]);
      if (dropPrevious) cache.delete(previousPhotoId);
      gaveUp.delete(item.id);
    },

    async remove(id) {
      const photoId = storedPhoto(await backend.getItem(id))?.id ?? null;
      await backend.commit([{ op: "deleteItem", id }, ...(photoId ? [{ op: "deletePhoto" as const, id: photoId }] : [])]);
      if (photoId) cache.delete(photoId);
      gaveUp.delete(id);
      conversions.delete(id);
    },
  };
}
