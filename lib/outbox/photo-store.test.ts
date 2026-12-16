import { afterEach, describe, expect, it, vi } from "vitest";
import { createOutboxStore, type OutboxBackend, type StoredItem, type StoredPhoto } from "@/lib/outbox/photo-store";
import { PhotoNotKeptError } from "@/lib/outbox/store";
import { photoUnreadable, UNREADABLE_PHOTO, type OutboxItem, type OutboxPhoto } from "@/lib/outbox/types";

afterEach(() => {
  vi.useRealTimers();
});

function memoryBackend() {
  const items = new Map<string, StoredItem>();
  const photos = new Map<string, StoredPhoto>();
  const counts = { putPhoto: 0, getPhoto: 0 };
  const putItems: string[] = [];
  const readBack = { mode: "kept" as "kept" | "truncated" | "missing" };
  const backend: OutboxBackend = {
    async list(userId, tripId) {
      return [...items.values()].filter((record) => record.userId === userId && record.tripId === tripId);
    },
    async getItem(id) {
      return items.get(id);
    },
    async getPhoto(id) {
      counts.getPhoto++;
      const photo = photos.get(id);
      if (!photo || readBack.mode === "missing") return undefined;
      if (readBack.mode === "truncated") return { ...photo, bytes: photo.bytes.slice(0, photo.bytes.byteLength - 1) };
      return photo;
    },
    async commit(ops) {
      for (const op of ops) {
        if (op.op === "putItem") {
          putItems.push(op.record.id);
          items.set(op.record.id, op.record);
        }
        if (op.op === "deleteItem") items.delete(op.id);
        if (op.op === "putPhoto") {
          counts.putPhoto++;
          photos.set(op.photo.id, op.photo);
        }
        if (op.op === "deletePhoto") photos.delete(op.id);
      }
    },
  };
  return { backend, items, photos, counts, readBack, putItems };
}

function photoOf(id: string, bytes: number[] = [1, 2, 3]): OutboxPhoto {
  return {
    id,
    file: new File([new Uint8Array(bytes)], "a.webp", { type: "image/webp" }),
    small: new Blob([new Uint8Array([9])]),
    name: "a.webp",
    type: "image/webp",
  };
}

function snack(overrides: Partial<Extract<OutboxItem, { kind: "snack" }>> = {}): OutboxItem {
  return {
    kind: "snack",
    id: "s1",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snack: { date: "2026-12-14", name: "Pie", where: "", stopId: null },
    photo: photoOf("p1"),
    verdict: null,
    ...overrides,
  };
}

function verdict(): OutboxItem {
  return {
    kind: "verdict",
    id: "verdict-s1",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snackId: "s1",
    score: 7,
    comment: "",
  };
}

function unplanned(): OutboxItem {
  return {
    kind: "unplanned",
    id: "u-item-1",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    item: {
      date: "2026-12-14",
      title: "Night market",
      stopId: "st1",
      place: { address: "Main St", lat: 1.5, lng: 2.5, placeId: "pl1", countryCode: "th" },
    },
  };
}

function legacy(file: Blob, overrides: Record<string, unknown> = {}): StoredItem {
  return { ...snack(), photo: { id: "p1", file, small: null, name: "a.webp", type: "image/webp" }, ...overrides };
}

const unreadableBlob = () => Object.assign(new Blob(["abc"]), { arrayBuffer: () => Promise.reject(new Error("gone")) });
const hangingBlob = () => Object.assign(new Blob(["abc"]), { arrayBuffer: () => new Promise<ArrayBuffer>(() => {}) });

async function bytesOf(blob: Blob): Promise<number[]> {
  return [...new Uint8Array(await blob.arrayBuffer())];
}

function photoAt(item: OutboxItem): OutboxPhoto {
  if (!("photo" in item) || !item.photo) throw new Error("no photo");
  return item.photo;
}

