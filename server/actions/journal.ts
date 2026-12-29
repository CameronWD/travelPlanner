"use server";

import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { canWriteJournal, JOURNAL_NOTE_MAX } from "@/lib/journal-window";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import {
  saveJournalEntrySchema,
  journalBodyExceedsLimit,
} from "@/lib/validations/journal";
import { type ActionResult, validationResult, fail, formFail } from "@/lib/action-result";
import { revalidateTrip } from "@/lib/revalidate";
import { scheduleBlobDeletion } from "@/lib/blob-retention";
import { attachmentBlobKeys } from "@/lib/attachment-blob-keys";
import { recordActivity } from "@/lib/activity-record";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type JournalActionResult = ActionResult;

export interface SaveJournalEntryOpts {
  /**
   * Set alongside the body — e.g. a "Keep off Share links" switch next to
   * the editor — so the Traveller doesn't need a second round trip. Omit to
   * leave `hiddenFromShares` untouched.
   */
  hiddenFromShares?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// `loadJournalWindow` deliberately does NOT live here (fix round 2,
// security): every export of a "use server" module like this one becomes a
// callable Server Action, and it does no access check of its own (it trusts
// already-access-checked callers — see this file's `saveJournalEntry`
// below). It now lives in lib/journal-window-loader.ts, a plain non-"use
// server" module, unreachable from the client — imported here (and by
// server/actions/attachments.ts, the Journal page) for internal use only.

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Set the caption on the current Traveller's journal entry for a specific
 * (tripId, date). The entry is made by uploading its photo (ADR 0081), so
 * with no entry there is nothing to caption.
 *
 * - Access-checked: user must be a member of the trip.
 * - Validates date (YYYY-MM-DD) and trims the body.
 * - Window-checked (spec K / ADR 0058): refused when the day hasn't arrived
 *   yet in the Trip's local "today", or for a date-less Trip.
 * - Length-checked (spec K): new or changed text over JOURNAL_NOTE_MAX (1500)
 *   chars is refused. A legacy entry already longer than that stays
 *   editable, but only by shortening — resaving it unchanged is exempt.
 * - Empty body clears the caption; the entry and its photo stay.
 * - Scoped to the current user so it can never touch another Traveller's
 *   entry (ARCH-DAT-6).
 */
export async function saveJournalEntry(
  tripId: string,
  date: string,
  body: string,
  opts?: SaveJournalEntryOpts,
): Promise<JournalActionResult> {
  const { user } = await requireTripAccess(tripId);

  const parsed = saveJournalEntrySchema.safeParse({ date, body });
  if (!parsed.success) {
    return validationResult(parsed.error);
  }
  const { date: validDate, body: trimmedBody } = parsed.data;

  const window = await loadJournalWindow(tripId);
  if (!canWriteJournal({ ...window, date: validDate })) {
    return fail({ date: ["The Journal isn't open for this day yet."] });
  }

  const where = { tripId_date_authorId: { tripId, date: validDate, authorId: user.id } };
  const existing = await db.journalEntry.findUnique({ where, select: { body: true } });
  if (!existing) {
    return formFail("Add your photo first.", "JOURNAL_NO_PHOTO");
  }

  if (journalBodyExceedsLimit(trimmedBody, existing.body)) {
    return fail({
      body: [`Journal entry must be ${JOURNAL_NOTE_MAX} characters or fewer`],
    });
  }

  await db.journalEntry.update({
    where,
    data: {
      body: trimmedBody,
      ...(opts?.hiddenFromShares !== undefined ? { hiddenFromShares: opts.hiddenFromShares } : {}),
    },
  });

  revalidateTrip(tripId, "journal");
  return { success: true };
}

/**
 * Delete the current Traveller's own journal entry for a specific
 * (tripId, date): its photo goes, and the entry and caption go with it
 * (the entry cascades from its photo, ADR 0081).
 *
 * - Access-checked: user must be a member of the trip.
 * - Scoped to `authorId: user.id` — a Traveller can only remove their own
 *   entry, never another Traveller's.
 */
export async function deleteJournalEntry(
  tripId: string,
  date: string,
): Promise<JournalActionResult> {
  const { user } = await requireTripAccess(tripId);

  const entry = await db.journalEntry.findUnique({
    where: { tripId_date_authorId: { tripId, date, authorId: user.id } },
    select: { photo: { select: { id: true, filename: true, storageKey: true, smallKey: true } } },
  });

  if (entry) {
    const { photo } = entry;
    await scheduleBlobDeletion(attachmentBlobKeys(photo)).catch(() => {});
    await db.attachment.delete({ where: { id: photo.id } });
    await recordActivity({
      tripId,
      verb: "DELETED",
      entityType: "ATTACHMENT",
      entityId: photo.id,
      entityLabel: photo.filename,
      changes: { excerpt: photo.filename },
      surpriseOf: null,
    });
  }

  revalidateTrip(tripId, "journal");
  return { success: true };
}

/**
 * Set (or clear) the current Traveller's "Keep off Share links" switch on
 * their own entry for a date (spec L / ADR 0051 amendment). Date- and
 * window-checked like `saveJournalEntry` (final review #10).
 */
export async function setJournalShareHidden(
  tripId: string,
  date: string,
  hidden: boolean,
): Promise<JournalActionResult> {
  const { user } = await requireTripAccess(tripId);

  const parsed = saveJournalEntrySchema.shape.date.safeParse(date);
  if (!parsed.success) {
    return fail({ date: [parsed.error.issues[0]?.message ?? "Invalid date"] });
  }
  const window = await loadJournalWindow(tripId);
  if (!canWriteJournal({ ...window, date: parsed.data })) {
    return fail({ date: ["The Journal isn't open for this day yet."] });
  }

  const { count } = await db.journalEntry.updateMany({
    where: { tripId, date, authorId: user.id },
    data: { hiddenFromShares: hidden },
  });
  if (count === 0) {
    return formFail("Add your photo first.", "JOURNAL_NO_PHOTO");
  }

  revalidateTrip(tripId, "journal");
  return { success: true };
}
