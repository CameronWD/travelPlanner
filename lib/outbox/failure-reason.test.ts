import { describe, expect, it } from "vitest";
import { failureReason } from "@/lib/outbox/failure-reason";

describe("failureReason", () => {
  it("uses the message", () => expect(failureReason(new TypeError("Load failed"))).toBe("Load failed"));
  it("falls back to the name", () => expect(failureReason(new TypeError(""))).toBe("TypeError"));
  it("takes a thrown string", () => expect(failureReason("nope")).toBe("nope"));
  it("says Unknown error for anything else", () => {
    expect(failureReason(undefined)).toBe("Unknown error");
    expect(failureReason({ message: "" })).toBe("Unknown error");
  });
  it("cuts a long message to 200 characters", () => expect(failureReason(new Error("x".repeat(500)))).toHaveLength(200));
});
