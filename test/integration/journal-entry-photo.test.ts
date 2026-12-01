import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// ADR 0081: a Journal entry is its photo; the text is the photo's caption.
const caller = vi.hoisted(() => ({ id: "it-jep-a" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: () => { throw new Error("REDIRECT"); } }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn(async () => undefined) }));
vi.mock("@/lib/error-sink", () => ({ reportError: vi.fn(async () => undefined) }));
vi.mock("@/lib/guards", async () => {
  const actual = await vi.importActual<typeof import("@/lib/guards")>("@/lib/guards");
  return {
    ...actual,
    requireUser: vi.fn(async () => ({ id: caller.id, email: `${caller.id}@example.test` })),
    requireTripAccess: vi.fn(async () => ({ user: { id: caller.id, email: `${caller.id}@example.test` }, membership: { role: "member" } })),
  };
});

import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { uploadAttachment, deleteAttachment } from "@/server/actions/attachments";
import { saveJournalEntry, deleteJournalEntry } from "@/server/actions/journal";

const A = "it-jep-a";
const B = "it-jep-b";
const TRIP_ID = "it-jep-trip";
const DATE = "2026-11-05";

function photoForm(opts: { replace?: boolean; name?: string } = {}) {
  const fd = new FormData();
  fd.set("tripId", TRIP_ID);
  fd.set("targetType", "JOURNAL");
  fd.set("targetId", DATE);
  fd.set("file", new File([Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], opts.name ?? "day.png", { type: "image/png" }));
  if (opts.replace) fd.set("replace", "1");
  return fd;
}

async function upload(opts: { replace?: boolean; name?: string } = {}) {
  const res = await uploadAttachment(photoForm(opts));
  if (!res.success || !res.id) throw new Error(`upload failed: ${JSON.stringify(res)}`);
  return res.id;
}

async function entryOf(authorId: string) {
  return db.journalEntry.findUnique({ where: { tripId_date_authorId: { tripId: TRIP_ID, date: DATE, authorId } } });
}

async function clean() {
  const atts = await db.attachment.findMany({ where: { tripId: TRIP_ID }, select: { storageKey: true } });
  const swept = await db.deletedBlob.findMany({ where: { storageKey: { startsWith: `trips/${TRIP_ID}/` } }, select: { storageKey: true } });
  const keys = [...atts, ...swept].map((r) => r.storageKey).filter((k): k is string => !!k);
  await Promise.all(keys.map((k) => getStorage().delete(k).catch(() => undefined)));
  await db.deletedBlob.deleteMany({ where: { storageKey: { startsWith: `trips/${TRIP_ID}/` } } });
  await db.trip.deleteMany({ where: { id: TRIP_ID } });
}

