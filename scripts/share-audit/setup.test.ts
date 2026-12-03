import { describe, expect, it } from "vitest";
import { audiencePlaceFor } from "./setup";

describe("audiencePlaceFor", () => {
  it("drops the on-the-way fallback and keeps real places", () => {
    expect(audiencePlaceFor("On the way to Vienna")).toBeNull();
    expect(audiencePlaceFor(null)).toBeNull();
    expect(audiencePlaceFor("Lisbon")).toBe("Lisbon");
  });
});
