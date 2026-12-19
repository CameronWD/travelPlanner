/**
 * AI assistant seam: the shared Anthropic client and model config. The
 * Booking import's call lives in lib/booking-import/extract.ts.
 *
 * The module is env-gated: the SDK is lazy-imported inside each function so
 * this module is safe to import unconditionally (no build-time SDK dependency
 * when the package is absent / the key is not configured).
 */

import "server-only";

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
