"use server";

import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { checkedSnackFields, type SnackInput } from "@/lib/snack-fields";
import { SNACK_GONE, writeVerdict } from "@/lib/verdict-write";
import { type ActionResult, ok, formFail } from "@/lib/action-result";
import { revalidateTrip } from "@/lib/revalidate";
import { scheduleBlobDeletion } from "@/lib/blob-retention";
import { attachmentBlobKeys } from "@/lib/attachment-blob-keys";

export type { SnackInput };

const GONE = SNACK_GONE;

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

  await db.$transaction(async (tx) => {
    const photos = await tx.attachment.findMany({
      where: { tripId, targetType: "SNACK", targetId: snackId },
      select: { id: true, storageKey: true, smallKey: true },
    });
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
  return writeVerdict(tripId, snackId, user.id, input);
}

export async function deleteVerdict(tripId: string, snackId: string): Promise<ActionResult> {
  const { user } = await requireTripAccess(tripId);
  await db.snackVerdict.deleteMany({ where: { snackId, authorId: user.id, snack: { tripId } } });
  revalidateTrip(tripId, "snacks");
  return ok();
}
