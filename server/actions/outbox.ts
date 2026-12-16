"use server";

import { db } from "@/lib/db";
import { signedInUser } from "@/lib/guards";
import type { SessionUser } from "@/lib/auth/auth";
import { isClientId } from "@/lib/outbox/client-id";
import { WAIT_FOR_AUTHOR } from "@/lib/outbox/types";
import { checkedSnackFields } from "@/lib/snack-fields";
import { verdictSchema } from "@/lib/validations/snacks";
import { type ActionFailure, type ActionResult, formFail, ok, validationResult } from "@/lib/action-result";
import { canWriteJournal, JOURNAL_NOTE_MAX, journalBodyExceedsLimit } from "@/lib/journal-window";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import { generateKey, validateUpload } from "@/lib/storage";
import { checkQuota } from "@/lib/storage-quota";
import { createAttachmentFromFile } from "@/lib/attachment-create";
import { acceptSmallCopy, saveSmallCopy } from "@/lib/small-copy";
import { scheduleBlobDeletion } from "@/lib/blob-retention";
import { recordActivity } from "@/lib/activity-record";
import { attachmentName } from "@/lib/attachment-name";
import { revalidateTrip } from "@/lib/revalidate";
import { writeVerdict } from "@/lib/verdict-write";
import { attachmentBlobKeys } from "@/lib/attachment-blob-keys";
import { recordPlanActivity } from "@/lib/activity-guard";
import { entityLabel } from "@/lib/activity";
import { isSurprisedBy, SURPRISE_SELECT } from "@/lib/surprise";
import { tripTodayISO } from "@/lib/trip-today";
import { isoDate, placeId } from "@/lib/validations/primitives";
import { z } from "zod";

const BAD_ID = "That didn't send. Discard it and add it again.";
const DAY_TAKEN = "You already have a photo for this day.";
const NOT_ON_TRIP = "You're no longer on this Trip.";
const ITEM_TITLE_MAX = 140;

const refuse = (message: string) => formFail(message);
const refuseFailure = (failure: ActionFailure) => refuse(Object.values(failure.errors).flat()[0] ?? BAD_ID);

// requireUser would redirect, and a redirect from a Server Action navigates the page to sign-in, even
// from a background drain. With nobody signed in, or someone else, the item waits for its author instead.
// requireTripAccess would notFound() a removed Traveller, which the phone reads as "no signal" and retries
// forever; a refusal shows "Couldn't send" instead.
async function sender(fd: FormData): Promise<{ user: SessionUser } | { refusal: ActionFailure }> {
  const user = await signedInUser();
  if (!user || user.id !== text(fd, "userId")) return { refusal: formFail("Waiting for its author to sign in.", WAIT_FOR_AUTHOR) };
  const member = await db.tripMember.findFirst({
    where: { tripId: text(fd, "tripId"), userId: user.id, trip: { deletedAt: null } },
    select: { userId: true },
  });
  return member ? { user } : { refusal: refuse(NOT_ON_TRIP) };
}

function text(fd: FormData, key: string): string {
  const value = fd.get(key);
  return typeof value === "string" ? value : "";
}

// Skipped is sent as a flag with no score; an item queued before it existed has only a score.
function formScore(fd: FormData): number | null {
  return text(fd, "skipped") === "1" ? null : Number(text(fd, "score"));
}

type AcceptedPhoto = { refusal: string } | { file: File; small: Buffer | null };

async function acceptPhoto(fd: FormData, tripId: string, kind: "Snack" | "Journal"): Promise<AcceptedPhoto> {
  const file = fd.get("file");
  if (!(file instanceof File)) return { refusal: "No file provided." };
  if (!file.type.startsWith("image/")) return { refusal: `A ${kind} photo must be an image.` };
  const validation = validateUpload({ mime: file.type, size: file.size });
  if (!validation.ok) return { refusal: validation.error };
  const small = await acceptSmallCopy(fd.get("small"));
  const quota = await checkQuota({ tripId, size: file.size + (small?.length ?? 0) });
  if (!quota.ok) return { refusal: quota.error };
  return { file, small };
}

