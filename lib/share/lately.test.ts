import { describe, it, expect } from "vitest";
import { buildLately, type LatelyLegInput } from "./lately";

const LABELS = { FLIGHT: "Flight", TRAIN: "Train", CAR: "Car", OTHER: "Transport" };

const row = (key: string, kind: "item" | "transport" | "stay" | "divider", title = key) => ({ key, kind, title, sub: `${key} street`, time: null });

const DAYS = [
  { dateISO: "2026-12-14", stopName: "Frankfurt", title: "Römer day", rows: [row("a", "item")] },
  {
    dateISO: "2026-12-15",
    stopName: "Paris",
    title: "Montmartre",
    rows: [row("arr", "transport"), row("p1", "item"), row("stay", "stay"), row("p2", "item"), row("any", "divider"), row("p3", "item"), row("p4", "item")],
  },
  { dateISO: "2026-12-16", stopName: "Paris", title: "Louvre", rows: [row("t", "item")] },
];

const TRAIN: LatelyLegInput = {
  mode: "TRAIN",
  depPlace: "Frankfurt (Main) Hbf",
  arrPlace: "Paris Est",
  fromStopName: "Frankfurt",
  toStopName: "Paris",
  depIsHome: false,
  arrIsHome: false,
  arrAt: new Date("2026-12-15T09:37:00Z"),
  arrDateISO: "2026-12-15",
  arrHHMM: "10:37",
};

const NOW = new Date("2026-12-16T09:00:00Z");

const base = {
  cardDayISO: "2026-12-16",
  startDate: "2026-12-04",
  dailyPlans: true,
  transport: true,
  days: DAYS,
  legs: [TRAIN],
  now: NOW,
  modeLabels: LABELS,
};

describe("buildLately (spec R2)", () => {
  it("takes yesterday's title and its first three plans, without their addresses, and the last finished leg", () => {
    const l = buildLately(base)!;
    expect(l.yesterday).toEqual({
      dateISO: "2026-12-15",
      stopName: "Paris",
      title: "Montmartre",
      plans: [
        { ...row("p1", "item"), sub: null },
        { ...row("p2", "item"), sub: null },
        { ...row("p3", "item"), sub: null },
      ],
      more: 1,
    });
    expect(l.lastLeg).toEqual({ mode: "TRAIN", label: "Train Frankfurt to Paris", when: "arrived Tue 15 Dec 10:37" });
  });

  it("a flight is named for its airports and landed", () => {
    const flight = { ...TRAIN, mode: "FLIGHT", depPlace: "FRANKFURT (FRA)", arrPlace: "Paris Charles de Gaulle (CDG) Terminal: 2E" };
    expect(buildLately({ ...base, legs: [flight] })!.lastLeg).toEqual({
      mode: "FLIGHT",
      label: "Flight Frankfurt to Paris Charles de Gaulle",
      when: "landed Tue 15 Dec 10:37",
    });
  });

  it("picks the latest leg that has arrived by now, never one still under way or to come", () => {
    const later = { ...TRAIN, fromStopName: "Paris", toStopName: "London", arrAt: new Date("2026-12-16T12:00:00Z"), arrDateISO: "2026-12-16", arrHHMM: "12:00" };
    const earlier = { ...TRAIN, fromStopName: "Strasbourg", toStopName: "Frankfurt", arrAt: new Date("2026-12-13T09:00:00Z") };
    const undated = { ...TRAIN, fromStopName: "X", toStopName: "Y", arrAt: null };
    expect(buildLately({ ...base, legs: [later, TRAIN, earlier, undated] })!.lastLeg!.label).toBe("Train Frankfurt to Paris");
  });

  it("never names Home: a leg home is '{mode} home', a leg from Home names only where it went", () => {
    const home = { ...TRAIN, mode: "CAR", arrIsHome: true, toStopName: undefined, arrPlace: "12 Home Rd" };
    expect(buildLately({ ...base, legs: [home] })!.lastLeg!.label).toBe("Car home");
    const fromHome = { ...TRAIN, depIsHome: true, fromStopName: undefined, depPlace: "5 Example St" };
    expect(buildLately({ ...base, legs: [fromHome] })!.lastLeg!.label).toBe("Train to Paris");
  });

  it("falls back to the place for an end with no Stop", () => {
    const side = { ...TRAIN, toStopName: undefined, arrPlace: "VERSAILLES CHATEAU" };
    expect(buildLately({ ...base, legs: [side] })!.lastLeg!.label).toBe("Train Frankfurt to Versailles Chateau");
  });

  it("between two places that are not Stops, both ends are tidied", () => {
    const flight = { ...TRAIN, mode: "FLIGHT", fromStopName: undefined, toStopName: undefined, depPlace: "FRANKFURT AM MAIN (FRA)", arrPlace: "PARIS CHARLES DE GAULLE (CDG) Terminal: 2E" };
    expect(buildLately({ ...base, legs: [flight] })!.lastLeg!.label).toBe("Flight Frankfurt Am Main to Paris Charles De Gaulle");
    const train = { ...TRAIN, fromStopName: undefined, toStopName: undefined, depPlace: "Frankfurt (Main) Hbf", arrPlace: "GARE DE L'EST (PAR)" };
    expect(buildLately({ ...base, legs: [train] })!.lastLeg!.label).toBe("Train Frankfurt (Main) Hbf to Gare De L'Est");
  });

  it("without daily plans there is no yesterday, only the leg", () => {
    const l = buildLately({ ...base, dailyPlans: false })!;
    expect(l.yesterday).toBeNull();
    expect(l.lastLeg).not.toBeNull();
  });

  it("without Transport there is no leg, only yesterday", () => {
    const l = buildLately({ ...base, transport: false })!;
    expect(l.lastLeg).toBeNull();
    expect(l.yesterday!.title).toBe("Montmartre");
  });

  it("with neither dial, nothing", () => {
    expect(buildLately({ ...base, dailyPlans: false, transport: false })).toBeNull();
  });

  it("on day 1 there is no yesterday inside the trip, so nothing, even with a leg that has landed", () => {
    expect(buildLately({ ...base, cardDayISO: "2026-12-04", legs: [{ ...TRAIN, arrAt: new Date("2026-12-04T06:00:00Z") }], now: new Date("2026-12-04T09:00:00Z") })).toBeNull();
  });

  it("a yesterday with no title and no plans, and no finished leg, is nothing to say", () => {
    const bare = [{ dateISO: "2026-12-15", stopName: "Paris", title: null, rows: [row("arr", "transport")] }];
    expect(buildLately({ ...base, days: bare, legs: [] })).toBeNull();
  });

  it("a yesterday with a title and no plans keeps the title", () => {
    const titled = [{ dateISO: "2026-12-15", stopName: "Paris", title: "Rest day", rows: [] }];
    expect(buildLately({ ...base, days: titled, legs: [] })!.yesterday).toEqual({ dateISO: "2026-12-15", stopName: "Paris", title: "Rest day", plans: [], more: 0 });
  });
});

describe("buildLately leaves Skipped plans out (CONTEXT.md Skipped)", () => {
  it("counts and lists only what happened", () => {
    const days = DAYS.map((d) => (d.dateISO === "2026-12-15" ? { ...d, rows: d.rows.map((r) => (r.key === "p1" ? { ...r, skipped: true } : r)) } : d));
    const l = buildLately({ ...base, days })!;
    expect(l.yesterday!.plans.map((p) => p.key)).toEqual(["p2", "p3", "p4"]);
    expect(l.yesterday!.more).toBe(0);
  });
});
