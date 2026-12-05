import { z } from "zod";
import { isoDate } from "@/lib/validations/primitives";

export const SNACK_NAME_MAX = 60;
export const SNACK_WHERE_MAX = 60;
export const VERDICT_COMMENT_MAX = 200;

export const snackSchema = z.object({
  date: isoDate,
  name: z.string().trim().min(1).max(SNACK_NAME_MAX),
  where: z.string().trim().max(SNACK_WHERE_MAX),
  stopId: z.string().nullable(),
});

export const verdictSchema = z.object({
  score: z.number().int().min(1).max(10),
  comment: z.string().trim().max(VERDICT_COMMENT_MAX),
});
