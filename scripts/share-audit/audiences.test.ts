import { describe, expect, it } from "vitest";
import { AUDIENCES } from "./audiences";

const row = (a: boolean, t: boolean, d: boolean, j: boolean, s: boolean, c: boolean) => ({
  includeAccommodation: a, includeTransport: t, includeDailyPlans: d, includeJournal: j, showTravellers: s, includeContacts: c,
});

describe("AUDIENCES", () => {
  it("lists the five audiences in order with their dials", () => {
    expect(AUDIENCES.map((a) => [a.id, a.label, a.dials])).toEqual([
      ["family", "Close family", row(true, true, true, true, true, true)],
      ["default", "Default link", row(true, true, true, false, false, false)],
      ["following", "Following along", row(false, false, false, true, true, false)],
      ["bare", "Bare", row(false, false, false, false, false, false)],
      ["plans", "Plans without logistics", row(false, false, true, true, true, false)],
    ]);
  });

  it("never turns Contacts on without Travellers", () => {
    for (const a of AUDIENCES) expect(!a.dials.includeContacts || a.dials.showTravellers).toBe(true);
  });
});
