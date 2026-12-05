"use server";

import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTripAccess, requireRowAccess, type RowKind } from "@/lib/guards";
import { requireGlobeAccess } from "@/lib/globe";
import { getStorage, generateKey, validateUpload } from "@/lib/storage";
import { scheduleBlobDeletion } from "@/lib/blob-retention";
import { attachmentBlobKeys } from "@/lib/attachment-blob-keys";
import { isWebpBytes } from "@/lib/cover-save";
import { targetTypeSchema } from "@/lib/enums";
import { recordActivity } from "@/lib/activity-record";
import { requireOutsideSurprise, type SurpriseRoot } from "@/lib/surprise-guard";
import { withSurpriseStamp } from "@/lib/surprise-stamp";
import { reportError } from "@/lib/error-sink";
import { canWriteJournal } from "@/lib/journal-window";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import { createAttachmentFromFile } from "@/lib/attachment-create";
import { checkQuota } from "@/lib/storage-quota";
import { type ActionResult, formFail } from "@/lib/action-result";
import { revalidateTrip, revalidateGlobe } from "@/lib/revalidate";
import type { MoveTarget } from "@/lib/attachment-move";
import { attachmentName, normalizeAttachmentTitle } from "@/lib/attachment-name";
import { copyAttachment } from "@/lib/attachment-copy";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type AttachmentActionResult = ActionResult<{ id?: string }>;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Locate an attachment and verify the current user has access to it.
 * Branches on globe-scoped (globeId set) vs trip-scoped (tripId set); a
 * trip-scoped file also refuses a viewer surprised by what it is on
 * (CONTEXT.md Surprise). Returns the attachment (with the live Surprise it is
 * inside) or throws notFound().
 */
async function requireAttachmentAccess(id: string): Promise<{
  attachment: NonNullable<Awaited<ReturnType<typeof findAttachmentForAccess>>>;
  userId: string;
  surpriseOf: SurpriseRoot | null;
}> {
  const attachment = await findAttachmentForAccess(id);
  if (!attachment) {
    notFound();
  }
  if (attachment.globeId) {
    const { user, globe } = await requireGlobeAccess();
    if (globe.id !== attachment.globeId) {
      notFound();
    }
    return { attachment, userId: user.id, surpriseOf: null };
  }
  const { user } = await requireTripAccess(attachment.tripId!);
  const surpriseOf = await requireOutsideSurprise(user.id, { target: attachment });
  return { attachment, userId: user.id, surpriseOf };
}

/**
 * ARCH-TEN-9: targetType → RowKind for the four kinds requireRowAccess
 * covers. JOURNAL (a date) and other target types keep their existing
 * requireOutsideSurprise handling below — requireRowAccess has no row for
 * them.
 */
function kindFor(targetType: "STOP" | "ITEM" | "TRANSPORT" | "ACCOMMODATION"): RowKind {
  switch (targetType) {
    case "STOP":
      return "stop";
    case "ITEM":
      return "item";
    case "TRANSPORT":
      return "transport";
    case "ACCOMMODATION":
      return "accommodation";
  }
}

function findAttachmentForAccess(id: string) {
  return db.attachment.findUnique({
    where: { id },
    select: {
      id: true,
      tripId: true,
      globeId: true,
      storageKey: true,
      smallKey: true,
      filename: true,
      title: true,
      mime: true,
      size: true,
      url: true,
      targetType: true,
      targetId: true,
      uploadedById: true,
      createdAt: true,
    },
  });
}

// `createAttachmentFromFile` deliberately does NOT live here (fix round 2,
// security): every export of a "use server" module like this one becomes a
// callable Server Action, and it does no access check of its own — it
// takes a caller-chosen tripId/targetType/targetId/userId and trusts
// already-access-checked callers (`uploadAttachment` below,
// `server/actions/item-photo.ts` `setItemPhoto`) to have derived those
// values legitimately. It now lives in lib/attachment-create.ts, a plain
// non-"use server" module, unreachable from the client.

const MAX_JOURNAL_SMALL_BYTES = 200_000;