type StoredPhoto = "foreign" | null | { storageKey: string; smallKey: string | null; filename: string };

async function storedPhoto(
  photoId: string,
  own: { tripId: string; userId: string; targetType: "SNACK" | "JOURNAL"; targetId: string },
): Promise<StoredPhoto> {
  const row = await db.attachment.findUnique({
    where: { id: photoId },
    select: { tripId: true, targetType: true, targetId: true, uploadedById: true, filename: true, storageKey: true, smallKey: true },
  });
  if (!row) return null;
  const ours = row.tripId === own.tripId && row.targetType === own.targetType && row.targetId === own.targetId && row.uploadedById === own.userId;
  if (!ours) return "foreign";
  if (row.storageKey) return { storageKey: row.storageKey, smallKey: row.smallKey, filename: row.filename };
  // No storageKey: an earlier send died between the row and its blob landing. Clear it so this send starts the photo again.
  await db.$transaction(async (tx) => {
    await tx.attachment.delete({ where: { id: photoId } });
    await scheduleBlobDeletion([generateKey({ trip: own.tripId }, photoId, row.filename)], tx);
  });
  return null;
}

async function saveLateSmallCopy(fd: FormData, photo: { id: string; storageKey: string | null; smallKey: string | null }, route: string) {
  if (!photo.storageKey || photo.smallKey) return;
  const small = await acceptSmallCopy(fd.get("small"));
  if (small) await saveSmallCopy({ attachmentId: photo.id, storageKey: photo.storageKey, small, route });
}

// A Traveller who changed the Snack online after the first send landed (its reply lost) wins: the replay
// is stale, and applying it would undo their edits or delete the photo they chose.
async function changedOnline(snackId: string, userId: string, snack: { createdAt: Date; updatedAt: Date }) {
  if (snack.updatedAt.getTime() !== snack.createdAt.getTime()) return true;
  const [verdicts, photos] = await Promise.all([
    db.snackVerdict.count({ where: { snackId, authorId: userId, updatedAt: { gt: snack.createdAt } } }),
    db.attachment.count({ where: { targetType: "SNACK", targetId: snackId, uploadedById: userId, createdAt: { gt: snack.createdAt } } }),
  ]);
  return verdicts + photos > 0;
}

async function removeReplacedPhotos(tripId: string, snackId: string, userId: string, keep: string) {
  await db.$transaction(async (tx) => {
    const replaced = await tx.attachment.findMany({
      where: { tripId, targetType: "SNACK", targetId: snackId, uploadedById: userId, id: { not: keep } },
      select: { id: true, storageKey: true, smallKey: true },
    });
    if (replaced.length === 0) return;
    await scheduleBlobDeletion(replaced.flatMap(attachmentBlobKeys), tx);
    await tx.attachment.deleteMany({ where: { id: { in: replaced.map((p) => p.id) } } });
  });
}

