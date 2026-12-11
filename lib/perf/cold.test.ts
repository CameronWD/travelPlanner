import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coldOn, markCold, resetColdForTests, takeColdTiming, withColdTiming } from "./cold";

beforeEach(() => {
  vi.stubEnv("PERF_COLD", "");
  vi.stubEnv("VERCEL_ENV", "");
  resetColdForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("cold marks", () => {
  it("are off by default", () => {
    expect(coldOn()).toBe(false);
    markCold("a");
    expect(takeColdTiming()).toBeNull();
    const h = async () => new Response("x");
    expect(withColdTiming(h)).toBe(h);
  });

  it("are on with PERF_COLD=1", () => {
    vi.stubEnv("PERF_COLD", "1");
    expect(coldOn()).toBe(true);
  });

  it("are on in a preview", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(coldOn()).toBe(true);
  });

  it("are off in production even with PERF_COLD=1", () => {
    vi.stubEnv("PERF_COLD", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(coldOn()).toBe(false);
    markCold("a");
    expect(takeColdTiming()).toBeNull();
  });

  it("report one Server-Timing entry per mark, once", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    markCold("register");
    markCold("auth-module");
    const value = takeColdTiming();
    expect(value).toMatch(
      /^register;dur=\d+\.\d;desc="cpu \d+\.\d", auth-module;dur=\d+\.\d;desc="cpu \d+\.\d"$/,
    );
    expect(takeColdTiming()).toBeNull();
  });

  it("log only under PERF_COLD=1", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubEnv("VERCEL_ENV", "preview");
    markCold("a");
    expect(log).not.toHaveBeenCalled();
    vi.stubEnv("PERF_COLD", "1");
    markCold("b");
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatch(/^\[cold\] b \d+(\.\d+)? \d+(\.\d+)?$/);
  });

  it("withColdTiming sets the header on the first response only, keeping status and headers", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const wrapped = withColdTiming(
      async () => new Response(null, { status: 302, headers: { Location: "/x" } }),
    );
    const first = await wrapped();
    expect(first.status).toBe(302);
    expect(first.headers.get("Location")).toBe("/x");
    expect(first.headers.get("Server-Timing")).toContain("handler-start");
    expect(first.headers.get("Server-Timing")).toContain("handler-end");
    const second = await wrapped();
    expect(second.headers.get("Server-Timing")).toBeNull();
    expect(second.status).toBe(302);
  });
});
