import { describe, expect, it, vi } from "vitest";
import {
  computeTripPhase,
  describePhase,
  phaseLabel,
  showForkSwitcher,
  PHASE_RANK,
  compareForTripList,
  type TripListItem,
} from "./trip-phase";

vi.mock("@/lib/what-if", () => ({ WHAT_IF_PLANS_HIDDEN: false }));

describe("computeTripPhase", () => {
  it("is sketching when there is no start date", () => {
    expect(computeTripPhase({ startDate: null, endDate: null, today: "2026-06-24" })).toBe("sketching");
    expect(computeTripPhase({ startDate: null, endDate: "2026-07-01", today: "2026-06-24" })).toBe("sketching");
  });

  it("is planning when start is more than 14 days away", () => {
    expect(computeTripPhase({ startDate: "2026-07-20", endDate: "2026-07-30", today: "2026-06-24" })).toBe("planning");
  });

  it("is final-prep within 14 days before start (inclusive)", () => {
    expect(computeTripPhase({ startDate: "2026-07-08", endDate: "2026-07-20", today: "2026-06-24" })).toBe("final-prep");
  });

  it("is travelling between start and end inclusive", () => {
    expect(computeTripPhase({ startDate: "2026-06-20", endDate: "2026-06-30", today: "2026-06-24" })).toBe("travelling");
    expect(computeTripPhase({ startDate: "2026-06-24", endDate: "2026-06-30", today: "2026-06-24" })).toBe("travelling");
    expect(computeTripPhase({ startDate: "2026-06-20", endDate: "2026-06-24", today: "2026-06-24" })).toBe("travelling");
  });

  it("is past after the end date", () => {
    expect(computeTripPhase({ startDate: "2026-06-01", endDate: "2026-06-10", today: "2026-06-24" })).toBe("past");
  });

  it("treats a missing end date as the start date for boundaries", () => {
    expect(computeTripPhase({ startDate: "2026-06-24", endDate: null, today: "2026-06-24" })).toBe("travelling");
    expect(computeTripPhase({ startDate: "2026-06-20", endDate: null, today: "2026-06-24" })).toBe("past");
  });
});

describe("showForkSwitcher", () => {
  it("shows it when forks are enabled and the trip is planning", () => {
    expect(showForkSwitcher(true, "planning")).toBe(true);
  });

  it("hides it while travelling", () => {
    expect(showForkSwitcher(true, "travelling")).toBe(false);
  });

  it("hides it once past", () => {
    expect(showForkSwitcher(true, "past")).toBe(false);
  });

  it("hides it when forks are disabled, even in an allowed phase", () => {
    expect(showForkSwitcher(false, "planning")).toBe(false);
  });
});

describe("describePhase", () => {
  it("labels and counts down upcoming trips in days", () => {
    const d = describePhase({ startDate: "2026-07-20", endDate: "2026-07-30", today: "2026-06-24" });
    expect(d.phase).toBe("planning");
    expect(d.label).toBe("Planning");
    expect(d.countdown).toBe("In 26 days");
  });

  it("says Tomorrow at one day out", () => {
    expect(describePhase({ startDate: "2026-06-25", endDate: "2026-07-01", today: "2026-06-24" }).countdown).toBe("Tomorrow");
  });

  it("labels final prep", () => {
    expect(describePhase({ startDate: "2026-07-01", endDate: "2026-07-10", today: "2026-06-24" }).label).toBe("Final prep");
  });

  it("counts down in days during final prep", () => {
    expect(describePhase({ startDate: "2026-07-01", endDate: "2026-07-10", today: "2026-06-24" }).countdown).toBe("In 7 days");
  });

  it("shows day X of N while travelling", () => {
    const d = describePhase({ startDate: "2026-06-20", endDate: "2026-06-30", today: "2026-06-24" });
    expect(d.label).toBe("Travelling");
    expect(d.countdown).toBe("Day 5 of 11");
  });

  it("describes sketching and past", () => {
    expect(describePhase({ startDate: null, endDate: null, today: "2026-06-24" })).toMatchObject({ label: "Sketching", countdown: "Not dated yet" });
    expect(describePhase({ startDate: "2026-06-01", endDate: "2026-06-10", today: "2026-06-24" })).toMatchObject({ label: "Past", countdown: "Ended 14 days ago" });
  });
});

