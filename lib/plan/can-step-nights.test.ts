import { describe, it, expect } from "vitest";
import { canStepNights } from "./can-step-nights";

const base = { pinned: false, departDate: "2026-12-10", accommodations: [] as { bookingState: string }[] };

describe("canStepNights", () => {
  it("is true for a free Stop that has not ended", () => {
    expect(canStepNights(base, "2026-12-01")).toBe(true);
  });
  it("is true on the depart day itself", () => {
    expect(canStepNights(base, "2026-12-10")).toBe(true);
  });
  it("is true for a rough Stop with no dates", () => {
    expect(canStepNights({ ...base, departDate: null }, "2026-12-01")).toBe(true);
  });
  it("is false when Pinned", () => {
    expect(canStepNights({ ...base, pinned: true }, "2026-12-01")).toBe(false);
  });
  it("is false with a Booked Accommodation", () => {
    expect(canStepNights({ ...base, accommodations: [{ bookingState: "TO_BOOK" }, { bookingState: "BOOKED" }] }, "2026-12-01")).toBe(false);
  });
  it("is false once the Stop has ended", () => {
    expect(canStepNights(base, "2026-12-11")).toBe(false);
  });
});
