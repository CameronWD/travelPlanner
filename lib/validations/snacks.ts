import { z } from "zod";
import { isoDate } from "@/lib/validations/primitives";
import { SNACK_NAME_MAX, SNACK_WHERE_MAX, VERDICT_COMMENT_MAX } from "@/lib/snack-limits";

export { SNACK_NAME_MAX, SNACK_WHERE_MAX, VERDICT_COMMENT_MAX };

export const snackSchema = z.object({
  date: isoDate,
  name: z.string().trim().min(1).max(SNACK_NAME_MAX),
  where: z.string().trim().max(SNACK_WHERE_MAX),
  stopId: z.string().nullable(),
});

export const verdictSchema = z.object({
  score: z.number().int().min(1).max(10).nullable(),
  comment: z.string().trim().max(VERDICT_COMMENT_MAX),
});