describe("describePhase countdown value/unit (Bold-Modular hero)", () => {
  it("splits an upcoming planning countdown into value + unit", () => {
    const d = describePhase({ startDate: "2026-08-09", endDate: "2026-08-20", today: "2026-07-14" });
    expect(d.phase).toBe("planning");
    expect(d.countdown).toBe("In 26 days"); // unchanged
    expect(d.countdownValue).toBe("26");
    expect(d.countdownUnit).toBe("SLEEPS TO GO");
  });
  it("counts whole weeks from 30 days out", () => {
    const d = describePhase({ startDate: "2026-09-02", endDate: "2026-09-10", today: "2026-07-02" });
    expect(d.countdownValue).toBe("8");
    expect(d.countdownUnit).toBe("WEEKS TO GO");
  });
  it("uses the singular unit one day out (final-prep)", () => {
    const d = describePhase({ startDate: "2026-07-15", endDate: "2026-07-20", today: "2026-07-14" });
    expect(d.phase).toBe("final-prep");
    expect(d.countdown).toBe("Tomorrow"); // unchanged
    expect(d.countdownValue).toBe("1");
    expect(d.countdownUnit).toBe("SLEEP TO GO");
  });
  it("exposes value/unit for travelling and past", () => {
    const t = describePhase({ startDate: "2026-07-10", endDate: "2026-07-20", today: "2026-07-14" });
    expect(t.countdownValue).toBe("5");
    expect(t.countdownUnit).toBe("OF 11");
    const p = describePhase({ startDate: "2026-07-01", endDate: "2026-07-10", today: "2026-07-14" });
    expect(p.countdownValue).toBe("4");
    expect(p.countdownUnit).toBe("DAYS AGO");
  });
  it("leaves a date-less trip without a unit", () => {
    const s = describePhase({ startDate: null, endDate: null, today: "2026-07-14" });
    expect(s.countdownValue).toBe("Not dated");
    expect(s.countdownUnit).toBeNull();
  });
});

describe("compareForTripList", () => {
  it("orders travelling, final-prep, planning (soonest first), sketching, then past", () => {
    const today = "2026-06-24";
    const trips = [
      { id: "past", startDate: "2026-01-01", endDate: "2026-01-10", createdAt: new Date("2026-01-01") },
      { id: "sketch", startDate: null, endDate: null, createdAt: new Date("2026-06-01") },
      { id: "planning-late", startDate: "2026-09-01", endDate: "2026-09-10", createdAt: new Date("2026-02-01") },
      { id: "planning-soon", startDate: "2026-08-01", endDate: "2026-08-10", createdAt: new Date("2026-02-01") },
      { id: "travelling", startDate: "2026-06-20", endDate: "2026-06-30", createdAt: new Date("2026-03-01") },
      { id: "final", startDate: "2026-07-01", endDate: "2026-07-10", createdAt: new Date("2026-03-01") },
    ];
    const ordered = [...trips].sort((a, b) => compareForTripList(a, b, today)).map((t) => t.id);
    expect(ordered).toEqual(["travelling", "final", "planning-soon", "planning-late", "sketch", "past"]);
  });

  it("exposes a stable phase rank", () => {
    expect(PHASE_RANK.travelling).toBeLessThan(PHASE_RANK.planning);
    expect(PHASE_RANK.sketching).toBeLessThan(PHASE_RANK.past);
  });

  it("uses a per-trip today when provided", () => {
    const a: TripListItem = { id: "a", startDate: "2026-08-15", endDate: "2026-08-20", createdAt: new Date("2026-01-01") };
    const b: TripListItem = { id: "b", startDate: "2026-08-15", endDate: "2026-08-20", createdAt: new Date("2026-01-01") };
    // Same dates; but trip a's zone has already reached the 15th → travelling ranks first.
    const todays = new Map([["a", "2026-08-15"], ["b", "2026-08-14"]]);
    expect(compareForTripList(a, b, "2026-08-14", todays)).toBeLessThan(0);
  });
});

describe("phaseLabel (spec 2026-10-12 W9)", () => {
  it("is the one label both Home trees read", () => {
    expect(phaseLabel("sketching")).toBe("Sketching");
    expect(phaseLabel("final-prep")).toBe("Final prep");
    expect(phaseLabel("past")).toBe("Past");
    expect(describePhase({ startDate: null, endDate: null, today: "2026-10-12" }).label).toBe(phaseLabel("sketching"));
  });
});