async function acceptJournalSmall(entry: unknown): Promise<Buffer | null> {
  if (!(entry instanceof File)) return null;
  if (entry.type !== "image/webp" || entry.size <= 0 || entry.size > MAX_JOURNAL_SMALL_BYTES) return null;
  const bytes = Buffer.from(await entry.arrayBuffer());
  return isWebpBytes(bytes) ? bytes : null;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Upload a file and attach it to a trip or globe entity.
 *
 * FormData fields:
 *   - file        File   (required)
 *   - tripId      string (required for trip-scoped uploads)
 *   - globeId     string (required for globe-scoped uploads; mutually exclusive with tripId)
 *   - targetType  TargetType (required)
 *   - targetId    string (optional)
 *   - title       string (optional, trimmed; blank means none)
 *   - small       File   (optional, JOURNAL and SNACK only: the ~480px WebP copy, spec 2026-12-02 D5)
 *
 * Access-checked: the current user must be a member of the trip (trip path) or
 * own the globe (globe path).
 * Validates: MIME type + file size before writing to storage.
 */
export async function uploadAttachment(
  formData: FormData,
): Promise<AttachmentActionResult> {
  const tripId = formData.get("tripId");
  const globeId = formData.get("globeId");
  const targetTypeRaw = formData.get("targetType");
  const targetId = formData.get("targetId");
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return formFail("No file provided.");
  }

  // Parse targetType
  const parsedTargetType = targetTypeSchema.safeParse(targetTypeRaw);
  if (!parsedTargetType.success) {
    return formFail("Invalid targetType.");
  }
  const targetType = parsedTargetType.data;

  // ---------------------------------------------------------------------------
  // Globe-scoped path
  // ---------------------------------------------------------------------------
  if (typeof globeId === "string" && globeId) {
    // Access check — must own the globe. Hoisted above validateUpload/
    // assertQuota/arrayBuffer() so an attacker who isn't even allowed to
    // touch this globe can't make us spend time validating or buffering
    // their file first (fix round, access-before-buffering).
    const { user, globe } = await requireGlobeAccess();
    if (globe.id !== globeId) {
      return formFail("Globe access denied.");
    }

    const titleResult = normalizeAttachmentTitle(formData.get("title"));
    if (!titleResult.ok) return formFail(titleResult.error);
    const title = titleResult.title;

    // Validate the upload (mime + size)
    const validation = validateUpload({ mime: file.type, size: file.size });
    if (!validation.ok) {
      return formFail(validation.error);
    }

    // Quota (spec 2026-10-02 §B): a globe-scoped upload counts only toward
    // the global cap — it has no tripId to charge against.
    const quota = await checkQuota({ tripId: null, size: file.size });
    if (!quota.ok) return formFail(quota.error);

    // Read file bytes from the FormData File object.
    const bytes = Buffer.from(await file.arrayBuffer());

    const attachment = await db.attachment.create({
      data: {
        globeId,
        targetType,
        targetId: typeof targetId === "string" && targetId ? targetId : null,
        filename: file.name,
        title,
        mime: file.type,
        size: file.size,
        url: "",
        uploadedById: user.id,
      },
    });

    const storageKey = generateKey({ globe: globeId }, attachment.id, file.name);
    try {
      await getStorage().save(storageKey, bytes, file.type);
    } catch (err) {
      // Blob write failed: remove the placeholder row so no orphan Attachment
      // (empty url, no storageKey) is left behind, and schedule the partially-
      // written blob for retention/sweep (ARCH-DAT-3) — in the SAME
      // transaction (I3, fix round 1). The DeletedBlob record is the only
      // pointer to that partial blob: if the row-delete and the schedule ran
      // as two separate statements, a process crash between them would leave
      // the row gone and no record of the blob anywhere — a leak invisible
      // even to the sweep. If the retention insert itself fails, the whole
      // cleanup transaction rolls back (C2, final fix wave) — the placeholder
      // row survives rather than vanishing with no record of its blob — and
      // the `.catch` below logs it. Either way the failure reported to the
      // Traveller is the original blob write, not this cleanup.
      await db
        .$transaction(async (tx) => {
          await tx.attachment.delete({ where: { id: attachment.id } });
          await scheduleBlobDeletion([storageKey], tx);
        })
        .catch((cleanupErr) =>
          console.error("uploadAttachment: orphan-row cleanup failed", cleanupErr),
        );
      // I2 (fix round 1): reported AFTER cleanup, not before. reportError
      // can run a full notifyAdmins round-trip (2.5s per admin device, two
      // DB queries) — putting it ahead of the cleanup meant a function that
      // hit its time limit in that window left the orphan Attachment row
      // (the cleanup's entire purpose) behind permanently.
      await reportError(err, {
        route: "server/actions/attachments.ts#uploadAttachment",
        source: "server",
      });
      return formFail("Couldn't upload the file. Nothing was saved. Try again.");
    }

    const publicUrl = `/api/attachments/${attachment.id}`;
    await db.attachment.update({
      where: { id: attachment.id },
      data: { url: publicUrl, storageKey },
    });

    revalidateGlobe();
    return { success: true, id: attachment.id };
  }

  // ---------------------------------------------------------------------------
  // Trip-scoped path
  // ---------------------------------------------------------------------------
  if (typeof tripId !== "string" || !tripId) {
    return formFail("Missing tripId.");
  }

  // Access check — must be a trip member. Hoisted above validateUpload/
  // assertQuota/arrayBuffer() (fix round, access-before-buffering).
  const { user } = await requireTripAccess(tripId);
  const uploadTargetId = typeof targetId === "string" && targetId ? targetId : null;
  // ARCH-TEN-9: a STOP/ITEM/TRANSPORT/ACCOMMODATION target's own Trip must
  // match this upload's tripId — requireRowAccess also runs the same
  // Surprise check internally (surpriseRefFor), so this covers both.
  // JOURNAL (a date) and other target types keep the plain Surprise check.
  if (uploadTargetId && (targetType === "STOP" || targetType === "ITEM" || targetType === "TRANSPORT" || targetType === "ACCOMMODATION")) {
    const { row } = await requireRowAccess(kindFor(targetType), uploadTargetId);
    if (row.tripId !== tripId) notFound();
  } else {
    await requireOutsideSurprise(user.id, { target: { targetType, targetId: uploadTargetId } });
  }

  const titleResult = normalizeAttachmentTitle(formData.get("title"));
  if (!titleResult.ok) return formFail(titleResult.error);
  const title = titleResult.title;

  // Validate the upload (mime + size)
  const validation = validateUpload({ mime: file.type, size: file.size });
  if (!validation.ok) {
    return formFail(validation.error);
  }

  const small = targetType === "JOURNAL" || targetType === "SNACK" ? await acceptJournalSmall(formData.get("small")) : null;

  // Quota (spec 2026-10-02 §B): charged against this Trip, and the global cap.
  const quota = await checkQuota({ tripId, size: file.size + (small?.length ?? 0) });
  if (!quota.ok) return formFail(quota.error);

  // Journal photos (spec K / ADR 0058, ADR 0081): window-checked, one entry
  // per author per date, and the entry is its photo. A second upload replaces
  // the entry's photo only when the caller confirms via `replace=1`. The old
  // photo is deleted only after the new one has fully landed (blob written,
  // row updated): deleting it up front would mean a failed `storage.save`
  // destroys the Traveller's photo while the replacement never persists
  // (fix round 1, Important finding).
  let journal: {
    date: string;
    entry: { id: string; photo: { id: string; storageKey: string | null; smallKey: string | null } } | null;
    small: Buffer | null;
  } | null = null;
  if (targetType === "JOURNAL") {
    // A Journal photo is a photo (final review #11): refuse any other
    // otherwise-allowed upload type (PDF etc.) here, server-side.
    if (!file.type.startsWith("image/")) {
      return formFail("A Journal photo must be an image.");
    }
    const date = typeof targetId === "string" ? targetId : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return formFail("Missing or invalid date for a Journal photo.");
    }

    const window = await loadJournalWindow(tripId);
    if (!canWriteJournal({ ...window, date })) {
      return formFail("The Journal isn't open for this day yet.");
    }

    const entry = await db.journalEntry.findUnique({
      where: { tripId_date_authorId: { tripId, date, authorId: user.id } },
      select: { id: true, photo: { select: { id: true, storageKey: true, smallKey: true } } },
    });
    if (entry && formData.get("replace") !== "1") {
      return formFail("You already have a photo for this day.", "JOURNAL_PHOTO_EXISTS");
    }
    journal = { date, entry, small };
  }

  // A Snack has one photo, any Traveller's to replace. The earlier photo is
  // deleted only after the new one has landed, as for a Journal photo.
  let snackPhotos: Array<{ id: string; storageKey: string | null; smallKey: string | null }> = [];
  if (targetType === "SNACK") {
    if (!file.type.startsWith("image/")) {
      return formFail("A Snack photo must be an image.");
    }
    const snack = await db.snack.findFirst({ where: { id: uploadTargetId ?? "", tripId }, select: { id: true } });
    if (!snack) return formFail("That snack is gone.");
    snackPhotos = await db.attachment.findMany({
      where: { tripId, targetType: "SNACK", targetId: snack.id },
      select: { id: true, storageKey: true, smallKey: true },
    });
  }

  // Create-and-persist the row + blob (factored out so setItemPhoto can
  // reuse it — see createAttachmentFromFile above).
  const created = await createAttachmentFromFile({
    tripId,
    targetType,
    targetId: typeof targetId === "string" && targetId ? targetId : null,
    file,
    title,
    userId: user.id,
    route: "server/actions/attachments.ts#uploadAttachment",
  });
  if (!created.success) {
    return formFail(created.error);
  }

  if (journal?.entry) {
    const { entry } = journal;
    // Repoint before deleting: the entry cascades from its photo, so deleting
    // the old one first would take the caption with it.
    await db.$transaction(async (tx) => {
      await tx.journalEntry.update({ where: { id: entry.id }, data: { photoId: created.id } });
      await scheduleBlobDeletion(attachmentBlobKeys(entry.photo), tx);
      await tx.attachment.delete({ where: { id: entry.photo.id } });
    });
  } else if (journal) {
    const { date } = journal;
    try {
      await db.journalEntry.create({
        data: { tripId, date, body: "", authorId: user.id, hiddenFromShares: false, photoId: created.id },
      });
    } catch (err) {
      if ((err as { code?: unknown }).code !== "P2002") throw err;
      // A double-tap: the other upload made the entry first. Drop this photo
      // so it isn't left in Files with no entry.
      await db.$transaction(async (tx) => {
        await tx.attachment.delete({ where: { id: created.id } });
        await scheduleBlobDeletion([created.storageKey], tx);
      });
      return formFail("You already have a photo for this day.", "JOURNAL_PHOTO_EXISTS");
    }
  }

  if (snackPhotos.length > 0) {
    await db.$transaction(async (tx) => {
      await scheduleBlobDeletion(snackPhotos.flatMap(attachmentBlobKeys), tx);
      await tx.attachment.deleteMany({ where: { id: { in: snackPhotos.map((p) => p.id) } } });
    });
  }

  // After the photo has fully landed, so the cleanup above only ever has the
  // main blob to cover. The small copy is best-effort: without it the share
  // page serves the photo itself.
  if (small) {
    const smallKey = `${created.storageKey}-sm`;
    try {
      await getStorage().save(smallKey, small, "image/webp");
      await db.attachment.update({ where: { id: created.id }, data: { smallKey } });
    } catch (err) {
      await scheduleBlobDeletion([smallKey]);
      await reportError(err, { route: "server/actions/attachments.ts#uploadAttachment", source: "server" });
    }
  }

  if (targetType === "SNACK") {
    revalidateTrip(tripId, "journal", "snacks");
    return { success: true, id: created.id };
  }

  await recordActivity({
    tripId,
    verb: "CREATED",
    entityType: "ATTACHMENT",
    entityId: created.id,
    entityLabel: attachmentName({ filename: file.name, title }),
    changes: { excerpt: attachmentName({ filename: file.name, title }) },
  });

  revalidateTrip(tripId, "journal");
  return { success: true, id: created.id };
}

