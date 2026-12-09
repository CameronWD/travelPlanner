import { db } from "@/lib/db";
import { verdictSchema } from "@/lib/validations/snacks";
import { type ActionResult, ok, formFail, validationResult } from "@/lib/action-result";
import { revalidateTrip } from "@/lib/revalidate";

export const SNACK_GONE = "That snack is gone.";

export async function writeVerdict(
  tripId: string,
  snackId: string,
  authorId: string,
  input: { score: number | null; comment: string },
): Promise<ActionResult> {
  const parsed = verdictSchema.safeParse(input);
  if (!parsed.success) return validationResult(parsed.error);
  const snack = await db.snack.findFirst({ where: { id: snackId, tripId }, select: { id: true } });
  if (!snack) return formFail(SNACK_GONE);

  const { score, comment } = parsed.data;
  await db.snackVerdict.upsert({
    where: { snackId_authorId: { snackId, authorId } },
    create: { snackId, authorId, score, comment },
    update: { score, comment },
  });
  revalidateTrip(tripId, "snacks");
  return ok();
}
