import { describe, expect, it } from "vitest";
import { snackSchema, verdictSchema } from "./snacks";

describe("snackSchema", () => {
  it("accepts a 60-character name and refuses 61", () => {
    expect(snackSchema.safeParse({ date: "2026-12-09", name: "a".repeat(60), where: "", stopId: null }).success).toBe(true);
    expect(snackSchema.safeParse({ date: "2026-12-09", name: "a".repeat(61), where: "", stopId: null }).success).toBe(false);
  });
  it("refuses a whitespace-only name and trims the rest", () => {
    expect(snackSchema.safeParse({ date: "2026-12-09", name: "   ", where: "", stopId: null }).success).toBe(false);
    expect(snackSchema.parse({ date: "2026-12-09", name: "  Glühwein ", where: " stall 12 ", stopId: null })).toMatchObject({ name: "Glühwein", where: "stall 12" });
  });
  it("refuses a Where over 60 characters", () => {
    expect(snackSchema.safeParse({ date: "2026-12-09", name: "x", where: "a".repeat(61), stopId: null }).success).toBe(false);
  });
});

describe("verdictSchema", () => {
  it.each([0, 11, 7.5, "7"])("refuses the score %s", (score) => {
    expect(verdictSchema.safeParse({ score, comment: "" }).success).toBe(false);
  });
  it.each([1, 10])("accepts the score %s", (score) => {
    expect(verdictSchema.safeParse({ score, comment: "" }).success).toBe(true);
  });
  it("accepts Didn't have it, a score of none", () => {
    expect(verdictSchema.safeParse({ score: null, comment: "" })).toMatchObject({ success: true, data: { score: null } });
  });
  it("accepts a 200-character comment and refuses 201", () => {
    expect(verdictSchema.safeParse({ score: 5, comment: "a".repeat(200) }).success).toBe(true);
    expect(verdictSchema.safeParse({ score: 5, comment: "a".repeat(201) }).success).toBe(false);
  });
});
