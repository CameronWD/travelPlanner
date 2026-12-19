/**
 * AI assistant seam: the shared Anthropic client and model config. The
 * Booking import's call lives in lib/booking-import/extract.ts.
 *
 * The module is env-gated: the SDK is lazy-imported inside each function so
 * this module is safe to import unconditionally (no build-time SDK dependency
 * when the package is absent / the key is not configured).
 */

import "server-only";
import type { ReviewKind } from "@/lib/review/types";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export function isAiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Default model for every AI call (spec 2026-10-14 Booking import). */
export const DEFAULT_AI_MODEL = "claude-haiku-5-5";

/**
 * The one place the model is chosen. Set AI_MODEL in Vercel to override it
 * (e.g. "claude-sonnet-5-5"); it takes effect on the next deploy. Every request
 * here is valid unchanged on Haiku 5.5, Sonnet 5.5 and Opus 5.5: effort only,
 * no sampling parameters, no explicit thinking. Prices: lib/ai-pricing.ts.
 */
export function aiModel(): string {
  return process.env.AI_MODEL || DEFAULT_AI_MODEL;
}

/** Spec 2026-10-17 R11: a Standard Review runs Claude Sonnet 5, a Deep Review Claude Opus 5. */
const DEFAULT_REVIEW_MODELS: Readonly<Record<ReviewKind, string>> = {
  STANDARD: "claude-sonnet-5",
  DEEP: "claude-opus-5",
};

/**
 * The model a Review of this kind runs on (R11: "models are settings").
 * REVIEW_MODEL_STANDARD and REVIEW_MODEL_DEEP override the defaults; an
 * empty value counts as unset, like AI_MODEL. Read once, when the Review
 * starts, and stored on its row, so a run and its AiUsage name the same model.
 * Independent of AI_MODEL, which stays the Booking import's choice.
 */
export function reviewModel(kind: ReviewKind): string {
  const override = kind === "DEEP" ? process.env.REVIEW_MODEL_DEEP : process.env.REVIEW_MODEL_STANDARD;
  return override || DEFAULT_REVIEW_MODELS[kind];
}

// ---------------------------------------------------------------------------
// Shared SDK helper
// ---------------------------------------------------------------------------

/**
 * Lazy-imports the SDK and returns a configured client. Never called when
 * ANTHROPIC_API_KEY is absent.
 */
export async function anthropicClient() {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  return new Anthropic();
}

export async function zodOutputFormatHelper() {
  const { zodOutputFormat } = await import("@anthropic-ai/sdk/helpers/zod");
  return zodOutputFormat;
}
