import { describe, expect, it } from "vitest";
import { surprisesToReveal, buildTripNextSteps } from "./next-steps-builder";
import type { SurpriseView } from "@/lib/surprise";
import { detectFlags } from "@/lib/flags";
import { buildHomeNextSteps } from "@/lib/home-next-steps";

const view = (plannerId: string): SurpriseView => ({
  plannerId, plannerName: "P", forIds: ["other"], forNames: ["O"], youAreSurprised: false,
});

describe("surprisesToReveal (CONTEXT.md Surprise: the planner's Home nudge)", () => {
  const views = {
    stops: new Map([["s-due", view("me")], ["s-ahead", view("me")], ["s-rough", view("me")], ["s-theirs", view("them")]]),
    items: new Map([["i-due", view("me")], ["i-ahead", view("me")], ["i-undated", view("me")], ["i-theirs", view("them")]]),
  };
  const stops = [
    { id: "s-due", name: "Paris", arriveDate: "2026-07-01" },
    { id: "s-ahead", name: "Rome", arriveDate: "2026-07-03" },
    { id: "s-rough", name: "Somewhere", arriveDate: null },
    { id: "s-theirs", name: "Lyon", arriveDate: "2026-06-01" },
    { id: "s-plain", name: "Nice", arriveDate: "2026-06-01" },
  ];
  const items = [
    { id: "i-due", title: "Dinner", date: "2026-07-02", stopId: "s-ahead" },
    { id: "i-ahead", title: "Show", date: "2026-07-03", stopId: null },
    { id: "i-undated", title: "Picnic", date: null, stopId: null },
    { id: "i-theirs", title: "Cake", date: "2026-06-01", stopId: null },
    { id: "i-plain", title: "Lunch", date: "2026-06-01", stopId: null },
  ];

  it("only the viewer's own Surprises, on or after the Stop's arrive date or the Item's day", () => {
    expect(surprisesToReveal({ views, viewerId: "me", today: "2026-07-02", stops, items })).toEqual([
      { id: "s-due", kind: "STOP", label: "Paris", stopId: "s-due" },
      { id: "i-due", kind: "ITEM", label: "Dinner", stopId: "s-ahead" },
    ]);
  });

  it("the day before, nothing is due", () => {
    expect(surprisesToReveal({ views, viewerId: "me", today: "2026-06-30", stops, items })).toEqual([]);
  });

  it("the surprised (or anyone not the planner) is never nudged", () => {
    expect(surprisesToReveal({ views, viewerId: "other", today: "2026-12-31", stops, items })).toEqual([]);
  });
});

describe("buildTripNextSteps: the planning Flags (spec 2026-10-17 R7)", () => {
  const base = {
    tripBasePath: "/trips/t", phase: "planning" as const, tripStart: "2026-12-06", tripEnd: "2026-12-12", roundTrip: false, home: null,
    datedStops: [{ id: "nbg", name: "Nuremberg", arriveDate: "2026-12-06", departDate: "2026-12-12", timezone: "Europe/Berlin", sortOrder: 0, lat: null, lng: null }],
    roughStopCount: 0, allStops: [{ id: "nbg", name: "Nuremberg" }], transports: [], accommodations: [],
    projectedEnd: null, hardEndDate: null, undatedChapterCount: 0, hasPackingList: true, hasPretripList: true, limit: Number.POSITIVE_INFINITY,
    markedFine: [], drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
  };
  const closedTue = { week: { tue: [] }, seasons: [], closed: [] };
  const museum = { id: "i1", stopId: "nbg", date: "2026-12-08", title: "Memorium Nuremberg Trials", openingHours: closedTue };
  const pass = { id: "i2", stopId: "nbg", date: null, title: "Tram pass", bookingState: "TO_BOOK", bookBy: "2026-12-03" };

  it("a closed day and a booking due become ranked steps that open where they are fixed", () => {
    const steps = buildTripNextSteps({ travel: new Map(), ...base, items: [museum, pass], today: "2026-12-01" });
    expect(steps.find((s) => s.id === "item-closed-i1")).toMatchObject({ severity: "warning", source: "flag", href: "/trips/t/day/2026-12-08?item=i1", title: "Memorium Nuremberg Trials is closed on Tuesdays." });
    expect(steps.find((s) => s.id === "book-by-soon-i2")).toMatchObject({ severity: "info", href: "/trips/t/plan?stop=nbg" });
  });

  it("nothing about an Item hidden from the viewer", () => {
    const steps = buildTripNextSteps({ travel: new Map(), ...base, items: [museum], today: "2026-12-01", hiddenItemIds: ["i1"] });
    expect(steps.map((s) => s.id)).not.toContain("item-closed-i1");
  });
});

