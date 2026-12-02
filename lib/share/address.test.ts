import { describe, it, expect } from "vitest";
import { newShareCode, shareSlug, shareTokenFromSegment, sharePath, isLegacyShareToken } from "./address";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

describe("newShareCode", () => {
  it("is 12 characters from the alphabet and never repeats", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const code = newShareCode();
      expect(code).toMatch(/^[23456789abcdefghjkmnpqrstuvwxyz]{12}$/);
      seen.add(code);
    }
    expect(seen.size).toBe(1000);
  });
});

describe("shareSlug", () => {
  it("slugs plain, accented and unslugable names", () => {
    expect(shareSlug("Christmas in Europe")).toBe("christmas-in-europe");
    expect(shareSlug("Côte d'Azur!")).toBe("cote-d-azur");
    expect(shareSlug("東京 🗼")).toBe("trip");
  });

  it("cuts a long name to 40 characters with no trailing hyphen", () => {
    const slug = shareSlug("a ".repeat(45));
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith("-")).toBe(false);
    const words = shareSlug("lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod");
    expect(words.length).toBeLessThanOrEqual(40);
    expect(words).toBe("lorem-ipsum-dolor-sit-amet-consectetur");
  });
});

describe("shareTokenFromSegment", () => {
  it("takes the code after the last hyphen", () => {
    expect(shareTokenFromSegment("christmas-in-europe-7hq2mx9kwp4d")).toBe("7hq2mx9kwp4d");
    expect(shareTokenFromSegment("rome-2027-7hq2mx9kwp4d")).toBe("7hq2mx9kwp4d");
    expect(shareTokenFromSegment("7hq2mx9kwp4d")).toBe("7hq2mx9kwp4d");
    expect(shareTokenFromSegment("Rome-2027-7HQ2MX9KWP4D")).toBe("7hq2mx9kwp4d");
  });

  it("returns a legacy UUID whole", () => {
    expect(isLegacyShareToken(UUID)).toBe(true);
    expect(isLegacyShareToken("7hq2mx9kwp4d")).toBe(false);
    expect(shareTokenFromSegment(UUID)).toBe(UUID);
  });
});

describe("sharePath", () => {
  it("prefixes the slug for a code, not for a legacy token", () => {
    expect(sharePath("Rome 2027", "7hq2mx9kwp4d")).toBe("/share/rome-2027-7hq2mx9kwp4d");
    expect(sharePath("Rome", UUID)).toBe(`/share/${UUID}`);
  });
});