/**
 * Delete an attachment (schedules the blob for retention + database row).
 *
 * Access-checked: requireAttachmentAccess branches on globe vs trip scope.
 * The blob is not destroyed here — ARCH-DAT-3: a nightly pg_dump can outlive
 * it, so deletion is deferred via scheduleBlobDeletion (lib/blob-retention.ts)
 * and applied later by `npm run sweep:blobs`. scheduleBlobDeletion never
 * throws, so it never blocks row cleanup.
 */
export async function deleteAttachment(
  id: string,
): Promise<AttachmentActionResult> {
  const { attachment, userId, surpriseOf } = await requireAttachmentAccess(id);

  // A Journal photo belongs to its author (spec K: per-author, per-date) —
  // membership alone doesn't let a co-Traveller remove it (final review #7).
  if (attachment.targetType === "JOURNAL" && attachment.uploadedById !== userId) {
    return formFail("You can only remove your own Journal photo.");
  }

  await scheduleBlobDeletion(attachmentBlobKeys(attachment)).catch(() => {});

  await db.attachment.delete({ where: { id } });

  if (attachment.targetType === "SNACK" && attachment.tripId) {
    revalidateTrip(attachment.tripId, "journal", "snacks");
    return { success: true };
  }

  if (attachment.globeId) {
    // Globe-scoped: no trip activity log; revalidate the globe page.
    revalidateGlobe();
  } else {
    const tripId = attachment.tripId!;
    await recordActivity({
      tripId,
      verb: "DELETED",
      entityType: "ATTACHMENT",
      entityId: id,
      entityLabel: attachment.filename,
      changes: { excerpt: attachment.filename },
      surpriseOf,
    });
    revalidateTrip(tripId, "journal");
  }

  return { success: true };
}