describe("buildTripNextSteps: booking confirmations", () => {
  const input = {
    tripBasePath: "/trips/t", phase: "planning" as const, tripStart: "2026-12-06", tripEnd: "2026-12-12", roundTrip: false, home: null,
    datedStops: [{ id: "nbg", name: "Nuremberg", arriveDate: "2026-12-06", departDate: "2026-12-12", timezone: "Europe/Berlin", sortOrder: 0, lat: null, lng: null }],
    roughStopCount: 0, allStops: [{ id: "nbg", name: "Nuremberg" }], transports: [], accommodations: [], items: [],
    projectedEnd: null, hardEndDate: null, undatedChapterCount: 0, hasPackingList: true, hasPretripList: true, limit: Number.POSITIVE_INFINITY,
    travel: new Map(), today: "2026-12-01", markedFine: [], drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
  };

  it("passes the count through, and defaults to none", () => {
    const withCount = buildTripNextSteps({ ...input, bookingConfirmationsToAdd: 2 });
    expect(withCount.find((s) => s.id === "nudge-booking-confirmations")?.title).toBe("Add booking confirmations (2)");
    expect(buildTripNextSteps(input).map((s) => s.id)).not.toContain("nudge-booking-confirmations");
  });
});

describe("buildTripNextSteps: Marked fine (spec 2026-11-18 T5)", () => {
  const input = {
    tripBasePath: "/trips/t", phase: "planning" as const, tripStart: "2026-12-06", tripEnd: "2026-12-12", roundTrip: false, home: null,
    datedStops: [{ id: "nbg", name: "Nuremberg", arriveDate: "2026-12-06", departDate: "2026-12-12", timezone: "Europe/Berlin", sortOrder: 0, lat: null, lng: null }],
    roughStopCount: 0, allStops: [{ id: "nbg", name: "Nuremberg" }], transports: [], accommodations: [],
    items: [
      { id: "a", stopId: "nbg", date: "2026-12-08", startTime: "10:00", endTime: "12:00", lat: 49.45, lng: 11.07 },
      { id: "b", stopId: "nbg", date: "2026-12-08", startTime: "12:20", endTime: "13:00", lat: 49.4581, lng: 11.07, sortOrder: 1 },
    ],
    projectedEnd: null, hardEndDate: null, undatedChapterCount: 0, hasPackingList: true, hasPretripList: true, limit: Number.POSITIVE_INFINITY,
    travel: new Map(), today: "2026-12-01", markedFine: [], drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
  };

  it("a Marked fine Flag is no Next step", () => {
    const tight = buildTripNextSteps(input).find((s) => s.id === "tight-a-b");
    expect(tight).toBeDefined();
    const fingerprint = detectFlags({ stops: input.datedStops, transports: [], accommodations: [], items: input.items, tripStart: input.tripStart, tripEnd: input.tripEnd, travel: new Map() })
      .find((f) => f.id === "tight-a-b")!.fingerprint!;
    const marked = buildTripNextSteps({ ...input, markedFine: [{ flagId: "tight-a-b", fingerprint, markedByName: "Xanthia", createdAt: new Date() }] });
    expect(marked.map((s) => s.id)).not.toContain("tight-a-b");
  });
});

