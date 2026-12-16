import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ userId: "it-obx-a" as string | null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: () => { throw new Error("REDIRECT"); } }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn(async () => undefined) }));
vi.mock("@/lib/error-sink", () => ({ reportError: vi.fn(async () => undefined) }));
vi.mock("@/lib/guards", async () => {
  const actual = await vi.importActual<typeof import("@/lib/guards")>("@/lib/guards");
  const user = () => ({ id: session.userId!, email: `${session.userId}@example.test` });
  return {
    ...actual,
    requireUser: vi.fn(async () => user()),
    signedInUser: vi.fn(async () => (session.userId ? user() : null)),
    requireTripAccess: vi.fn(async () => ({ user: user(), membership: { role: "member" } })),
  };
});

import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { newClientId } from "@/lib/outbox/client-id";
import { addDays } from "@/lib/dates";
import { serializeSurpriseFor } from "@/lib/surprise";
import { sendOutboxJournal, sendOutboxSnack, sendOutboxUnplanned, sendOutboxVerdict } from "@/server/actions/outbox";

const A = "it-obx-a";
const B = "it-obx-b";
const OUTSIDER = "it-obx-c";
const TRIP_ID = "it-obx-trip";
const OTHER_TRIP_ID = "it-obx-trip-2";
const DATE = "2026-11-05";
const REFUSED_ID = "That didn't send. Discard it and add it again.";

function webp(bytes = 64): File {
  const buf = Buffer.alloc(bytes);
  buf.write("RIFF", 0, "latin1");
  buf.write("WEBP", 8, "latin1");
  return new File([buf], "small.webp", { type: "image/webp" });
}

const png = () => new File([Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], "day.png", { type: "image/png" });

function snackForm(o: { id: string; photoId?: string; score?: number; skipped?: boolean; comment?: string; name?: string; where?: string }) {
  const fd = new FormData();
  fd.set("tripId", TRIP_ID);
  fd.set("userId", session.userId!);
  fd.set("id", o.id);
  fd.set("date", DATE);
  fd.set("name", o.name ?? "Tim Tam");
  fd.set("where", o.where ?? "Servo");
  if (o.photoId) {
    fd.set("photoId", o.photoId);
    fd.set("file", png());
    fd.set("small", webp());
  }
  if (o.score !== undefined) {
    fd.set("score", String(o.score));
    fd.set("comment", o.comment ?? "");
  }
  if (o.skipped) {
    fd.set("skipped", "1");
    fd.set("comment", o.comment ?? "");
  }
  return fd;
}

function journalForm(o: { id: string; photoId: string; caption?: string; hidden?: boolean }) {
  const fd = new FormData();
  fd.set("tripId", TRIP_ID);
  fd.set("userId", session.userId!);
  fd.set("id", o.id);
  fd.set("date", DATE);
  fd.set("caption", o.caption ?? "Sunset");
  fd.set("hiddenFromShares", o.hidden ? "1" : "0");
  fd.set("photoId", o.photoId);
  fd.set("file", png());
  fd.set("small", webp());
  return fd;
}

function verdictForm(snackId: string, score: number | null) {
  const fd = new FormData();
  fd.set("tripId", TRIP_ID);
  fd.set("userId", session.userId!);
  fd.set("id", newClientId());
  fd.set("snackId", snackId);
  if (score === null) fd.set("skipped", "1");
  else fd.set("score", String(score));
  fd.set("comment", "");
  return fd;
}

const PLACE = { address: "Soi 38, Sukhumvit", lat: "13.7215", lng: "100.5797", placeId: "ChIJsoi38", countryCode: "TH" };

function unplannedForm(o: { id: string; title?: string; date?: string; stopId?: string; place?: Partial<Record<keyof typeof PLACE, string>> }) {
  const fd = new FormData();
  fd.set("tripId", TRIP_ID);
  fd.set("userId", session.userId!);
  fd.set("id", o.id);
  fd.set("date", o.date ?? DATE);
  fd.set("title", o.title ?? "Night market");
  fd.set("stopId", o.stopId ?? "");
  for (const [key, value] of Object.entries(o.place ?? {})) fd.set(key, value);
  return fd;
}

const refusal = (message: string) => ({ success: false, errors: { _: [message] } });

async function addItem(o: { id?: string; tripId?: string; addedById?: string | null; sortOrder?: number }) {
  return db.item.create({
    data: {
      id: o.id ?? newClientId(),
      tripId: o.tripId ?? TRIP_ID,
      title: "Planned",
      category: "FOOD",
      date: DATE,
      addedById: o.addedById ?? null,
      sortOrder: o.sortOrder ?? 0,
    },
  });
}

