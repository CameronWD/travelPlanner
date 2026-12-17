import { describe, expect, it } from "vitest";
import { heldCopyHrefs } from "./held-copy-hrefs";

describe("heldCopyHrefs (ADR 0083, amended 2026-12-17)", () => {
  it("holds Home and the Tomorrow view while Travelling with a tomorrow inside the Trip", () => {
    expect(heldCopyHrefs("paris", "2026-12-18")).toEqual(["/trips/paris", "/trips/paris/tomorrow"]);
  });

  it("holds Home alone otherwise", () => {
    expect(heldCopyHrefs("paris", null)).toEqual(["/trips/paris"]);
  });
});