describe("outbox store over a backend", () => {
  it("a saved Snack lists with the photo's bytes and type", async () => {
    const { backend, items } = memoryBackend();
    const store = createOutboxStore(backend);
    await store.put(snack());
    const [listed] = await store.listFor("u1", "t1");
    const photo = photoAt(listed);
    expect(photo.file.size).toBe(3);
    expect(photo.file.type).toBe("image/webp");
    expect(await bytesOf(photo.file)).toEqual([1, 2, 3]);
    expect(photo.small!.size).toBe(1);
    expect(items.get("s1")!.photo).not.toHaveProperty("file");
  });

  it("lists in the order things were saved", async () => {
    const store = createOutboxStore(memoryBackend().backend);
    await store.put(snack({ id: "b", createdAt: 2, photo: photoOf("pb") }));
    await store.put(snack({ id: "a", createdAt: 1, photo: photoOf("pa") }));
    expect((await store.listFor("u1", "t1")).map((item) => item.createdAt)).toEqual([1, 2]);
  });

  it("hands back the same photo object each time and reads it once", async () => {
    const memory = memoryBackend();
    await createOutboxStore(memory.backend).put(snack());
    memory.counts.getPhoto = 0;
    const store = createOutboxStore(memory.backend);
    const [first] = await store.listFor("u1", "t1");
    const [second] = await store.listFor("u1", "t1");
    expect(photoAt(second).file).toBe(photoAt(first).file);
    expect(await bytesOf(photoAt(first).file)).toEqual([1, 2, 3]);
    expect(photoAt(first).small!.type).toBe("image/webp");
    expect(memory.counts.getPhoto).toBe(1);
  });

  it("a status change writes no photo", async () => {
    const memory = memoryBackend();
    const store = createOutboxStore(memory.backend);
    await store.put(snack());
    const [listed] = await store.listFor("u1", "t1");
    const before = memory.counts.putPhoto;
    await store.put({ ...listed, status: "sending" });
    expect(memory.counts.putPhoto).toBe(before);
    expect(memory.items.get("s1")!.status).toBe("sending");
  });

  it("a replaced photo removes the old one", async () => {
    const memory = memoryBackend();
    const store = createOutboxStore(memory.backend);
    await store.put(snack());
    await store.put(snack({ photo: photoOf("p2", [4, 5]) }));
    expect([...memory.photos.keys()]).toEqual(["p2"]);
    expect(memory.items.get("s1")!.photo).toEqual({ id: "p2", name: "a.webp", type: "image/webp" });
  });

  it("a new item whose photo does not read back is refused and leaves nothing", async () => {
    const memory = memoryBackend();
    memory.readBack.mode = "truncated";
    const store = createOutboxStore(memory.backend);
    await expect(store.put(snack())).rejects.toBeInstanceOf(PhotoNotKeptError);
    expect(memory.items.size).toBe(0);
    expect(memory.photos.size).toBe(0);
    expect(memory.putItems).toEqual([]);
  });

  it("a new item whose photo is missing on read-back is refused and leaves nothing", async () => {
    const memory = memoryBackend();
    memory.readBack.mode = "missing";
    const store = createOutboxStore(memory.backend);
    await expect(store.put(snack())).rejects.toBeInstanceOf(PhotoNotKeptError);
    expect(memory.items.size).toBe(0);
    expect(memory.photos.size).toBe(0);
  });

  it("a changed photo that does not read back leaves the old item and photo", async () => {
    const memory = memoryBackend();
    const store = createOutboxStore(memory.backend);
    await store.put(snack());
    const oldRecord = memory.items.get("s1");
    memory.putItems.length = 0;
    memory.readBack.mode = "truncated";
    await expect(store.put(snack({ photo: photoOf("p2", [4, 5]) }))).rejects.toBeInstanceOf(PhotoNotKeptError);
    expect(memory.putItems).toEqual([]);
    expect(memory.items.get("s1")).toBe(oldRecord);
    const [listed] = await store.listFor("u1", "t1");
    expect(photoAt(listed).id).toBe("p1");
    expect(await bytesOf(photoAt(listed).file)).toEqual([1, 2, 3]);
    expect([...memory.photos.keys()]).toEqual(["p1"]);
  });

  it("a photo already stored under its id is not written again", async () => {
    const memory = memoryBackend();
    await createOutboxStore(memory.backend).put(snack());
    const before = memory.counts.putPhoto;
    const store = createOutboxStore(memory.backend);
    await store.put(snack({ status: "sending", photo: photoOf("p1", [7, 8, 9]) }));
    expect(memory.counts.putPhoto).toBe(before);
    expect(memory.items.get("s1")!.status).toBe("sending");
    expect(memory.photos.get("p1")!.bytes.byteLength).toBe(3);
  });

  it("remove takes the photo too", async () => {
    const memory = memoryBackend();
    const store = createOutboxStore(memory.backend);
    await store.put(snack());
    await store.remove("s1");
    expect(memory.items.size).toBe(0);
    expect(memory.photos.size).toBe(0);
    expect(await store.listFor("u1", "t1")).toEqual([]);
  });

  it("a Verdict has no photo to store", async () => {
    const memory = memoryBackend();
    const store = createOutboxStore(memory.backend);
    await store.put(verdict());
    expect(await store.listFor("u1", "t1")).toEqual([verdict()]);
    expect(memory.counts.putPhoto).toBe(0);
  });

  it("an Unplanned Item has no photo to store and lists unchanged", async () => {
    const memory = memoryBackend();
    const store = createOutboxStore(memory.backend);
    await store.put(unplanned());
    expect(await store.listFor("u1", "t1")).toEqual([unplanned()]);
    expect(memory.counts.putPhoto).toBe(0);
  });

  it("converts an old record whose photo reads", async () => {
    const memory = memoryBackend();
    memory.items.set("s1", legacy(new Blob([new Uint8Array([1, 2, 3])])));
    const store = createOutboxStore(memory.backend);
    const [listed] = await store.listFor("u1", "t1");
    expect(memory.items.get("s1")!.photo).toEqual({ id: "p1", name: "a.webp", type: "image/webp" });
    expect(memory.items.get("s1")!.status).toBe("waiting");
    expect(memory.photos.get("p1")!.bytes.byteLength).toBe(3);
    expect(listed.status).toBe("waiting");
    expect(await bytesOf(photoAt(listed).file)).toEqual([1, 2, 3]);
  });

  for (const status of ["waiting", "sending"] as const) {
    it(`an old ${status} record whose photo can't be read becomes Couldn't send`, async () => {
      const memory = memoryBackend();
      memory.items.set("s1", legacy(unreadableBlob(), { status }));
      const store = createOutboxStore(memory.backend);
      const [listed] = await store.listFor("u1", "t1");
      expect(listed).toMatchObject({ status: "failed", error: UNREADABLE_PHOTO });
      expect(photoUnreadable(listed)).toBe(true);
      expect(memory.items.get("s1")).toMatchObject({
        status: "failed",
        error: UNREADABLE_PHOTO,
        photo: { id: "p1", name: "a.webp", type: "image/webp" },
      });
      expect(memory.items.get("s1")!.photo).not.toHaveProperty("file");
      expect(memory.photos.size).toBe(0);
    });
  }

  it("an old record whose small copy alone can't be read keeps its photo", async () => {
    const memory = memoryBackend();
    memory.items.set("s1", legacy(new Blob([new Uint8Array([1, 2, 3])]), {
      photo: { id: "p1", file: new Blob([new Uint8Array([1, 2, 3])]), small: unreadableBlob(), name: "a.webp", type: "image/webp" },
    }));
    const [listed] = await createOutboxStore(memory.backend).listFor("u1", "t1");
    expect(listed.status).toBe("waiting");
    expect(photoUnreadable(listed)).toBe(false);
    expect(photoAt(listed).small).toBeNull();
    expect(await bytesOf(photoAt(listed).file)).toEqual([1, 2, 3]);
    expect(memory.items.get("s1")!.photo).toEqual({ id: "p1", name: "a.webp", type: "image/webp" });
    expect(memory.photos.get("p1")!.small).toBeNull();
  });

  it("an old refused record keeps its own reason", async () => {
    const memory = memoryBackend();
    memory.items.set("s1", legacy(unreadableBlob(), { status: "failed", error: "Too long." }));
    const [listed] = await createOutboxStore(memory.backend).listFor("u1", "t1");
    expect(listed).toMatchObject({ status: "failed", error: "Too long." });
    expect(memory.items.get("s1")).toMatchObject({ status: "failed", error: "Too long." });
    expect(memory.items.get("s1")!.photo).not.toHaveProperty("file");
  });

  it("an old record whose converted photo does not read back is left exactly as stored", async () => {
    const memory = memoryBackend();
    const file = new Blob([new Uint8Array([1, 2, 3])]);
    const seeded = legacy(file);
    memory.items.set("s1", seeded);
    memory.readBack.mode = "truncated";
    const store = createOutboxStore(memory.backend);
    const [listed] = await store.listFor("u1", "t1");
    expect(memory.items.get("s1")).toBe(seeded);
    expect((memory.items.get("s1")!.photo as OutboxPhoto).file).toBe(file);
    expect(memory.putItems).toEqual([]);
    expect(memory.photos.size).toBe(0);
    expect(listed).toMatchObject({ status: "failed", error: UNREADABLE_PHOTO });
    expect(photoUnreadable(listed)).toBe(true);
    const writes = memory.counts.putPhoto;
    const [again] = await store.listFor("u1", "t1");
    expect(memory.counts.putPhoto).toBe(writes);
    expect(again).toMatchObject({ status: "failed", error: UNREADABLE_PHOTO });
    const retry = store.put({ ...listed, status: "waiting", error: null } as OutboxItem);
    await expect(retry).rejects.toThrow(Error);
    await expect(retry).rejects.not.toBeInstanceOf(PhotoNotKeptError);
    expect(memory.items.get("s1")).toBe(seeded);
  });

  it("an old record whose conversion can't be written is left as stored and the rest still list", async () => {
    const memory = memoryBackend();
    const store = createOutboxStore(memory.backend);
    await store.put(snack({ id: "s2", createdAt: 2, photo: photoOf("p2") }));
    const seeded = legacy(new Blob([new Uint8Array([1, 2, 3])]));
    memory.items.set("s1", seeded);
    const commit = memory.backend.commit;
    memory.backend.commit = async (ops) => {
      if (ops.some((op) => op.op === "putPhoto")) throw new DOMException("full", "QuotaExceededError");
      return commit(ops);
    };
    const [first, second] = await store.listFor("u1", "t1");
    expect(memory.items.get("s1")).toBe(seeded);
    expect(first).toMatchObject({ id: "s1", status: "failed", error: UNREADABLE_PHOTO });
    expect(photoUnreadable(first)).toBe(true);
    expect(second).toMatchObject({ id: "s2", status: "waiting" });
    expect(await bytesOf(photoAt(second).file)).toEqual([1, 2, 3]);
  });

  it("two lists at once convert an old record once", async () => {
    const memory = memoryBackend();
    memory.items.set("s1", legacy(new Blob([new Uint8Array([1, 2, 3])])));
    const store = createOutboxStore(memory.backend);
    const [[a], [b]] = await Promise.all([store.listFor("u1", "t1"), store.listFor("u1", "t1")]);
    expect(memory.counts.putPhoto).toBe(1);
    expect(memory.putItems).toEqual(["s1"]);
    expect(await bytesOf(photoAt(a).file)).toEqual([1, 2, 3]);
    expect(await bytesOf(photoAt(b).file)).toEqual([1, 2, 3]);
  });

  it("converts old records one after another", async () => {
    const memory = memoryBackend();
    const events: string[] = [];
    const reading = (id: string) =>
      Object.assign(new Blob([new Uint8Array([1, 2, 3])]), {
        arrayBuffer: async () => {
          events.push(`read ${id}`);
          return new Uint8Array([1, 2, 3]).buffer;
        },
      });
    memory.items.set("s1", legacy(reading("s1")));
    memory.items.set("s2", legacy(reading("s2"), { id: "s2", photo: { id: "p2", file: reading("s2"), small: null, name: "a.webp", type: "image/webp" } }));
    const commit = memory.backend.commit;
    memory.backend.commit = async (ops) => {
      for (const op of ops) if (op.op === "putItem") events.push(`saved ${op.record.id}`);
      return commit(ops);
    };
    await createOutboxStore(memory.backend).listFor("u1", "t1");
    expect(events).toEqual(["read s1", "saved s1", "read s2", "saved s2"]);
  });

  it("an old sent record is left alone", async () => {
    const memory = memoryBackend();
    const file = new Blob([new Uint8Array([1, 2, 3])]);
    const seeded = legacy(file, { status: "sent", sentAt: 5 });
    memory.items.set("s1", seeded);
    const [listed] = await createOutboxStore(memory.backend).listFor("u1", "t1");
    expect(memory.items.get("s1")).toBe(seeded);
    expect(photoAt(listed).file).toBe(file);
    expect(listed.status).toBe("sent");
    expect(memory.photos.size).toBe(0);
  });

  describe("an old record whose read gives up", () => {
    async function gaveUp() {
      vi.useFakeTimers();
      const memory = memoryBackend();
      const file = hangingBlob();
      const seeded = legacy(file);
      memory.items.set("s1", seeded);
      const store = createOutboxStore(memory.backend);
      const listing = store.listFor("u1", "t1");
      await vi.advanceTimersByTimeAsync(5_000);
      const [listed] = await listing;
      return { memory, file, seeded, store, listed };
    }

    it("an old record whose read gives up is left exactly as stored", async () => {
      const { memory, file, seeded, store, listed } = await gaveUp();
      const record = memory.items.get("s1")!;
      expect(record).toBe(seeded);
      expect(record).toMatchObject({ status: "waiting", error: null });
      expect((record.photo as OutboxPhoto).file).toBe(file);
      expect(memory.photos.size).toBe(0);
      expect(listed).toMatchObject({ status: "failed", error: UNREADABLE_PHOTO });
      expect(photoUnreadable(listed)).toBe(true);
      const [again] = await store.listFor("u1", "t1");
      expect(again).toMatchObject({ status: "failed", error: UNREADABLE_PHOTO });
      expect(photoUnreadable(again)).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("Try again on a read that gave up cannot drop the photo", async () => {
      const { memory, file, seeded, store, listed } = await gaveUp();
      const retry = store.put({ ...listed, status: "waiting", error: null } as OutboxItem);
      await expect(retry).rejects.toThrow(Error);
      await expect(retry).rejects.not.toBeInstanceOf(PhotoNotKeptError);
      expect(memory.items.get("s1")).toBe(seeded);
      expect((memory.items.get("s1")!.photo as OutboxPhoto).file).toBe(file);
      expect(memory.photos.size).toBe(0);
    });

    it("picking a new photo for a read that gave up replaces it", async () => {
      const { memory, store, listed } = await gaveUp();
      await store.put({ ...listed, status: "waiting", error: null, photo: photoOf("p2") } as OutboxItem);
      expect(memory.items.get("s1")!.photo).toEqual({ id: "p2", name: "a.webp", type: "image/webp" });
      expect(memory.photos.get("p2")!.bytes.byteLength).toBe(3);
    });

    it("picking a new photo for a read that gave up, when it does not read back, leaves the old record exactly as stored", async () => {
      const { memory, file, seeded, store, listed } = await gaveUp();
      memory.readBack.mode = "truncated";
      await expect(store.put({ ...listed, status: "waiting", error: null, photo: photoOf("p2") } as OutboxItem)).rejects.toBeInstanceOf(
        PhotoNotKeptError,
      );
      expect(memory.items.get("s1")).toBe(seeded);
      expect((memory.items.get("s1")!.photo as OutboxPhoto).file).toBe(file);
      expect(memory.putItems).toEqual([]);
      expect(memory.photos.size).toBe(0);
    });

    it("remove works on a read that gave up", async () => {
      const { memory, store } = await gaveUp();
      await store.remove("s1");
      expect(memory.items.size).toBe(0);
    });
  });
});

describe("photoUnreadable", () => {
  it("is false for a Verdict, a Snack without a photo and a photo with bytes", () => {
    expect(photoUnreadable(verdict())).toBe(false);
    expect(photoUnreadable(snack({ photo: null }))).toBe(false);
    expect(photoUnreadable(snack())).toBe(false);
  });

  it("is false for an Unplanned Item", () => {
    expect(photoUnreadable(unplanned())).toBe(false);
  });

  it("is true for an empty photo", () => {
    expect(photoUnreadable(snack({ photo: { ...photoOf("p1"), file: new Blob([]) } }))).toBe(true);
  });
});
