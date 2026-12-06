"use server";

import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { canWriteJournal } from "@/lib/journal-window";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import { REAL_PLAN } from "@/lib/plan-scope";
import { stopsCovering } from "@/lib/snacks";
import { snackSchema, verdictSchema } from "@/lib/validations/snacks";
import { type ActionResult, ok, fail, formFail, validationResult } from "@/lib/action-result";
import { revalidateTrip } from "@/lib/revalidate";
import { scheduleBlobDeletion } from "@/lib/blob-retention";
import { attachmentBlobKeys } from "@/lib/attachment-blob-keys";

export interface SnackInput {
  date: string;
  name: string;
  where: string;
  stopId?: string | null;
}

interface StoredSnack {
  date: string;
  stopId: string | null;
}

const GONE = "That snack is gone.";

async function checkedSnackFields(tripId: string, input: SnackInput, stored?: StoredSnack) {
  const parsed = snackSchema.safeParse({ ...input, stopId: input.stopId ?? null });
  if (!parsed.success) return { failure: validationResult(parsed.error) };
  const { date, name, where, stopId } = parsed.data;
  const keptStored = stored?.date === date ? stored : null;

  // A rename must not be blocked by a day the Trip has since moved away from.
  if (!keptStored) {
    const window = await loadJournalWindow(tripId);
    if (!canWriteJournal({ ...window, date })) {
      return { failure: fail({ date: ["Snacks open on the day."] }) };
    }
  }

  // No stopId at all means the form could not show the Stop (a Surprise hides it).
  if (input.stopId === undefined && keptStored) {
    return { fields: { date, name, where, stopId: keptStored.stopId } };
  }

  let keptStopId: string | null = null;
  if (stopId) {
    const stops = await db.stop.findMany({
      where: { tripId, ...REAL_PLAN, arriveDate: { not: null } },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, arriveDate: true, departDate: true, sortOrder: true },
    });
    const covering = stopsCovering(date, stops);
    if (covering.length > 1 && covering.some((s) => s.id === stopId)) keptStopId = stopId;
  }
  return { fields: { date, name, where, stopId: keptStopId } };
}

const snackInTrip = (tripId: string, snackId: string) =>
  db.snack.findFirst({ where: { id: snackId, tripId }, select: { id: true, date: true, stopId: true } });

export async function createSnack(tripId: string, input: SnackInput): Promise<ActionResult<{ id: string }>> {
  const { user } = await requireTripAccess(tripId);
  const checked = await checkedSnackFields(tripId, input);
  if (checked.failure) return checked.failure;

  const snack = await db.snack.create({
    data: { tripId, ...checked.fields, addedById: user.id },
    select: { id: true },
  });
  revalidateTrip(tripId, "snacks");
  return ok({ id: snack.id });
}

export async function updateSnack(tripId: string, snackId: string, input: SnackInput): Promise<ActionResult> {
  await requireTripAccess(tripId);
  const stored = await snackInTrip(tripId, snackId);
  if (!stored) return formFail(GONE);
  const checked = await checkedSnackFields(tripId, input, stored);
  if (checked.failure) return checked.failure;

  await db.snack.update({ where: { id: snackId }, data: checked.fields });
  revalidateTrip(tripId, "snacks");
  return ok();
}

export async function deleteSnack(tripId: string, snackId: string): Promise<ActionResult> {
  await requireTripAccess(tripId);
  if (!(await snackInTrip(tripId, snackId))) return formFail(GONE);

  const photos = await db.attachment.findMany({
    where: { tripId, targetType: "SNACK", targetId: snackId },
    select: { id: true, storageKey: true, smallKey: true },
  });
  await db.$transaction(async (tx) => {
    if (photos.length) {
      await scheduleBlobDeletion(photos.flatMap(attachmentBlobKeys), tx);
      await tx.attachment.deleteMany({ where: { id: { in: photos.map((p) => p.id) } } });
    }
    await tx.snack.delete({ where: { id: snackId } });
  });
  revalidateTrip(tripId, "snacks");
  return ok();
}

export async function saveVerdict(
  tripId: string,
  snackId: string,
  input: { score: number; comment: string },
): Promise<ActionResult> {
  const { user } = await requireTripAccess(tripId);
  const parsed = verdictSchema.safeParse(input);
  if (!parsed.success) return validationResult(parsed.error);
  if (!(await snackInTrip(tripId, snackId))) return formFail(GONE);

  const { score, comment } = parsed.data;
  await db.snackVerdict.upsert({
    where: { snackId_authorId: { snackId, authorId: user.id } },
    create: { snackId, authorId: user.id, score, comment },
    update: { score, comment },
  });
  revalidateTrip(tripId, "snacks");
  return ok();
}

export async function deleteVerdict(tripId: string, snackId: string): Promise<ActionResult> {
  const { user } = await requireTripAccess(tripId);
  await db.snackVerdict.deleteMany({ where: { snackId, authorId: user.id, snack: { tripId } } });
  revalidateTrip(tripId, "snacks");
  return ok();
}