/**
 * Give a file a title (CONTEXT.md "Attachment"; spec 2026-10-02 §C) — the
 * name it is shown by wherever it is listed. Empty clears it.
 */
export async function setAttachmentTitle(
  id: string,
  title: string,
): Promise<ActionResult> {
  const { attachment } = await requireAttachmentAccess(id);
  const normalized = normalizeAttachmentTitle(title);
  if (!normalized.ok) return formFail(normalized.error);
  await db.attachment.update({ where: { id }, data: { title: normalized.title } });
  if (attachment.tripId) revalidateTrip(attachment.tripId, "journal");
  else revalidateGlobe();
  return { success: true };
}

const SNACK_PHOTO_STAYS = "Snack photos stay with their snack.";

const MOVE_KINDS = { STOP: "stop", TRANSPORT: "transport", ACCOMMODATION: "accommodation", ITEM: "item" } as const;

export async function moveAttachment(id: string, target: MoveTarget): Promise<ActionResult> {
  const { attachment } = await requireAttachmentAccess(id);
  if (!attachment.tripId) return formFail("Only a trip's files can be moved.");
  if (attachment.targetType === "JOURNAL") return formFail("Journal photos stay with their day.");
  if (attachment.targetType === "SNACK") return formFail(SNACK_PHOTO_STAYS);
  const photoOf = await db.item.findFirst({ where: { photoAttachmentId: id } });
  if (photoOf) return formFail("Remove it as the photo first.");
  if (target.type === "TRIP") {
    await db.attachment.update({ where: { id }, data: { targetType: "TRIP", targetId: null } });
  } else {
    const kind = Object.hasOwn(MOVE_KINDS, target.type) ? MOVE_KINDS[target.type] : null;
    if (!kind || typeof target.id !== "string") return formFail("That isn't on this trip.");
    const { row, surpriseOf } = await requireRowAccess(kind, target.id, { realPlanOnly: true });
    if (row.tripId !== attachment.tripId) return formFail("That isn't on this trip.");
    // Its earlier lines (e.g. the Trip-level upload) were stamped with no Surprise; they would still name it.
    const stamp = surpriseOf && { tripId: attachment.tripId, entityIds: [id], root: surpriseOf };
    await withSurpriseStamp(stamp, (c) => c.attachment.update({ where: { id }, data: { targetType: target.type, targetId: target.id } }));
  }
  revalidateTrip(attachment.tripId, "plan", "journal");
  return { success: true };
}

