import { describe, it, expect } from "vitest";
import { smallPhotoUrl } from "./attachment-url";

describe("smallPhotoUrl", () => {
  it("adds the size param to a bare url", () => {
    expect(smallPhotoUrl("/api/attachments/p1")).toBe("/api/attachments/p1?size=sm");
  });

  it("adds it after an existing query", () => {
    expect(smallPhotoUrl("/api/attachments/p1?v=2")).toBe("/api/attachments/p1?v=2&size=sm");
  });
});