describe("buildTripNextSteps: a very short stay Marked fine", () => {
  const stops = [
    { id: "lis", name: "Lisbon", arriveDate: "2026-12-06", departDate: "2026-12-07", timezone: "Europe/Lisbon", sortOrder: 0, lat: null, lng: null },
    { id: "opo", name: "Porto", arriveDate: "2026-12-07", departDate: "2026-12-08", timezone: "Europe/Lisbon", sortOrder: 1, lat: null, lng: null },
    { id: "fao", name: "Faro", arriveDate: "2026-12-08", departDate: "2026-12-09", timezone: "Europe/Lisbon", sortOrder: 2, lat: null, lng: null },
  ];
  const input = {
    tripBasePath: "/trips/t", phase: "planning" as const, tripStart: "2026-12-06", tripEnd: "2026-12-09", roundTrip: false, home: null,
    datedStops: stops, roughStopCount: 0, allStops: stops.map((s) => ({ id: s.id, name: s.name })), transports: [], accommodations: [], items: [],
    projectedEnd: null, hardEndDate: null, undatedChapterCount: 0, hasPackingList: true, hasPretripList: true, limit: Number.POSITIVE_INFINITY,
    travel: new Map(), today: "2026-12-01", markedFine: [], drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
  };
  const home = (steps: ReturnType<typeof buildTripNextSteps>) =>
    buildHomeNextSteps({ steps, stillToBook: [], reminders: [], payments: [], confirmations: [], today: input.today, basePath: input.tripBasePath });
  const tidyCount = (steps: ReturnType<typeof buildTripNextSteps>) => {
    const group = home(steps).rows.find((r) => r.title.endsWith("things to tidy up"));
    return group?.members?.length ?? 0;
  };

  it("the step carries what This is fine needs", () => {
    const step = buildTripNextSteps(input).find((s) => s.id === "short-stay-lis");
    expect(step?.fine).toEqual({ flagId: "short-stay-lis", fingerprint: "nights:1", message: "Only 1 night in Lisbon." });
  });

  it("is no Next step and leaves the things to tidy up", () => {
    const before = buildTripNextSteps(input);
    const marked = buildTripNextSteps({ ...input, markedFine: [{ flagId: "short-stay-lis", fingerprint: "nights:1", markedByName: "Xanthia", createdAt: new Date() }] });
    expect(before.map((s) => s.id)).toContain("short-stay-lis");
    expect(marked.map((s) => s.id)).not.toContain("short-stay-lis");
    expect(home(marked).all.map((r) => r.id)).not.toContain("short-stay-lis");
    expect(tidyCount(marked)).toBe(tidyCount(before) - 1);
  });

  it("comes back when the Stop's nights change", () => {
    const sameDay = stops.map((s) => (s.id === "lis" ? { ...s, departDate: "2026-12-06" } : s));
    const marked = buildTripNextSteps({ ...input, datedStops: sameDay, markedFine: [{ flagId: "short-stay-lis", fingerprint: "nights:1", markedByName: "Xanthia", createdAt: new Date() }] });
    expect(marked.map((s) => s.id)).toContain("short-stay-lis");
  });
});

describe("buildTripNextSteps: a journey home or out in more than one leg", () => {
  const input = {
    tripBasePath: "/trips/t", phase: "planning" as const, tripStart: "2026-12-06", tripEnd: "2026-12-12", roundTrip: true,
    home: { name: "Gold Coast", lat: null, lng: null, countryCode: "au" },
    datedStops: [{ id: "nbg", name: "Nuremberg", arriveDate: "2026-12-06", departDate: "2026-12-12", timezone: "Europe/Berlin", sortOrder: 0, lat: null, lng: null }],
    roughStopCount: 0, allStops: [{ id: "nbg", name: "Nuremberg" }], accommodations: [], items: [],
    projectedEnd: null, hardEndDate: null, undatedChapterCount: 0, hasPackingList: true, hasPretripList: true, limit: Number.POSITIVE_INFINITY,
    travel: new Map(), today: "2026-12-01", markedFine: [], drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
  };
  const homeIds = ["missing-home-outbound", "missing-home-return", "nudge-add-outbound-flight", "nudge-add-return-flight"];

  it("a two-leg journey home and out are a way home and a way out, like one-leg ones: no missing-leg step", () => {
    const transports = [
      { id: "o1", mode: "FLIGHT", depIsHome: true, depPlace: "Brisbane (BNE)", arrPlace: "Doha (DOH)" },
      { id: "o2", mode: "FLIGHT", toStopId: "nbg", depPlace: "Doha (DOH)", arrPlace: "Nuremberg (NUE)" },
      { id: "r1", mode: "FLIGHT", fromStopId: "nbg", depPlace: "Nuremberg (NUE)", arrPlace: "Doha (DOH)" },
      { id: "r2", mode: "FLIGHT", arrIsHome: true, depPlace: "Doha (DOH)", arrPlace: "Brisbane (BNE)" },
    ];
    const ids = buildTripNextSteps({ ...input, transports }).map((s) => s.id);
    expect(ids.filter((id) => homeIds.includes(id))).toEqual([]);
    expect(buildTripNextSteps({ ...input, transports: [] }).map((s) => s.id).filter((id) => homeIds.includes(id)).length).toBeGreaterThan(0);
  });

  it("a journey home that stops short at an airport opens the leg-home form, not a Stop-to-Home one", () => {
    const transports = [
      { id: "o1", mode: "FLIGHT", depIsHome: true, toStopId: "nbg", depPlace: "Brisbane (BNE)", arrPlace: "Nuremberg (NUE)" },
      { id: "r1", mode: "FLIGHT", fromStopId: "nbg", depPlace: "Nuremberg (NUE)", arrPlace: "Brisbane (BNE)" },
    ];
    const step = buildTripNextSteps({ ...input, transports }).find((s) => s.id === "missing-home-return");
    expect(step).toMatchObject({ title: "How are you getting home from BNE?", href: "/trips/t/plan?add=transport&ready=home" });
  });
});
