"use server";

import { db } from "@/lib/db";
import { requireUser } from "@/lib/guards";
import { isClientId } from "@/lib/outbox/client-id";
import type { SendResult } from "@/lib/outbox/types";
import { checkedSnackFields } from "@/lib/snack-fields";
import { verdictSchema } from "@/lib/validations/snacks";
import { type ActionFailure, validationResult } from "@/lib/action-result";
import { canWriteJournal, JOURNAL_NOTE_MAX } from "@/lib/journal-window";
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

const BAD_ID = "That didn't send. Discard it and add it again.";
const DAY_TAKEN = "You already have a photo for this day.";
const NOT_ON_TRIP = "You're no longer on this Trip.";
const SENT: SendResult = { ok: true };

const refuse = (message: string): SendResult => ({ ok: false, retry: false, message });
const refuseFailure = (failure: ActionFailure) => refuse(Object.values(failure.errors).flat()[0] ?? BAD_ID);

// requireTripAccess would notFound() a removed Traveller, which the phone reads as "no signal" and retries
// forever; a refusal shows "Couldn't send" instead. An expired session still throws, so it waits for sign-in.
async function travellerOn(tripId: string) {
  const user = await requireUser();
  const member = await db.tripMember.findFirst({
    where: { tripId, userId: user.id, trip: { deletedAt: null } },
    select: { userId: true },
  });
  return member ? user : null;
}

function text(fd: FormData, key: string): string {
  const value = fd.get(key);
  return typeof value === "string" ? value : "";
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

export async function sendOutboxSnack(fd: FormData): Promise<SendResult> {
  const tripId = text(fd, "tripId");
  const user = await travellerOn(tripId);
  if (!user) return refuse(NOT_ON_TRIP);
  const id = fd.get("id");
  const rawPhotoId = fd.get("photoId");
  const photoId = isClientId(rawPhotoId) ? rawPhotoId : null;
  if (!isClientId(id) || (rawPhotoId && !photoId)) return refuse(BAD_ID);

  const existing = await db.snack.findUnique({ where: { id }, select: { tripId: true, addedById: true } });
  if (existing && (existing.tripId !== tripId || existing.addedById !== user.id)) return refuse(BAD_ID);

  let verdict: { score: number; comment: string } | null = null;
  const score = text(fd, "score");
  if (score) {
    const parsed = verdictSchema.safeParse({ score: Number(score), comment: text(fd, "comment") });
    if (!parsed.success) return refuseFailure(validationResult(parsed.error));
    verdict = parsed.data;
  }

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
      const hasPhoto = existing && (await db.attachment.count({ where: { tripId, targetType: "SNACK", targetId: id } })) > 0;
      if (!hasPhoto) {
        const accepted = await acceptPhoto(fd, tripId, "Snack");
        if ("refusal" in accepted) return refuse(accepted.refusal);
        photo = accepted;
      }
    }
  }

  if (!existing) {
    const checked = await checkedSnackFields(tripId, {
      date: text(fd, "date"),
      name: text(fd, "name"),
      where: text(fd, "where"),
      stopId: text(fd, "stopId") || null,
    });
    if (checked.failure) return refuseFailure(checked.failure);
    await db.snack.create({ data: { id, tripId, ...checked.fields, addedById: user.id } });
  }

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
    });
    if (!created.success) throw new Error(created.error);
    if (photo.small) await saveSmallCopy({ attachmentId: created.id, storageKey: created.storageKey, small: photo.small, route });
  }

  if (verdict) {
    await db.snackVerdict.upsert({
      where: { snackId_authorId: { snackId: id, authorId: user.id } },
      create: { snackId: id, authorId: user.id, ...verdict },
      update: verdict,
    });
  }

  revalidateTrip(tripId, "journal", "snacks");
  return SENT;
}

export async function sendOutboxJournal(fd: FormData): Promise<SendResult> {
  const tripId = text(fd, "tripId");
  const user = await travellerOn(tripId);
  if (!user) return refuse(NOT_ON_TRIP);
  const id = fd.get("id");
  const photoId = fd.get("photoId");
  if (!isClientId(id) || !isClientId(photoId)) return refuse(BAD_ID);

  const ownEntry = (entry: { tripId: string; authorId: string }) => entry.tripId === tripId && entry.authorId === user.id;
  const route = "server/actions/outbox.ts#sendOutboxJournal";
  const existing = await db.journalEntry.findUnique({
    where: { id },
    select: { tripId: true, authorId: true, photo: { select: { id: true, storageKey: true, smallKey: true } } },
  });
  if (existing) {
    if (!ownEntry(existing)) return refuse(BAD_ID);
    await saveLateSmallCopy(fd, existing.photo, route);
    return SENT;
  }

  const date = text(fd, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return refuse("Missing or invalid date for a Journal photo.");
  const sameDay = await db.journalEntry.findUnique({
    where: { tripId_date_authorId: { tripId, date, authorId: user.id } },
    select: { id: true },
  });
  if (sameDay) return refuse(DAY_TAKEN);

  const caption = text(fd, "caption").trim();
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
      data: { id, tripId, date, authorId: user.id, photoId, body: caption, hiddenFromShares: text(fd, "hiddenFromShares") === "1" },
    });
  } catch (err) {
    if ((err as { code?: unknown }).code !== "P2002") throw err;
    // A concurrent send of this same entry may have won the race; its entry cascades from this photo, so keep it.
    const raced = await db.journalEntry.findUnique({ where: { id }, select: { tripId: true, authorId: true } });
    if (raced) return ownEntry(raced) ? SENT : refuse(BAD_ID);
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
  return SENT;
}

export async function sendOutboxVerdict(fd: FormData): Promise<SendResult> {
  const tripId = text(fd, "tripId");
  const user = await travellerOn(tripId);
  if (!user) return refuse(NOT_ON_TRIP);
  const result = await writeVerdict(tripId, text(fd, "snackId"), user.id, {
    score: Number(text(fd, "score")),
    comment: text(fd, "comment"),
  });
  return result.success ? SENT : refuseFailure(result);
}
