import { describe, expect, it } from "vitest";
import { staysUnplanned } from "@/lib/unplanned";

describe("staysUnplanned", () => {
  it("keeps the mark only on a day of the Trip's today or earlier", () => {
    expect(staysUnplanned(true, "2026-12-16", "2026-12-16")).toBe(true);
    expect(staysUnplanned(true, "2026-12-10", "2026-12-16")).toBe(true);
    expect(staysUnplanned(true, "2026-12-17", "2026-12-16")).toBe(false);
    expect(staysUnplanned(true, null, "2026-12-16")).toBe(false);
    expect(staysUnplanned(false, "2026-12-10", "2026-12-16")).toBe(false);
  });
});
