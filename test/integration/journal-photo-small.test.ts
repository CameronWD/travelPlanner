import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 2026-12-02 D5: each Journal photo carries a ~480px WebP small copy at `${storageKey}-sm`.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: () => { throw new Error("REDIRECT"); } }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn(async () => undefined) }));
vi.mock("@/lib/error-sink", () => ({ reportError: vi.fn(async () => undefined) }));
vi.mock("@/lib/guards", async () => {
  const actual = await vi.importActual<typeof import("@/lib/guards")>("@/lib/guards");
  return {
    ...actual,
    requireUser: vi.fn(async () => ({ id: "it-jps-a", email: "it-jps-a@example.test" })),
    requireTripAccess: vi.fn(async () => ({ user: { id: "it-jps-a", email: "it-jps-a@example.test" }, membership: { role: "member" } })),
  };
});

import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { reportError } from "@/lib/error-sink";
import { uploadAttachment } from "@/server/actions/attachments";
import { deleteJournalEntry } from "@/server/actions/journal";
import { purgeExpiredDeletedTrips } from "@/lib/trip-purge";
import { stillReferencedBlobKeys } from "@/lib/blob-liveness";

const A = "it-jps-a";
const TRIP_ID = "it-jps-trip";
const DATE = "2026-11-05";

function webp(bytes = 64): File {
  const buf = Buffer.alloc(bytes);
  buf.write("RIFF", 0, "latin1");
  buf.write("WEBP", 8, "latin1");
  return new File([buf], "../../escape.webp", { type: "image/webp" });
}

function photoForm(opts: { replace?: boolean; small?: File } = {}) {
  const fd = new FormData();
  fd.set("tripId", TRIP_ID);
  fd.set("targetType", "JOURNAL");
  fd.set("targetId", DATE);
  fd.set("file", new File([Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], "day.png", { type: "image/png" }));
  if (opts.small) fd.set("small", opts.small);
  if (opts.replace) fd.set("replace", "1");
  return fd;
}

async function upload(opts: { replace?: boolean; small?: File } = {}) {
  const res = await uploadAttachment(photoForm(opts));
  if (!res.success || !res.id) throw new Error(`upload failed: ${JSON.stringify(res)}`);
  return db.attachment.findUniqueOrThrow({ where: { id: res.id } });
}

async function scheduled(key: string) {
  return (await db.deletedBlob.findUnique({ where: { storageKey: key } })) != null;
}

async function clean() {
  const atts = await db.attachment.findMany({ where: { tripId: TRIP_ID }, select: { storageKey: true, smallKey: true } });
  const swept = await db.deletedBlob.findMany({ where: { storageKey: { startsWith: `trips/${TRIP_ID}/` } }, select: { storageKey: true } });
  const keys = [...atts.flatMap((a) => [a.storageKey, a.smallKey]), ...swept.map((r) => r.storageKey)].filter((k): k is string => !!k);
  await Promise.all(keys.map((k) => getStorage().delete(k).catch(() => undefined)));
  await db.deletedBlob.deleteMany({ where: { storageKey: { startsWith: `trips/${TRIP_ID}/` } } });
  await db.trip.deleteMany({ where: { id: TRIP_ID } });
}

describe.skipIf(process.env.INTEGRATION !== "1")("a Journal photo's small copy (real Postgres)", () => {
  beforeAll(async () => {
    await db.user.upsert({ where: { id: A }, update: {}, create: { id: A, email: `${A}@example.test`, name: A } });
  });

  beforeEach(async () => {
    vi.mocked(reportError).mockClear();
    await clean();
    await db.trip.create({
      data: {
        id: TRIP_ID, name: "IT Journal small", homeCurrency: "AUD", createdById: A,
        startDate: "2026-11-01", endDate: "2026-11-10",
        members: { create: [{ userId: A, role: "owner" }] },
      },
    });
  });

  afterAll(async () => {
    await clean();
    await db.user.deleteMany({ where: { id: A } });
  });

  it("stores a valid small copy beside the photo", async () => {
    const photo = await upload({ small: webp() });
    expect(photo.smallKey).toBe(`${photo.storageKey}-sm`);
    expect(await getStorage().read(photo.storageKey!)).not.toBeNull();
    const small = await getStorage().read(photo.smallKey!);
    expect(small?.toString("latin1", 8, 12)).toBe("WEBP");
  });

  it("ignores a small copy that isn't a small WebP", async () => {
    const png = new File([Buffer.from([0x89, 0x50, 0x4e, 0x47])], "s.png", { type: "image/png" });
    expect((await upload({ small: png })).smallKey).toBeNull();
    expect((await upload({ replace: true, small: webp(200_001) })).smallKey).toBeNull();
    const notWebp = new File([Buffer.alloc(64)], "s.webp", { type: "image/webp" });
    expect((await upload({ replace: true, small: notWebp })).smallKey).toBeNull();
  });

  it("a failed small save still uploads the photo", async () => {
    const storage = getStorage();
    const realSave = storage.save.bind(storage);
    const spy = vi.spyOn(storage, "save").mockImplementation(async (key, ...rest) => {
      if (key.endsWith("-sm")) throw new Error("disk full");
      return realSave(key, ...rest);
    });
    try {
      const photo = await upload({ small: webp() });
      expect(photo.smallKey).toBeNull();
      expect(reportError).toHaveBeenCalled();
      expect(await db.journalEntry.count({ where: { tripId: TRIP_ID, photoId: photo.id } })).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("replacing the photo schedules both old keys", async () => {
    const old = await upload({ small: webp() });
    await upload({ replace: true, small: webp() });
    expect(await scheduled(old.storageKey!)).toBe(true);
    expect(await scheduled(old.smallKey!)).toBe(true);
  });

  it("deleteJournalEntry schedules both keys", async () => {
    const photo = await upload({ small: webp() });
    expect(await deleteJournalEntry(TRIP_ID, DATE)).toEqual({ success: true });
    expect(await scheduled(photo.storageKey!)).toBe(true);
    expect(await scheduled(photo.smallKey!)).toBe(true);
  });

  it("a Trip purge schedules both keys", async () => {
    const photo = await upload({ small: webp() });
    await db.trip.update({ where: { id: TRIP_ID }, data: { deletedAt: new Date("2026-01-01T00:00:00Z") } });
    const { purged } = await purgeExpiredDeletedTrips({ now: new Date("2026-06-01T00:00:00Z") });
    expect(purged).toContain(TRIP_ID);
    expect(await scheduled(photo.storageKey!)).toBe(true);
    expect(await scheduled(photo.smallKey!)).toBe(true);
  });

  it("the sweep keeps a small copy a live photo still points at", async () => {
    const photo = await upload({ small: webp() });
    const live = await stillReferencedBlobKeys([photo.smallKey!, `trips/${TRIP_ID}/gone-sm`]);
    expect(live.has(photo.smallKey!)).toBe(true);
    expect(live.has(`trips/${TRIP_ID}/gone-sm`)).toBe(false);
  });
});