describe.skipIf(process.env.INTEGRATION !== "1")("a Journal entry is its photo (real Postgres)", () => {
  beforeAll(async () => {
    for (const id of [A, B]) {
      await db.user.upsert({ where: { id }, update: {}, create: { id, email: `${id}@example.test`, name: id } });
    }
  });

  beforeEach(async () => {
    caller.id = A;
    await clean();
    await db.trip.create({
      data: {
        id: TRIP_ID, name: "IT Journal photo", homeCurrency: "AUD", createdById: A,
        startDate: "2026-11-01", endDate: "2026-11-10",
        members: { create: [{ userId: A, role: "owner" }, { userId: B, role: "member" }] },
      },
    });
  });

  afterAll(async () => {
    await clean();
    await db.user.deleteMany({ where: { id: { in: [A, B] } } });
  });

  it("upload creates the entry", async () => {
    const photoId = await upload();
    const entries = await db.journalEntry.findMany({ where: { tripId: TRIP_ID } });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ photoId, body: "", authorId: A, date: DATE, hiddenFromShares: false });
  });

  it("replace keeps the caption", async () => {
    const oldId = await upload();
    expect(await saveJournalEntry(TRIP_ID, DATE, "Market day")).toEqual({ success: true });
    const before = await entryOf(A);
    const oldKey = (await db.attachment.findUniqueOrThrow({ where: { id: oldId } })).storageKey!;

    const newId = await upload({ replace: true, name: "better.png" });

    const after = await entryOf(A);
    expect(after).toMatchObject({ id: before!.id, photoId: newId, body: "Market day" });
    expect(await db.attachment.findUnique({ where: { id: oldId } })).toBeNull();
    expect(await db.deletedBlob.findUnique({ where: { storageKey: oldKey } })).not.toBeNull();
  });

  it("caption without a photo fails", async () => {
    const res = await saveJournalEntry(TRIP_ID, DATE, "Words only");
    expect(res).toMatchObject({ success: false, code: "JOURNAL_NO_PHOTO" });
    expect(await db.journalEntry.count({ where: { tripId: TRIP_ID } })).toBe(0);
  });

  it("empty caption keeps the entry", async () => {
    const photoId = await upload();
    await saveJournalEntry(TRIP_ID, DATE, "Something");
    expect(await saveJournalEntry(TRIP_ID, DATE, "")).toEqual({ success: true });
    expect(await entryOf(A)).toMatchObject({ photoId, body: "" });
  });

  it("deleteJournalEntry removes photo and caption", async () => {
    const photoId = await upload();
    await saveJournalEntry(TRIP_ID, DATE, "Gone soon");
    const key = (await db.attachment.findUniqueOrThrow({ where: { id: photoId } })).storageKey!;

    expect(await deleteJournalEntry(TRIP_ID, DATE)).toEqual({ success: true });

    expect(await entryOf(A)).toBeNull();
    expect(await db.attachment.findUnique({ where: { id: photoId } })).toBeNull();
    expect(await db.deletedBlob.findUnique({ where: { storageKey: key } })).not.toBeNull();
  });

  it("deleting the photo removes the entry", async () => {
    const photoId = await upload();
    await saveJournalEntry(TRIP_ID, DATE, "Caption");
    expect(await deleteAttachment(photoId)).toEqual({ success: true });
    expect(await entryOf(A)).toBeNull();
  });

  it("a co-Traveller can't remove another's entry", async () => {
    const photoId = await upload();
    caller.id = B;

    await deleteJournalEntry(TRIP_ID, DATE);
    expect(await entryOf(A)).toMatchObject({ photoId });

    const res = await deleteAttachment(photoId);
    expect(res.success).toBe(false);
    expect(await entryOf(A)).toMatchObject({ photoId });
    expect(await db.attachment.findUnique({ where: { id: photoId } })).not.toBeNull();
  });

  it("a second first-upload loses cleanly", async () => {
    const firstId = await upload({ name: "one.png" });
    // The second tap read "no entry yet" before the first one's entry landed.
    const spy = vi.spyOn(db.journalEntry, "findUnique").mockResolvedValueOnce(null as never);
    const second = await uploadAttachment(photoForm({ name: "two.png" }));
    spy.mockRestore();

    expect(second).toMatchObject({ success: false, code: "JOURNAL_PHOTO_EXISTS" });
    const entries = await db.journalEntry.findMany({ where: { tripId: TRIP_ID } });
    expect(entries).toHaveLength(1);
    expect(entries[0].photoId).toBe(firstId);
    expect(await db.deletedBlob.count({ where: { storageKey: { startsWith: `trips/${TRIP_ID}/` } } })).toBe(1);
    const photos = await db.attachment.findMany({ where: { tripId: TRIP_ID, targetType: "JOURNAL", targetId: DATE, uploadedById: A } });
    expect(photos.map((p) => p.id)).toEqual([entries[0].photoId]);
  });

  it("the database refuses an entry without a photo", async () => {
    await expect(
      db.$executeRaw`INSERT INTO "JournalEntry" ("id", "tripId", "date", "body", "authorId", "updatedAt") VALUES ('it-jep-nophoto', ${TRIP_ID}, ${DATE}, 'No photo', ${A}, NOW())`,
    ).rejects.toThrow(/null value in column "photoId" of relation "JournalEntry" violates not-null constraint/);
    expect(await db.journalEntry.count({ where: { tripId: TRIP_ID } })).toBe(0);
  });

  it("the database refuses two entries sharing one photo", async () => {
    const photoId = await upload();
    await expect(
      db.$executeRaw`INSERT INTO "JournalEntry" ("id", "tripId", "date", "body", "authorId", "updatedAt", "photoId") VALUES ('it-jep-shared', ${TRIP_ID}, ${DATE}, 'Same photo', ${B}, NOW(), ${photoId})`,
    ).rejects.toThrow(/duplicate key value violates unique constraint "JournalEntry_photoId_key"/);
    expect(await db.journalEntry.count({ where: { tripId: TRIP_ID } })).toBe(1);
  });
});