async function counts() {
  const [snacks, attachments, verdicts, entries] = await Promise.all([
    db.snack.count({ where: { tripId: TRIP_ID } }),
    db.attachment.count({ where: { tripId: TRIP_ID } }),
    db.snackVerdict.count({ where: { snack: { tripId: TRIP_ID } } }),
    db.journalEntry.count({ where: { tripId: TRIP_ID } }),
  ]);
  return { snacks, attachments, verdicts, entries };
}

async function clean() {
  const atts = await db.attachment.findMany({ where: { tripId: TRIP_ID }, select: { storageKey: true, smallKey: true } });
  const swept = await db.deletedBlob.findMany({ where: { storageKey: { startsWith: `trips/${TRIP_ID}/` } }, select: { storageKey: true } });
  const keys = [...atts.flatMap((a) => [a.storageKey, a.smallKey]), ...swept.map((r) => r.storageKey)].filter((k): k is string => !!k);
  await Promise.all(keys.map((k) => getStorage().delete(k).catch(() => undefined)));
  await db.deletedBlob.deleteMany({ where: { storageKey: { startsWith: `trips/${TRIP_ID}/` } } });
  await db.trip.deleteMany({ where: { id: { in: [TRIP_ID, OTHER_TRIP_ID] } } });
}

describe.skipIf(process.env.INTEGRATION !== "1")("Outbox sends (real Postgres)", () => {
  beforeAll(async () => {
    for (const id of [A, B, OUTSIDER]) {
      await db.user.upsert({ where: { id }, update: {}, create: { id, email: `${id}@example.test`, name: id } });
    }
  });

  beforeEach(async () => {
    session.userId = A;
    await clean();
    await db.trip.create({
      data: {
        id: TRIP_ID, name: "IT Outbox", homeCurrency: "AUD", createdById: A,
        startDate: "2026-11-01", endDate: "2026-11-10",
        members: { create: [{ userId: A, role: "owner" }, { userId: B, role: "member" }] },
      },
    });
  });

  afterAll(async () => {
    await clean();
    await db.user.deleteMany({ where: { id: { in: [A, B, OUTSIDER] } } });
  });

  it("creates a Snack with the phone's id, its photo and verdict", async () => {
    const id = newClientId();
    const photoId = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, photoId, score: 8, comment: "Crunchy" }))).toEqual({ success: true });

    const snack = await db.snack.findUniqueOrThrow({ where: { id } });
    expect(snack).toMatchObject({ tripId: TRIP_ID, date: DATE, name: "Tim Tam", where: "Servo", addedById: A });
    const photo = await db.attachment.findUniqueOrThrow({ where: { id: photoId } });
    expect(photo).toMatchObject({ targetType: "SNACK", targetId: id, uploadedById: A, url: `/api/attachments/${photoId}` });
    expect(await getStorage().read(photo.storageKey!)).not.toBeNull();
    expect(photo.smallKey).toBe(`${photo.storageKey}-sm`);
    const verdict = await db.snackVerdict.findUniqueOrThrow({ where: { snackId_authorId: { snackId: id, authorId: A } } });
    expect(verdict).toMatchObject({ score: 8, comment: "Crunchy" });
  });

  it("idempotent replay: a second send of the same Snack is ok and creates nothing", async () => {
    const fd = () => snackForm({ id: "c" + "a".repeat(24), photoId: "c" + "b".repeat(24), score: 7 });
    expect(await sendOutboxSnack(fd())).toEqual({ success: true });
    const before = await counts();
    expect(await sendOutboxSnack(fd())).toEqual({ success: true });
    expect(await counts()).toEqual(before);
  });

  it("finishes a Snack whose photo failed last time", async () => {
    const id = newClientId();
    const photoId = newClientId();
    await db.snack.create({ data: { id, tripId: TRIP_ID, date: DATE, name: "Tim Tam", where: "Servo", addedById: A } });

    expect(await sendOutboxSnack(snackForm({ id, photoId }))).toEqual({ success: true });
    expect(await db.snack.count({ where: { tripId: TRIP_ID } })).toBe(1);
    expect(await db.attachment.findUniqueOrThrow({ where: { id: photoId } })).toMatchObject({ targetType: "SNACK", targetId: id });
  });

  it("refuses an id owned by someone else", async () => {
    const snackId = newClientId();
    const photoId = newClientId();
    expect(await sendOutboxSnack(snackForm({ id: snackId, photoId }))).toEqual({ success: true });
    const entryId = newClientId();
    const entryPhoto = newClientId();
    expect(await sendOutboxJournal(journalForm({ id: entryId, photoId: entryPhoto }))).toEqual({ success: true });
    const before = await counts();

    session.userId = B;
    expect(await sendOutboxSnack(snackForm({ id: snackId, name: "Stolen" }))).toEqual({ success: false, errors: { _: [REFUSED_ID] } });
    expect(await sendOutboxSnack(snackForm({ id: newClientId(), photoId }))).toEqual({ success: false, errors: { _: [REFUSED_ID] } });
    expect(await sendOutboxJournal(journalForm({ id: entryId, photoId: newClientId() }))).toEqual({ success: false, errors: { _: [REFUSED_ID] } });
    expect(await sendOutboxJournal(journalForm({ id: newClientId(), photoId: entryPhoto }))).toEqual({ success: false, errors: { _: [REFUSED_ID] } });

    expect(await counts()).toEqual(before);
    expect((await db.snack.findUniqueOrThrow({ where: { id: snackId } })).name).toBe("Tim Tam");
  });

  it("creates a Journal entry with the phone's ids", async () => {
    const id = newClientId();
    const photoId = newClientId();
    expect(await sendOutboxJournal(journalForm({ id, photoId, caption: "  Sunset  ", hidden: true }))).toEqual({ success: true });

    const entry = await db.journalEntry.findUniqueOrThrow({ where: { id } });
    expect(entry).toMatchObject({ tripId: TRIP_ID, date: DATE, authorId: A, photoId, body: "Sunset", hiddenFromShares: true });
    const photo = await db.attachment.findUniqueOrThrow({ where: { id: photoId } });
    expect(photo).toMatchObject({ targetType: "JOURNAL", targetId: DATE, uploadedById: A });
    expect(photo.smallKey).toBe(`${photo.storageKey}-sm`);
  });

  it("idempotent replay: a second send of the same Journal entry is ok", async () => {
    const fd = () => journalForm({ id: "c" + "c".repeat(24), photoId: "c" + "d".repeat(24) });
    expect(await sendOutboxJournal(fd())).toEqual({ success: true });
    const before = await counts();
    expect(await sendOutboxJournal(fd())).toEqual({ success: true });
    expect(await counts()).toEqual(before);
  });

  it("refuses a second entry for the same day with a different id", async () => {
    expect(await sendOutboxJournal(journalForm({ id: newClientId(), photoId: newClientId() }))).toEqual({ success: true });
    const before = await counts();
    expect(await sendOutboxJournal(journalForm({ id: newClientId(), photoId: newClientId() }))).toEqual({ success: false, errors: { _: ["You already have a photo for this day."] } });
    expect(await counts()).toEqual(before);
  });

  async function seedHalfMadePhoto(id: string, targetType: "SNACK" | "JOURNAL", targetId: string, createdAt?: Date) {
    await db.attachment.create({
      data: { id, tripId: TRIP_ID, targetType, targetId, filename: "day.png", mime: "image/png", size: 7, url: "", uploadedById: A, createdAt },
    });
  }

  it("restarts a Snack photo whose last send died before its blob landed", async () => {
    const id = newClientId();
    const photoId = newClientId();
    const snack = await db.snack.create({ data: { id, tripId: TRIP_ID, date: DATE, name: "Tim Tam", where: "Servo", addedById: A } });
    await seedHalfMadePhoto(photoId, "SNACK", id, snack.createdAt);

    expect(await sendOutboxSnack(snackForm({ id, photoId }))).toEqual({ success: true });
    const photo = await db.attachment.findUniqueOrThrow({ where: { id: photoId } });
    expect(photo.storageKey).not.toBeNull();
    expect(photo.url).toBe(`/api/attachments/${photoId}`);
    expect(await getStorage().read(photo.storageKey!)).not.toBeNull();
  });

  it("restarts a Journal photo whose last send died before its blob landed", async () => {
    const id = newClientId();
    const photoId = newClientId();
    await seedHalfMadePhoto(photoId, "JOURNAL", DATE);

    expect(await sendOutboxJournal(journalForm({ id, photoId }))).toEqual({ success: true });
    const photo = await db.attachment.findUniqueOrThrow({ where: { id: photoId } });
    expect(photo.storageKey).not.toBeNull();
    expect(await db.journalEntry.findUniqueOrThrow({ where: { id } })).toMatchObject({ photoId });
  });

  it("a replay saves the small copy a first send missed", async () => {
    const snackId = newClientId();
    const snackPhoto = newClientId();
    const entryId = newClientId();
    const entryPhoto = newClientId();
    const noSmall = (fd: FormData) => (fd.delete("small"), fd);
    expect(await sendOutboxSnack(noSmall(snackForm({ id: snackId, photoId: snackPhoto })))).toEqual({ success: true });
    expect(await sendOutboxJournal(noSmall(journalForm({ id: entryId, photoId: entryPhoto })))).toEqual({ success: true });

    expect(await sendOutboxSnack(snackForm({ id: snackId, photoId: snackPhoto }))).toEqual({ success: true });
    expect(await sendOutboxJournal(journalForm({ id: entryId, photoId: entryPhoto }))).toEqual({ success: true });
    for (const photoId of [snackPhoto, entryPhoto]) {
      const photo = await db.attachment.findUniqueOrThrow({ where: { id: photoId } });
      expect(photo.smallKey).toBe(`${photo.storageKey}-sm`);
    }
  });

  it("refuses a malformed id", async () => {
    const refused = { success: false, errors: { _: [REFUSED_ID] } };
    expect(await sendOutboxSnack(snackForm({ id: "not-a-cuid" }))).toEqual(refused);
    expect(await sendOutboxSnack(snackForm({ id: newClientId(), photoId: "C" + "a".repeat(24) }))).toEqual(refused);
    expect(await sendOutboxJournal(journalForm({ id: "c123", photoId: newClientId() }))).toEqual(refused);
    expect(await sendOutboxJournal(journalForm({ id: newClientId(), photoId: "" }))).toEqual(refused);
    expect(await counts()).toEqual({ snacks: 0, attachments: 0, verdicts: 0, entries: 0 });
  });

  it("sends a Verdict on a sent Snack, and changes it on a resend", async () => {
    const snackId = newClientId();
    expect(await sendOutboxSnack(snackForm({ id: snackId }))).toEqual({ success: true });
    session.userId = B;
    expect(await sendOutboxVerdict(verdictForm(snackId, 6))).toEqual({ success: true });
    expect(await sendOutboxVerdict(verdictForm(snackId, 9))).toEqual({ success: true });
    const verdicts = await db.snackVerdict.findMany({ where: { snackId }, select: { authorId: true, score: true } });
    expect(verdicts).toEqual([{ authorId: B, score: 9 }]);
  });

  it("creates a Snack with Skipped as a score of none", async () => {
    const id = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, skipped: true }))).toEqual({ success: true });
    const verdicts = await db.snackVerdict.findMany({ where: { snackId: id }, select: { authorId: true, score: true } });
    expect(verdicts).toEqual([{ authorId: A, score: null }]);
  });

  it("a replay of my own Snack with neither a score nor Skipped still drops my Verdict", async () => {
    const id = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, score: 8 }))).toEqual({ success: true });
    expect(await sendOutboxSnack(snackForm({ id }))).toEqual({ success: true });
    expect(await db.snackVerdict.count({ where: { snackId: id } })).toBe(0);
  });

  it("sends Skipped on a sent Snack, and an old queued score still sends as a score", async () => {
    const snackId = newClientId();
    expect(await sendOutboxSnack(snackForm({ id: snackId }))).toEqual({ success: true });
    session.userId = B;
    expect(await sendOutboxVerdict(verdictForm(snackId, null))).toEqual({ success: true });
    expect(await db.snackVerdict.findMany({ where: { snackId }, select: { score: true } })).toEqual([{ score: null }]);
    expect(await sendOutboxVerdict(verdictForm(snackId, 7))).toEqual({ success: true });
    expect(await db.snackVerdict.findMany({ where: { snackId }, select: { score: true } })).toEqual([{ score: 7 }]);
  });

  it("refuses a Verdict on a Snack that is gone", async () => {
    expect(await sendOutboxVerdict(verdictForm(newClientId(), 6))).toEqual({ success: false, errors: { _: ["That snack is gone."] } });
  });

  it("refuses every send from someone no longer on the Trip, so the phone stops retrying", async () => {
    const snackId = newClientId();
    expect(await sendOutboxSnack(snackForm({ id: snackId }))).toEqual({ success: true });
    const before = await counts();

    session.userId = OUTSIDER;
    const refused = { success: false, errors: { _: ["You're no longer on this Trip."] } };
    expect(await sendOutboxSnack(snackForm({ id: newClientId(), photoId: newClientId(), score: 5 }))).toEqual(refused);
    expect(await sendOutboxJournal(journalForm({ id: newClientId(), photoId: newClientId() }))).toEqual(refused);
    expect(await sendOutboxVerdict(verdictForm(snackId, 4))).toEqual(refused);
    expect(await counts()).toEqual(before);
  });

  it("refuses a Traveller removed from the Trip after saving", async () => {
    await db.tripMember.deleteMany({ where: { tripId: TRIP_ID, userId: B } });
    session.userId = B;
    expect(await sendOutboxSnack(snackForm({ id: newClientId() }))).toEqual({ success: false, errors: { _: ["You're no longer on this Trip."] } });
  });

  it("waits, creating nothing, when the item's author isn't the signed-in user", async () => {
    const waiting = { success: false, errors: { _: ["Waiting for its author to sign in."] }, code: "wait-for-author" };
    const snack = snackForm({ id: newClientId(), photoId: newClientId(), score: 5 });
    const entry = journalForm({ id: newClientId(), photoId: newClientId() });
    const verdict = verdictForm(newClientId(), 4);

    session.userId = B;
    expect(await sendOutboxSnack(snack)).toEqual(waiting);
    expect(await sendOutboxJournal(entry)).toEqual(waiting);
    expect(await sendOutboxVerdict(verdict)).toEqual(waiting);
    session.userId = null;
    expect(await sendOutboxSnack(snack)).toEqual(waiting);
    expect(await counts()).toEqual({ snacks: 0, attachments: 0, verdicts: 0, entries: 0 });
  });

  it("a replay of my own Snack applies the edits made while it waited", async () => {
    const id = newClientId();
    const firstPhoto = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, photoId: firstPhoto, score: 8, comment: "Crunchy" }))).toEqual({ success: true });
    const old = await db.attachment.findUniqueOrThrow({ where: { id: firstPhoto } });

    const secondPhoto = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, photoId: secondPhoto, name: "Caramello Koala", where: "Woolies" }))).toEqual({ success: true });

    expect(await db.snack.findUniqueOrThrow({ where: { id } })).toMatchObject({ name: "Caramello Koala", where: "Woolies" });
    const photos = await db.attachment.findMany({ where: { tripId: TRIP_ID, targetType: "SNACK", targetId: id }, select: { id: true } });
    expect(photos).toEqual([{ id: secondPhoto }]);
    const swept = await db.deletedBlob.findMany({ where: { storageKey: { in: [old.storageKey!, old.smallKey!] } } });
    expect(swept).toHaveLength(2);
    expect(await db.snackVerdict.count({ where: { snackId: id } })).toBe(0);
  });

  it("a replay whose new photo landed before the reply was lost still drops the replaced one", async () => {
    const id = newClientId();
    const firstPhoto = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, photoId: firstPhoto }))).toEqual({ success: true });
    const secondPhoto = newClientId();
    const { createdAt } = await db.snack.findUniqueOrThrow({ where: { id } });
    await db.attachment.create({
      data: { id: secondPhoto, tripId: TRIP_ID, targetType: "SNACK", targetId: id, filename: "day.png", mime: "image/png", size: 7, url: `/api/attachments/${secondPhoto}`, uploadedById: A, storageKey: `trips/${TRIP_ID}/landed`, createdAt },
    });

    expect(await sendOutboxSnack(snackForm({ id, photoId: secondPhoto }))).toEqual({ success: true });
    const photos = await db.attachment.findMany({ where: { tripId: TRIP_ID, targetType: "SNACK", targetId: id }, select: { id: true } });
    expect(photos).toEqual([{ id: secondPhoto }]);
  });

  it("an online edit after a lost reply wins over the stale replay", async () => {
    const id = newClientId();
    const outboxPhoto = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, photoId: outboxPhoto, score: 8, comment: "Crunchy" }))).toEqual({ success: true });

    // Online: a rename, a replaced photo and a changed Verdict.
    await new Promise((r) => setTimeout(r, 5));
    await db.snack.update({ where: { id }, data: { name: "Renamed online" } });
    await db.$transaction([
      db.attachment.delete({ where: { id: outboxPhoto } }),
      db.attachment.create({
        data: { id: "online-photo", tripId: TRIP_ID, targetType: "SNACK", targetId: id, filename: "o.png", mime: "image/png", size: 7, url: "/api/attachments/online-photo", uploadedById: A, storageKey: `trips/${TRIP_ID}/online` },
      }),
    ]);
    await db.snackVerdict.update({ where: { snackId_authorId: { snackId: id, authorId: A } }, data: { score: 2, comment: "Changed my mind" } });

    const replay = snackForm({ id, photoId: newClientId(), name: "Stale name" });
    expect(await sendOutboxSnack(replay)).toEqual({ success: true });

    expect((await db.snack.findUniqueOrThrow({ where: { id } })).name).toBe("Renamed online");
    const photos = await db.attachment.findMany({ where: { tripId: TRIP_ID, targetType: "SNACK", targetId: id }, select: { id: true } });
    expect(photos).toEqual([{ id: "online-photo" }]);
    expect(await db.deletedBlob.count({ where: { storageKey: `trips/${TRIP_ID}/online` } })).toBe(0);
    expect(await db.snackVerdict.findUniqueOrThrow({ where: { snackId_authorId: { snackId: id, authorId: A } } })).toMatchObject({ score: 2, comment: "Changed my mind" });
  });

  it("a Verdict given online after a lost reply survives a replay that has none", async () => {
    const id = newClientId();
    expect(await sendOutboxSnack(snackForm({ id }))).toEqual({ success: true });
    await new Promise((r) => setTimeout(r, 5));
    await db.snackVerdict.create({ data: { snackId: id, authorId: A, score: 9, comment: "" } });

    expect(await sendOutboxSnack(snackForm({ id, name: "Stale name" }))).toEqual({ success: true });
    expect(await db.snackVerdict.count({ where: { snackId: id } })).toBe(1);
    expect((await db.snack.findUniqueOrThrow({ where: { id } })).name).toBe("Tim Tam");
  });

  it("a photo uploaded online after a lost reply survives a replay with another photo", async () => {
    const id = newClientId();
    expect(await sendOutboxSnack(snackForm({ id }))).toEqual({ success: true });
    await new Promise((r) => setTimeout(r, 5));
    await db.attachment.create({
      data: { id: "online-photo", tripId: TRIP_ID, targetType: "SNACK", targetId: id, filename: "o.png", mime: "image/png", size: 7, url: "/api/attachments/online-photo", uploadedById: A, storageKey: `trips/${TRIP_ID}/online` },
    });

    expect(await sendOutboxSnack(snackForm({ id, photoId: newClientId() }))).toEqual({ success: true });
    const photos = await db.attachment.findMany({ where: { tripId: TRIP_ID, targetType: "SNACK", targetId: id }, select: { id: true } });
    expect(photos).toEqual([{ id: "online-photo" }]);
    expect(await db.deletedBlob.count({ where: { storageKey: `trips/${TRIP_ID}/online` } })).toBe(0);
  });

  it("replays of my own Snack change its Verdict, one after another", async () => {
    const id = newClientId();
    expect(await sendOutboxSnack(snackForm({ id, score: 8, comment: "Crunchy" }))).toEqual({ success: true });
    expect(await sendOutboxSnack(snackForm({ id, score: 3, comment: "Stale" }))).toEqual({ success: true });
    expect(await sendOutboxSnack(snackForm({ id, score: 4, comment: "Stale", name: "Tim Tam Double" }))).toEqual({ success: true });
    const verdicts = await db.snackVerdict.findMany({ where: { snackId: id }, select: { authorId: true, score: true, comment: true } });
    expect(verdicts).toEqual([{ authorId: A, score: 4, comment: "Stale" }]);
    expect((await db.snack.findUniqueOrThrow({ where: { id } })).name).toBe("Tim Tam Double");
  });

  it("a replay of my own Snack keeps the photo another Traveller added meanwhile", async () => {
    const id = newClientId();
    expect(await sendOutboxSnack(snackForm({ id }))).toEqual({ success: true });
    const theirs = newClientId();
    await db.attachment.create({
      data: { id: theirs, tripId: TRIP_ID, targetType: "SNACK", targetId: id, filename: "b.png", mime: "image/png", size: 7, url: "", uploadedById: B, storageKey: `trips/${TRIP_ID}/b` },
    });

    expect(await sendOutboxSnack(snackForm({ id, photoId: newClientId() }))).toEqual({ success: true });
    const photos = await db.attachment.findMany({ where: { tripId: TRIP_ID, targetType: "SNACK", targetId: id }, select: { id: true } });
    expect(photos).toEqual([{ id: theirs }]);
  });

  it("a replay of my own Journal entry applies the caption and Keep off Shares made while it waited", async () => {
    const id = newClientId();
    const photoId = newClientId();
    expect(await sendOutboxJournal(journalForm({ id, photoId, caption: "Sunset" }))).toEqual({ success: true });
    const before = await counts();

    expect(await sendOutboxJournal(journalForm({ id, photoId, caption: "  Sunset over the bay  ", hidden: true }))).toEqual({ success: true });
    expect(await db.journalEntry.findUniqueOrThrow({ where: { id } })).toMatchObject({ body: "Sunset over the bay", hiddenFromShares: true });
    expect(await counts()).toEqual(before);
  });

  describe("an Unplanned Item", () => {
    const TITLE_MISSING = "Give it a name.";
    const TITLE_TOO_LONG = "Its name must be 140 characters or fewer.";
    const BAD_PLACE = "Its place didn’t come through. Discard it and add it again.";
    const BAD_STOP = "That Stop isn’t part of this Trip.";
    const NOT_ARRIVED = "That day hasn’t arrived yet.";
    const NOT_IN_TRIP = "That day isn’t part of this Trip.";
    const items = () => db.item.count({ where: { tripId: TRIP_ID } });

    it("a first send creates the Item with the phone's id, marked Unplanned and added by the sender", async () => {
      await addItem({ sortOrder: 7 });
      const stop = await db.stop.create({
        data: { tripId: TRIP_ID, name: "Bangkok", timezone: "Asia/Bangkok", arriveDate: "2026-11-01", departDate: "2026-11-10", sortOrder: 0 },
      });
      const id = newClientId();
      expect(await sendOutboxUnplanned(unplannedForm({ id, stopId: stop.id, place: PLACE }))).toEqual({ success: true });

      expect(await db.item.findUniqueOrThrow({ where: { id } })).toMatchObject({
        tripId: TRIP_ID,
        title: "Night market",
        unplanned: true,
        addedById: A,
        category: "SIGHTSEEING",
        date: DATE,
        stopId: stop.id,
        startTime: null,
        sortOrder: 8,
        address: "Soi 38, Sukhumvit",
        lat: 13.7215,
        lng: 100.5797,
        placeId: "ChIJsoi38",
        countryCode: "th",
      });
    });

    it("a first send with no place and no Stop creates an Item with neither", async () => {
      const id = newClientId();
      expect(await sendOutboxUnplanned(unplannedForm({ id, title: "  Street parade  " }))).toEqual({ success: true });
      expect(await db.item.findUniqueOrThrow({ where: { id } })).toMatchObject({
        title: "Street parade",
        stopId: null,
        sortOrder: 0,
        address: null,
        lat: null,
        lng: null,
        placeId: null,
        countryCode: null,
      });
    });

    it("the same send again creates nothing, changes nothing and is ok", async () => {
      const id = newClientId();
      const fd = () => unplannedForm({ id, place: PLACE });
      expect(await sendOutboxUnplanned(fd())).toEqual({ success: true });
      const before = await db.item.findUniqueOrThrow({ where: { id } });

      expect(await sendOutboxUnplanned(fd())).toEqual({ success: true });
      expect(await items()).toBe(1);
      expect(await db.item.findUniqueOrThrow({ where: { id } })).toEqual(before);
    });

    it("a repeat is ok ahead of every other refusal", async () => {
      const id = newClientId();
      expect(await sendOutboxUnplanned(unplannedForm({ id }))).toEqual({ success: true });
      const before = await db.item.findUniqueOrThrow({ where: { id } });
      await db.trip.update({ where: { id: TRIP_ID }, data: { startDate: "2026-11-06" } });

      expect(await sendOutboxUnplanned(unplannedForm({ id, title: "   ", stopId: "nope", place: { lat: "x" } }))).toEqual({ success: true });
      expect(await db.item.findUniqueOrThrow({ where: { id } })).toEqual(before);
    });

    it("refuses an id already used by another Trip's Item, someone else's or one with no author, leaving it alone", async () => {
      await db.trip.create({
        data: { id: OTHER_TRIP_ID, name: "IT Outbox 2", homeCurrency: "AUD", createdById: A, members: { create: [{ userId: A, role: "owner" }] } },
      });
      const taken = [
        await addItem({ tripId: OTHER_TRIP_ID, addedById: A }),
        await addItem({ addedById: B }),
        await addItem({ addedById: null }),
      ];
      for (const item of taken) {
        expect(await sendOutboxUnplanned(unplannedForm({ id: item.id }))).toEqual(refusal(REFUSED_ID));
        expect(await db.item.findUniqueOrThrow({ where: { id: item.id } })).toEqual(item);
      }
    });

    it("refuses an id not in the cuid() shape", async () => {
      expect(await sendOutboxUnplanned(unplannedForm({ id: "not-a-cuid" }))).toEqual(refusal(REFUSED_ID));
      expect(await items()).toBe(0);
    });

    it("waits, creating nothing, when the sender isn't the signed-in user", async () => {
      const waiting = { success: false, errors: { _: ["Waiting for its author to sign in."] }, code: "wait-for-author" };
      const fd = unplannedForm({ id: newClientId() });
      session.userId = B;
      expect(await sendOutboxUnplanned(fd)).toEqual(waiting);
      session.userId = null;
      expect(await sendOutboxUnplanned(fd)).toEqual(waiting);
      expect(await items()).toBe(0);
    });

    it("refuses a title of only spaces, and one over 140 characters", async () => {
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), title: "   " }))).toEqual(refusal(TITLE_MISSING));
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), title: "x".repeat(141) }))).toEqual(refusal(TITLE_TOO_LONG));
      expect(await items()).toBe(0);
    });

    it("refuses a day after the Trip's today", async () => {
      const today = new Date().toISOString().slice(0, 10);
      await db.trip.update({ where: { id: TRIP_ID }, data: { endDate: addDays(today, 30) } });
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), date: addDays(today, 2) }))).toEqual(refusal(NOT_ARRIVED));
      expect(await items()).toBe(0);
    });

    it("refuses a day outside the Trip, and any day on a Trip with no dates", async () => {
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), date: "2026-10-31" }))).toEqual(refusal(NOT_IN_TRIP));
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), date: "2026-11-11" }))).toEqual(refusal(NOT_IN_TRIP));
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), date: "someday" }))).toEqual(refusal(NOT_IN_TRIP));
      await db.trip.update({ where: { id: TRIP_ID }, data: { startDate: null, endDate: null } });
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId() }))).toEqual(refusal(NOT_IN_TRIP));
      expect(await items()).toBe(0);
    });

    it("refuses a Stop that isn't the Trip's, and one that is a Surprise for the sender", async () => {
      await db.trip.create({
        data: { id: OTHER_TRIP_ID, name: "IT Outbox 2", homeCurrency: "AUD", createdById: A, members: { create: [{ userId: A, role: "owner" }] } },
      });
      const elsewhere = await db.stop.create({ data: { tripId: OTHER_TRIP_ID, name: "Elsewhere", sortOrder: 0 } });
      const today = new Date().toISOString().slice(0, 10);
      const surprise = await db.stop.create({
        data: {
          tripId: TRIP_ID,
          name: "Secret beach",
          sortOrder: 0,
          surprisePlannerId: B,
          surpriseForIds: serializeSurpriseFor([A]),
          arriveDate: addDays(today, -1),
          departDate: addDays(today, 5),
          timezone: "UTC",
        },
      });

      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), stopId: elsewhere.id }))).toEqual(refusal(BAD_STOP));
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), stopId: "c" + "z".repeat(24) }))).toEqual(refusal(BAD_STOP));
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), stopId: surprise.id }))).toEqual(refusal(BAD_STOP));
      expect(await items()).toBe(0);

      session.userId = B;
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), stopId: surprise.id }))).toEqual({ success: true });
    });

    it("refuses a point with no place id, or one that isn't a number", async () => {
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), place: { lat: PLACE.lat, lng: PLACE.lng } }))).toEqual(refusal(BAD_PLACE));
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), place: { ...PLACE, lat: "north" } }))).toEqual(refusal(BAD_PLACE));
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), place: { ...PLACE, lng: "" } }))).toEqual(refusal(BAD_PLACE));
      expect(await items()).toBe(0);
    });

    it("refuses a place the Item form would refuse: a point off the globe, a blank number, a blank or overlong place id", async () => {
      for (const bad of [
        { lat: "999" },
        { lng: "-5000" },
        { lat: " " },
        { placeId: "   " },
        { placeId: "p".repeat(301) },
        { countryCode: "THA" },
      ]) {
        expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), place: { ...PLACE, ...bad } }))).toEqual(refusal(BAD_PLACE));
      }
      expect(await items()).toBe(0);
    });

    it("trims the place it keeps", async () => {
      const id = newClientId();
      const place = { address: "  Soi 38  ", lat: " 13.7215 ", lng: " 100.5797 ", placeId: " ChIJsoi38 ", countryCode: " TH " };
      expect(await sendOutboxUnplanned(unplannedForm({ id, place }))).toEqual({ success: true });
      expect(await db.item.findUniqueOrThrow({ where: { id } })).toMatchObject({
        address: "Soi 38",
        lat: 13.7215,
        lng: 100.5797,
        placeId: "ChIJsoi38",
        countryCode: "th",
      });
    });

    it("refuses a day that is not on the calendar, even between the Trip's dates", async () => {
      await db.trip.update({ where: { id: TRIP_ID }, data: { startDate: "2026-11-20", endDate: "2026-12-05" } });
      expect(await sendOutboxUnplanned(unplannedForm({ id: newClientId(), date: "2026-11-99" }))).toEqual(refusal(NOT_IN_TRIP));
      expect(await items()).toBe(0);
    });
  });
});