export async function sendOutboxSnack(fd: FormData): Promise<ActionResult> {
  const tripId = text(fd, "tripId");
  const who = await sender(fd);
  if ("refusal" in who) return who.refusal;
  const { user } = who;
  const id = fd.get("id");
  const rawPhotoId = fd.get("photoId");
  const photoId = isClientId(rawPhotoId) ? rawPhotoId : null;
  if (!isClientId(id) || (rawPhotoId && !photoId)) return refuse(BAD_ID);

  const existing = await db.snack.findUnique({
    where: { id },
    select: { tripId: true, addedById: true, date: true, stopId: true, createdAt: true, updatedAt: true },
  });
  if (existing && (existing.tripId !== tripId || existing.addedById !== user.id)) return refuse(BAD_ID);
  if (existing && (await changedOnline(id, user.id, existing))) return ok();
  // Everything the Outbox writes for this Snack carries its creation time, so an online change shows as a later one.
  const stamp = existing?.createdAt ?? new Date();

  let verdict: { score: number | null; comment: string } | null = null;
  if (text(fd, "score") || text(fd, "skipped") === "1") {
    const parsed = verdictSchema.safeParse({ score: formScore(fd), comment: text(fd, "comment") });
    if (!parsed.success) return refuseFailure(validationResult(parsed.error));
    verdict = parsed.data;
  }

  const checked = await checkedSnackFields(
    tripId,
    { date: text(fd, "date"), name: text(fd, "name"), where: text(fd, "where"), stopId: text(fd, "stopId") || null },
    existing ?? undefined,
  );
  if (checked.failure) return refuseFailure(checked.failure);

  const route = "server/actions/outbox.ts#sendOutboxSnack";
  let photo: { file: File; small: Buffer | null } | null = null;
  let landed: { id: string; storageKey: string; smallKey: string | null } | null = null;
  if (photoId) {
    const stored = await storedPhoto(photoId, { tripId, userId: user.id, targetType: "SNACK", targetId: id });
    if (stored === "foreign") return refuse(BAD_ID);
    if (stored) {
      landed = { id: photoId, ...stored };
    } else {
      // A Snack has one photo: if another Traveller added one while this send was failing, theirs stands.
      const othersPhoto =
        existing &&
        (await db.attachment.count({ where: { tripId, targetType: "SNACK", targetId: id, uploadedById: { not: user.id } } })) > 0;
      if (!othersPhoto) {
        const accepted = await acceptPhoto(fd, tripId, "Snack");
        if ("refusal" in accepted) return refuse(accepted.refusal);
        photo = accepted;
      }
    }
  }

  if (existing) await db.snack.update({ where: { id }, data: { ...checked.fields, updatedAt: stamp } });
  else await db.snack.create({ data: { id, tripId, ...checked.fields, addedById: user.id, createdAt: stamp, updatedAt: stamp } });

  if (landed) await saveLateSmallCopy(fd, landed, route);
  if (photo && photoId) {
    const created = await createAttachmentFromFile({
      id: photoId,
      tripId,
      targetType: "SNACK",
      targetId: id,
      file: photo.file,
      userId: user.id,
      route,
      createdAt: stamp,
    });
    if (!created.success) throw new Error(created.error);
    if (photo.small) await saveSmallCopy({ attachmentId: created.id, storageKey: created.storageKey, small: photo.small, route });
  }
  if (existing && photoId && (landed || photo)) await removeReplacedPhotos(tripId, id, user.id, photoId);

  if (verdict) {
    await db.snackVerdict.upsert({
      where: { snackId_authorId: { snackId: id, authorId: user.id } },
      create: { snackId: id, authorId: user.id, ...verdict, createdAt: stamp, updatedAt: stamp },
      update: { ...verdict, updatedAt: stamp },
    });
  } else if (existing) {
    await db.snackVerdict.deleteMany({ where: { snackId: id, authorId: user.id } });
  }

  revalidateTrip(tripId, "journal", "snacks");
  return ok();
}

const coordinate = (limit: number) => z.string().trim().min(1).transform(Number).pipe(z.number().min(-limit).max(limit));

const unplannedPlaceSchema = z.object({
  address: z.string().trim().transform((address) => address || null),
  lat: coordinate(90),
  lng: coordinate(180),
  placeId,
  countryCode: z
    .string()
    .trim()
    .regex(/^([a-zA-Z]{2})?$/)
    .transform((code) => code.toLowerCase() || null),
});

type UnplannedPlace = z.infer<typeof unplannedPlaceSchema>;

function unplannedPlace(fd: FormData): UnplannedPlace | null | "bad" {
  if (!text(fd, "lat") && !text(fd, "lng") && !text(fd, "placeId")) return null;
  const parsed = unplannedPlaceSchema.safeParse(Object.fromEntries(["address", "lat", "lng", "placeId", "countryCode"].map((key) => [key, text(fd, key)])));
  return parsed.success ? parsed.data : "bad";
}

