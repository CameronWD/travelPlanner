import { afterEach, describe, expect, it, vi } from "vitest";
import { cache } from "react";
import { requestCache } from "./request-cache";

vi.mock("react", async (orig) => {
  const { requestCache } = await import("./request-cache");
  return { ...(await orig<typeof import("react")>()), cache: requestCache.cache };
});

afterEach(() => requestCache.reset());

describe("requestCache", () => {
  it("runs a cached function once for the same args", () => {
    const fn = vi.fn((id: string) => `a:${id}`);
    const cached = cache(fn);
    expect(cached("t1")).toBe("a:t1");
    expect(cached("t1")).toBe("a:t1");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("runs again for different args", () => {
    const fn = vi.fn((id: string) => id);
    const cached = cache(fn);
    cached("t1");
    cached("t2");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("keeps two functions with identical args apart", () => {
    const a = vi.fn((id: string) => `a:${id}`);
    const b = vi.fn((id: string) => `b:${id}`);
    const cachedA = cache(a);
    const cachedB = cache(b);
    expect(cachedA("t1")).toBe("a:t1");
    expect(cachedB("t1")).toBe("b:t1");
    expect(cachedA("t1")).toBe("a:t1");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("keys a missing trailing argument, undefined and null apart", () => {
    const fn = vi.fn((id: string, fork?: string | null) => `${id}:${fork}`);
    const cached = cache(fn);
    cached("t");
    cached("t", undefined);
    cached("t", null);
    cached("t");
    cached("t", undefined);
    cached("t", null);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("keys objects by identity, not by content", () => {
    const fn = vi.fn((o: { id: string }) => o.id);
    const cached = cache(fn);
    const a = { id: "t" };
    const b = { id: "t" };
    cached(a);
    cached(b);
    expect(fn).toHaveBeenCalledTimes(2);
    cached(a);
    cached(b);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("runs again after reset", () => {
    const fn = vi.fn((id: string) => id);
    const cached = cache(fn);
    cached("t1");
    requestCache.reset();
    cached("t1");
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
