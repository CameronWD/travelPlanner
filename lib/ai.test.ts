/** Tests for lib/ai.ts */

import { describe, it, expect, afterEach } from "vitest";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setEnv(key: string | undefined, model?: string) {
  if (key === undefined) {
    delete process.env.ANTHROPIC_API_KEY;
  } else {
    process.env.ANTHROPIC_API_KEY = key;
  }
  if (model === undefined) {
    delete process.env.AI_MODEL;
  } else {
    process.env.AI_MODEL = model;
  }
}

// ---------------------------------------------------------------------------
// isAiConfigured
// ---------------------------------------------------------------------------

describe("isAiConfigured", () => {
  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  it("returns false when ANTHROPIC_API_KEY is not set", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { isAiConfigured } = await import("@/lib/ai");
    expect(isAiConfigured()).toBe(false);
  });

  it("returns true when ANTHROPIC_API_KEY is set", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-test-key";
    const { isAiConfigured } = await import("@/lib/ai");
    expect(isAiConfigured()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// aiModel
// ---------------------------------------------------------------------------

describe("aiModel", () => {
  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.AI_MODEL;
  });

  it("uses default model claude-haiku-5-5 when AI_MODEL is not set", async () => {
    setEnv("sk-test-key", undefined);
    const { aiModel, DEFAULT_AI_MODEL } = await import("@/lib/ai");
    expect(DEFAULT_AI_MODEL).toBe("claude-haiku-5-5");
    expect(aiModel()).toBe("claude-haiku-5-5");
  });

  it("treats an empty AI_MODEL as unset", async () => {
    setEnv("sk-test-key", "");
    const { aiModel } = await import("@/lib/ai");
    expect(aiModel()).toBe("claude-haiku-5-5");
  });

  it("uses AI_MODEL override when set", async () => {
    setEnv("sk-test-key", "claude-sonnet-4-6");
    const { aiModel } = await import("@/lib/ai");
    expect(aiModel()).toBe("claude-sonnet-4-6");
  });
});

// ---------------------------------------------------------------------------
// reviewModel (spec 2026-10-17 R11)
// ---------------------------------------------------------------------------

describe("reviewModel", () => {
  const savedAiModel = process.env.AI_MODEL;
  afterEach(() => {
    delete process.env.REVIEW_MODEL_STANDARD;
    delete process.env.REVIEW_MODEL_DEEP;
    // Restored even when an expectation fails mid-test.
    if (savedAiModel === undefined) delete process.env.AI_MODEL;
    else process.env.AI_MODEL = savedAiModel;
  });

  it("runs a Standard Review on Claude Sonnet 5 and a Deep Review on Claude Opus 5 by default", async () => {
    const { reviewModel } = await import("@/lib/ai");
    expect(reviewModel("STANDARD")).toBe("claude-sonnet-5");
    expect(reviewModel("DEEP")).toBe("claude-opus-5");
  });

  it("reads each kind's own setting, and treats an empty one as unset", async () => {
    process.env.REVIEW_MODEL_STANDARD = "claude-sonnet-5-5";
    process.env.REVIEW_MODEL_DEEP = "";
    const { reviewModel } = await import("@/lib/ai");
    expect(reviewModel("STANDARD")).toBe("claude-sonnet-5-5");
    expect(reviewModel("DEEP")).toBe("claude-opus-5");
  });

  it("never follows AI_MODEL, which is the Booking import's setting", async () => {
    process.env.AI_MODEL = "claude-haiku-5-5";
    const { reviewModel } = await import("@/lib/ai");
    expect(reviewModel("STANDARD")).toBe("claude-sonnet-5");
  });
});
