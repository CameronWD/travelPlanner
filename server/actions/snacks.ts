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
  stopId: string | null;
}

const GONE = "That snack is gone.";

async function checkedSnackFields(tripId: string, input: SnackInput) {
  const parsed = snackSchema.safeParse(input);
  if (!parsed.success) return { failure: validationResult(parsed.error) };
  const { date, name, where, stopId } = parsed.data;

  const window = await loadJournalWindow(tripId);
  if (!canWriteJournal({ ...window, date })) {
    return { failure: fail({ date: ["Snacks open on the day."] }) };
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
  db.snack.findFirst({ where: { id: snackId, tripId }, select: { id: true } });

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
  if (!(await snackInTrip(tripId, snackId))) return formFail(GONE);
  const checked = await checkedSnackFields(tripId, input);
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
  if (photos.length) {
    await scheduleBlobDeletion(photos.flatMap(attachmentBlobKeys)).catch(() => {});
    await db.attachment.deleteMany({ where: { id: { in: photos.map((p) => p.id) } } });
  }
  await db.snack.delete({ where: { id: snackId } });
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
