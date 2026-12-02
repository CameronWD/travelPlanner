// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { shareUrl } from "./share-url";

describe("shareUrl", () => {
  it("is the absolute readable /share/<slug>-<code> URL in the browser", () => {
    expect(shareUrl("Christmas in Europe", "7hq2mx9kwp4d")).toBe(
      `${window.location.origin}/share/christmas-in-europe-7hq2mx9kwp4d`,
    );
  });

  it("keeps a legacy UUID address as it was", () => {
    const uuid = "123e4567-e89b-12d3-a456-426614174000";
    expect(shareUrl("Christmas in Europe", uuid)).toBe(`${window.location.origin}/share/${uuid}`);
  });
});