async function unplannedDayRefusal(tripId: string, date: string): Promise<string | null> {
  const trip = await db.trip.findUniqueOrThrow({
    where: { id: tripId },
    select: {
      startDate: true,
      endDate: true,
      homeTimezone: true,
      stops: { orderBy: { sortOrder: "asc" }, select: { id: true, sortOrder: true, arriveDate: true, departDate: true, timezone: true } },
    },
  });
  const outside = !trip.startDate || !isoDate.safeParse(date).success || date < trip.startDate || date > (trip.endDate ?? trip.startDate);
  if (outside) return "That day isn’t part of this Trip.";
  if (date > tripTodayISO(trip.stops, trip.homeTimezone)) return "That day hasn’t arrived yet.";
  return null;
}

async function unplannedStopRefusal(tripId: string, stopId: string, userId: string): Promise<string | null> {
  const stop = await db.stop.findUnique({ where: { id: stopId }, select: { tripId: true, departDate: true, timezone: true, ...SURPRISE_SELECT } });
  // A Surprise Stop is refused as if it were not there, as requireOutsideSurprise refuses createItem.
  const hidden = stop && isSurprisedBy(stop, { endDate: stop.departDate, timezone: stop.timezone }, userId, new Date());
  return !stop || stop.tripId !== tripId || hidden ? "That Stop isn’t part of this Trip." : null;
}

