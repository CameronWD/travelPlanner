import { describe, it, expect } from "vitest";
import { presignWindow } from "./presign-window";

describe("presignWindow", () => {
  it("signs at the start of the UTC day and stays valid for two days", () => {
    const w = presignWindow(new Date("2026-12-06T14:23:45.678Z"));
    expect(w.signingDate.toISOString()).toBe("2026-12-06T00:00:00.000Z");
    expect(w.expiresIn).toBe(172800);
    expect(w.redirectCacheControl).toBe(`private, max-age=${9 * 3600 + 36 * 60 + 15}`);
  });

  it("exposes the seconds to the next UTC midnight, the same number as the redirect's max-age", () => {
    const w = presignWindow(new Date("2026-12-06T14:23:45.678Z"));
    expect(w.maxAgeSeconds).toBe(9 * 3600 + 36 * 60 + 15);
    expect(w.redirectCacheControl).toBe(`private, max-age=${w.maxAgeSeconds}`);
    expect(presignWindow(new Date("2026-12-06T23:59:59.900Z")).maxAgeSeconds).toBe(1);
  });

  it("never caches the redirect for less than a second", () => {
    expect(presignWindow(new Date("2026-12-06T23:59:59.900Z")).redirectCacheControl).toBe(
      "private, max-age=1",
    );
  });

  it("gives the same window all day", () => {
    expect(presignWindow(new Date("2026-12-06T00:00:00.000Z")).signingDate).toEqual(
      presignWindow(new Date("2026-12-06T23:59:00.000Z")).signingDate,
    );
  });
});
