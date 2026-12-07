import { describe, expect, it } from "vitest";
import { CLIENT_ID, isClientId, newClientId } from "@/lib/outbox/client-id";

describe("client ids", () => {
  it("makes 25-char cuid-shaped ids", () => {
    const ids = Array.from({ length: 1000 }, () => newClientId());
    for (const id of ids) {
      expect(id).toMatch(CLIENT_ID);
      expect(id).toHaveLength(25);
      expect(isClientId(id)).toBe(true);
    }
    expect(new Set(ids).size).toBe(1000);
  });

  it("rejects other shapes", () => {
    expect(isClientId("x")).toBe(false);
    expect(isClientId("C123456789012345678901234")).toBe(false);
    expect(isClientId("c" + "a".repeat(25))).toBe(false);
    expect(isClientId("c" + "a".repeat(23) + "-")).toBe(false);
    expect(isClientId(42)).toBe(false);
    expect(isClientId(null)).toBe(false);
    expect(isClientId(undefined)).toBe(false);
  });
});