export async function sendOutboxUnplanned(fd: FormData): Promise<ActionResult> {
  const tripId = text(fd, "tripId");
  const who = await sender(fd);
  if ("refusal" in who) return who.refusal;
  const { user } = who;
  const id = fd.get("id");
  if (!isClientId(id)) return refuse(BAD_ID);

  const existing = await db.item.findUnique({ where: { id }, select: { tripId: true, addedById: true } });
  if (existing) return existing.tripId === tripId && existing.addedById === user.id ? ok() : refuse(BAD_ID);

  const title = text(fd, "title").trim();
  if (!title) return refuse("Give it a name.");
  if (title.length > ITEM_TITLE_MAX) return refuse(`Its name must be ${ITEM_TITLE_MAX} characters or fewer.`);
  const place = unplannedPlace(fd);
  if (place === "bad") return refuse("Its place didn’t come through. Discard it and add it again.");
  const date = text(fd, "date");
  const dayRefusal = await unplannedDayRefusal(tripId, date);
  if (dayRefusal) return refuse(dayRefusal);
  const stopId = text(fd, "stopId") || null;
  const stopRefusal = stopId && (await unplannedStopRefusal(tripId, stopId, user.id));
  if (stopRefusal) return refuse(stopRefusal);

  const highest = await db.item.findFirst({ where: { tripId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const created = await db.item.create({
    data: {
      id,
      tripId,
      stopId,
      title,
      category: "SIGHTSEEING",
      date,
      unplanned: true,
      addedById: user.id,
      sortOrder: (highest?.sortOrder ?? -1) + 1,
      ...place,
    },
  });

  await recordPlanActivity({ tripId, verb: "CREATED", entityType: "ITEM", entityId: created.id, entityLabel: entityLabel("ITEM", created) });
  revalidateTrip(tripId, "plan");
  return ok();
}

export async function sendOutboxJournal(fd: FormData): Promise<ActionResult> {
  const tripId = text(fd, "tripId");
  const who = await sender(fd);
  if ("refusal" in who) return who.refusal;
  const { user } = who;
  const id = fd.get("id");
  const photoId = fd.get("photoId");
  if (!isClientId(id) || !isClientId(photoId)) return refuse(BAD_ID);

  const ownEntry = (entry: { tripId: string; authorId: string }) => entry.tripId === tripId && entry.authorId === user.id;
  const route = "server/actions/outbox.ts#sendOutboxJournal";
  const existing = await db.journalEntry.findUnique({
    where: { id },
    select: { tripId: true, authorId: true, body: true, photo: { select: { id: true, storageKey: true, smallKey: true } } },
  });
  const caption = text(fd, "caption").trim();
  const hiddenFromShares = text(fd, "hiddenFromShares") === "1";
  if (existing) {
    if (!ownEntry(existing)) return refuse(BAD_ID);
    await saveLateSmallCopy(fd, existing.photo, route);
    await db.journalEntry.update({
      where: { id },
      data: { hiddenFromShares, ...(journalBodyExceedsLimit(caption, existing.body) ? {} : { body: caption }) },
    });
    revalidateTrip(tripId, "journal");
    return ok();
  }

  const date = text(fd, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return refuse("Missing or invalid date for a Journal photo.");
  const sameDay = await db.journalEntry.findUnique({
    where: { tripId_date_authorId: { tripId, date, authorId: user.id } },
    select: { id: true },
  });
  if (sameDay) return refuse(DAY_TAKEN);

  if (caption.length > JOURNAL_NOTE_MAX) return refuse(`Journal entry must be ${JOURNAL_NOTE_MAX} characters or fewer`);

  const window = await loadJournalWindow(tripId);
  if (!canWriteJournal({ ...window, date })) return refuse("The Journal isn't open for this day yet.");

  const stored = await storedPhoto(photoId, { tripId, userId: user.id, targetType: "JOURNAL", targetId: date });
  if (stored === "foreign") return refuse(BAD_ID);
  let photo: { filename: string; storageKey: string; small: Buffer | null; createdHere: boolean };
  if (stored) {
    const small = stored.smallKey ? null : await acceptSmallCopy(fd.get("small"));
    photo = { filename: stored.filename, storageKey: stored.storageKey, small, createdHere: false };
  } else {
    const accepted = await acceptPhoto(fd, tripId, "Journal");
    if ("refusal" in accepted) return refuse(accepted.refusal);
    const created = await createAttachmentFromFile({
      id: photoId,
      tripId,
      targetType: "JOURNAL",
      targetId: date,
      file: accepted.file,
      userId: user.id,
      route,
    });
    if (!created.success) throw new Error(created.error);
    photo = { filename: accepted.file.name, storageKey: created.storageKey, small: accepted.small, createdHere: true };
  }

  try {
    await db.journalEntry.create({
      data: { id, tripId, date, authorId: user.id, photoId, body: caption, hiddenFromShares },
    });
  } catch (err) {
    if ((err as { code?: unknown }).code !== "P2002") throw err;
    // A concurrent send of this same entry may have won the race; its entry cascades from this photo, so keep it.
    const raced = await db.journalEntry.findUnique({ where: { id }, select: { tripId: true, authorId: true } });
    if (raced) return ownEntry(raced) ? ok() : refuse(BAD_ID);
    if (photo.createdHere) {
      await db.$transaction(async (tx) => {
        await tx.attachment.delete({ where: { id: photoId } });
        await scheduleBlobDeletion([photo.storageKey], tx);
      });
    }
    return refuse(DAY_TAKEN);
  }

  if (photo.small) await saveSmallCopy({ attachmentId: photoId, storageKey: photo.storageKey, small: photo.small, route });

  const label = attachmentName({ filename: photo.filename, title: null });
  await recordActivity({
    tripId,
    verb: "CREATED",
    entityType: "ATTACHMENT",
    entityId: photoId,
    entityLabel: label,
    changes: { excerpt: label },
  });
  revalidateTrip(tripId, "journal");
  return ok();
}

export async function sendOutboxVerdict(fd: FormData): Promise<ActionResult> {
  const tripId = text(fd, "tripId");
  const who = await sender(fd);
  if ("refusal" in who) return who.refusal;
  const result = await writeVerdict(tripId, text(fd, "snackId"), who.user.id, {
    score: formScore(fd),
    comment: text(fd, "comment"),
  });
  return result.success ? ok() : refuseFailure(result);
}