type FileAttachmentResult = ActionResult<{ tripId: string; attachmentIds: string[] }>;

const MAX_FILE_TARGETS = 6;

export async function fileAttachment(
  id: string,
  targets: MoveTarget[],
  title?: string,
): Promise<FileAttachmentResult> {
  const { attachment, userId } = await requireAttachmentAccess(id);
  const fail = (error: string): FileAttachmentResult => formFail(error);
  if (!attachment.tripId) return fail("Only a trip's files can be moved.");
  const tripId = attachment.tripId;
  if (attachment.targetType === "JOURNAL") return fail("Journal photos stay with their day.");
  if (attachment.targetType === "SNACK") return fail(SNACK_PHOTO_STAYS);
  const photoOf = await db.item.findFirst({ where: { photoAttachmentId: id } });
  if (photoOf) return fail("Remove it as the photo first.");

  if (targets.length === 0) return fail("Say what to attach it to.");
  if (targets.length > MAX_FILE_TARGETS) return fail("That's too many at once.");

  let finalTitle = attachment.title;
  if (title !== undefined) {
    const normalized = normalizeAttachmentTitle(title);
    if (!normalized.ok) return fail(normalized.error);
    finalTitle = normalized.title;
  }

  const seen = new Set<string>();
  const places: Array<{ targetType: "TRIP" | keyof typeof MOVE_KINDS; targetId: string | null }> = [];
  for (const target of targets) {
    const place =
      target.type === "TRIP"
        ? { targetType: "TRIP" as const, targetId: null }
        : { targetType: target.type, targetId: target.id };
    const key = `${place.targetType}:${place.targetId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push(place);
  }

  // Every target is checked before the first write, so a bad one leaves the file where it was.
  let firstSurprise: SurpriseRoot | null = null;
  for (const place of places) {
    if (place.targetType === "TRIP") continue;
    const kind = Object.hasOwn(MOVE_KINDS, place.targetType) ? MOVE_KINDS[place.targetType] : null;
    if (!kind || typeof place.targetId !== "string") return fail("That isn't on this trip.");
    const { row, surpriseOf } = await requireRowAccess(kind, place.targetId, { realPlanOnly: true });
    if (row.tripId !== tripId) return fail("That isn't on this trip.");
    if (place === places[0]) firstSurprise = surpriseOf;
  }

  const copies = places.length - 1;
  if (copies > 0) {
    const quota = await checkQuota({ tripId, size: attachment.size * copies });
    if (!quota.ok) return fail(quota.error);
  }

  const [first, ...rest] = places;
  const stamp = firstSurprise && { tripId, entityIds: [id], root: firstSurprise };
  await withSurpriseStamp(stamp, (c) =>
    c.attachment.update({
      where: { id },
      data: { ...first, ...(title !== undefined ? { title: finalTitle } : {}) },
    }),
  );
  const filed: Array<{ id: string; verb: "UPDATED" | "CREATED"; place: (typeof places)[number] }> = [
    { id, verb: "UPDATED", place: first },
  ];

  let copyFailed = false;
  for (const place of rest) {
    try {
      const copyId = await copyAttachment({
        tripId,
        source: attachment,
        targetType: place.targetType,
        targetId: place.targetId,
        title: finalTitle,
        userId,
      });
      filed.push({ id: copyId, verb: "CREATED", place });
    } catch (err) {
      await reportError(err, { route: "server/actions/attachments.ts#fileAttachment", source: "server" });
      copyFailed = true;
      break;
    }
  }

  const label = attachmentName({ filename: attachment.filename, title: finalTitle });
  for (const f of filed) {
    const surpriseOf = await requireOutsideSurprise(userId, { target: f.place });
    await recordActivity({
      tripId,
      verb: f.verb,
      entityType: "ATTACHMENT",
      entityId: f.id,
      entityLabel: label,
      changes: { excerpt: label },
      surpriseOf,
    });
  }

  revalidateTrip(tripId, "plan", "journal");
  if (copyFailed) return fail(`Attached to the first ${filed.length} of ${places.length}. To finish, name the first one again, then the ones still missing.`);
  return { success: true, tripId, attachmentIds: filed.map((f) => f.id) };
}
