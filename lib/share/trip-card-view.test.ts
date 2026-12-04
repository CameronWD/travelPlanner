import { describe, expect, it } from "vitest";
import { longWordStep, tripCardView, type TripCardLeg, type TripCardStop, type TripCardView } from "./trip-card-view";

const stop = (id: string, name: string, sortOrder: number, arriveDate: string, departDate: string): TripCardStop => ({
  id, name, sortOrder, arriveDate, departDate,
});

const STOPS: TripCardStop[] = [
  stop("dps", "Denpasar", 0, "2026-11-13", "2026-11-14"),
  stop("par", "Paris", 1, "2026-11-24", "2026-11-28"),
  stop("lon", "London", 2, "2026-11-28", "2026-12-01"),
  stop("agh", "Aghalee", 3, "2026-12-01", "2026-12-12"),
  stop("rom", "Rome", 4, "2026-12-12", "2026-12-17"),
];

const leg = (id: string, mode: TripCardLeg["mode"], toStopId: string | null, arrDateISO: string | null, arrIsHome = false): TripCardLeg => ({
  id, mode, toStopId, arrIsHome, arrDateISO,
});

const LEGS: TripCardLeg[] = [
  leg("out", "FLIGHT", "dps", "2026-11-13"),
  leg("dps-par", "FLIGHT", "par", "2026-11-24"),
  leg("par-lon", "TRAIN", "lon", "2026-11-28"),
  leg("lon-agh", "FERRY", "agh", "2026-12-01"),
  leg("agh-rom", "FLIGHT", "rom", "2026-12-12"),
  leg("home-1", "FLIGHT", null, "2026-12-17"),
  leg("home-2", "FLIGHT", null, "2026-12-18", true),
];

type Input = Parameters<typeof tripCardView>[0];

const view = (over: Partial<Input>): TripCardView =>
  tripCardView({
    stage: "during",
    moment: { kind: "stop" },
    todayISO: "2026-11-29",
    startDate: "2026-11-13",
    endDate: "2026-12-18",
    stops: STOPS,
    currentStopId: null,
    homeName: "Gold Coast",
    roundTrip: true,
    legs: LEGS,
    ...over,
  });

describe("tripCardView: the handover's States table", () => {
  it("Before the trip", () => {
    expect(view({ stage: "before", moment: { kind: "none" }, todayISO: "2026-11-01" })).toEqual({
      state: "before",
      pill: "12 days to go",
      hue: "coral",
      before: null,
      here: { kind: "pin", name: "Gold Coast", line: "At home for now", pips: null },
      next: { kind: "stop", label: "First stop", name: "Denpasar", line: "from Fri 13 Nov", hue: "sky" },
      lineStart: "here",
      lineEnd: "edge",
      footerRight: "Leaving Fri 13 Nov",
    });
  });

  it("Leaving home (first leg)", () => {
    expect(view({ moment: { kind: "leg", legId: "out" }, todayISO: "2026-11-13", currentStopId: "dps" })).toEqual({
      state: "transit",
      pill: "On the road · Day 1 of 36",
      hue: "coral",
      before: { kind: "home", label: "Home", name: "Gold Coast", line: "left today", hue: null },
      here: { kind: "badge", mode: "FLIGHT", text: "On the way to Denpasar" },
      next: { kind: "stop", label: "First stop", name: "Denpasar", line: "arriving today", hue: "sky" },
      lineStart: "slot",
      lineEnd: "edge",
      footerRight: "35 nights to go",
    });
  });

  it("At a Stop", () => {
    expect(view({ currentStopId: "lon" })).toEqual({
      state: "stop",
      pill: "On the road · Day 17 of 36",
      hue: "leaf",
      before: { kind: "stop", label: "Before", name: "Paris", line: "4 nights", hue: "sun" },
      here: { kind: "pin", name: "London", line: "Night 2 of 3", pips: ["slept", "tonight", "ahead"] },
      next: { kind: "stop", label: "Next", name: "Aghalee", line: "from Tue 1 Dec", hue: "lilac" },
      lineStart: "edge",
      lineEnd: "edge",
      footerRight: "19 nights to go",
    });
  });

  it("At the second Stop", () => {
    expect(view({ currentStopId: "par", todayISO: "2026-11-25" })).toEqual({
      state: "stop",
      pill: "On the road · Day 13 of 36",
      hue: "sun",
      before: { kind: "stop", label: "First stop", name: "Denpasar", line: "1 night", hue: "sky" },
      here: { kind: "pin", name: "Paris", line: "Night 2 of 4", pips: ["slept", "tonight", "ahead", "ahead"] },
      next: { kind: "stop", label: "Next", name: "London", line: "from Sat 28 Nov", hue: "leaf" },
      lineStart: "slot",
      lineEnd: "edge",
      footerRight: "23 nights to go",
    });
  });

  it("In transit between Stops", () => {
    expect(view({ moment: { kind: "leg", legId: "lon-agh" }, todayISO: "2026-12-01", currentStopId: "agh" })).toEqual({
      state: "transit",
      pill: "On the road · Day 19 of 36",
      hue: "coral",
      before: { kind: "stop", label: "Before", name: "London", line: "left today", hue: "leaf" },
      here: { kind: "badge", mode: "FERRY", text: "On the way to Aghalee" },
      next: { kind: "stop", label: "Next", name: "Aghalee", line: "arriving today", hue: "lilac" },
      lineStart: "edge",
      lineEnd: "edge",
      footerRight: "17 nights to go",
    });
  });

  it("On the way home (last leg)", () => {
    expect(view({ moment: { kind: "leg", legId: "home-2" }, todayISO: "2026-12-17", currentStopId: "rom" })).toEqual({
      state: "transit",
      pill: "On the road · Day 35 of 36",
      hue: "coral",
      before: { kind: "stop", label: "Last stop", name: "Rome", line: "left today", hue: "pink" },
      here: { kind: "badge", mode: "FLIGHT", text: "On the way home" },
      next: { kind: "home", label: "Home", name: "Gold Coast", line: "back tomorrow", hue: null },
      lineStart: "edge",
      lineEnd: "slot",
      footerRight: "1 night to go",
    });
  });

  it("After the trip", () => {
    expect(view({ stage: "after", moment: { kind: "none" }, todayISO: "2026-12-20" })).toEqual({
      state: "after",
      pill: "Home again · 36 days",
      hue: "coral",
      before: { kind: "stop", label: "Last stop", name: "Rome", line: "5 nights", hue: "pink" },
      here: { kind: "pin", name: "Gold Coast", line: "Home again", pips: null },
      next: null,
      lineStart: "edge",
      lineEnd: "here",
      footerRight: "All 35 nights done",
    });
  });
});

describe("tripCardView", () => {
  it("shows 1 night only for a one-night stay", () => {
    const v = view({ currentStopId: "dps", todayISO: "2026-11-13" });
    expect(v.state).toBe("stop");
    expect(v.here).toEqual({ kind: "pin", name: "Denpasar", line: "1 night only", pips: ["tonight"] });
    expect(v.before).toEqual({ kind: "home", label: "Home", name: "Gold Coast", line: "left today", hue: null });
    expect(v.lineStart).toBe("slot");
  });

  it("has no pips for a zero-night Stop", () => {
    const stops = [stop("a", "Alpha", 0, "2026-11-29", "2026-11-29")];
    const v = view({ stops, currentStopId: "a", todayISO: "2026-11-29", startDate: "2026-11-29", endDate: "2026-12-05" });
    expect(v.state).toBe("stop");
    expect(v.here).toMatchObject({ kind: "pin", name: "Alpha", pips: null });
  });

  it("singularises day and night in the after-trip copy", () => {
    const one = view({ moment: { kind: "home" }, startDate: "2026-12-01", endDate: "2026-12-02", todayISO: "2026-12-02", stops: [], legs: [] });
    expect(one).toMatchObject({ state: "after", pill: "Home again · 2 days", footerRight: "All 1 night done" });
    const same = view({ moment: { kind: "home" }, startDate: "2026-12-02", endDate: "2026-12-02", todayISO: "2026-12-02", stops: [], legs: [], roundTrip: false });
    expect(same).toMatchObject({ state: "after", pill: "Trip over · 1 day", footerRight: "All 0 nights done" });
  });

  it("drops pips above 14 nights but keeps Night k of n", () => {
    const stops = STOPS.map((s) => (s.id === "agh" ? { ...s, departDate: "2026-12-16" } : s));
    expect(view({ stops, currentStopId: "agh", todayISO: "2026-12-03" }).here).toEqual({
      kind: "pin", name: "Aghalee", line: "Night 3 of 15", pips: null,
    });
  });

  it("all pips slept and Leaving today on the morning of a travel day", () => {
    const v = view({ moment: { kind: "leaving", nextLegId: "lon-agh" }, currentStopId: "lon", todayISO: "2026-12-01" });
    expect(v.state).toBe("stop");
    expect(v.here).toEqual({ kind: "pin", name: "London", line: "Leaving today", pips: ["slept", "slept", "slept"] });
    expect(v.next).toEqual({ kind: "stop", label: "Next", name: "Aghalee", line: "arriving today", hue: "lilac" });
  });

  it("reads Leaving today on a Stop's depart day with nothing arriving that day", () => {
    const v = view({ currentStopId: "rom", todayISO: "2026-12-17" });
    expect(v.state).toBe("stop");
    expect(v.here).toEqual({ kind: "pin", name: "Rome", line: "Leaving today", pips: ["slept", "slept", "slept", "slept", "slept"] });
    expect(v.next).toEqual({ kind: "home", label: "Home", name: "Gold Coast", line: "back tomorrow", hue: null });
    expect(v.lineEnd).toBe("slot");
  });

  it("reads the leaving line it is given when the Transport leaves on a later day", () => {
    expect(view({ currentStopId: "rom", todayISO: "2026-12-17", leavingLine: "Leaving Sunday" }).here).toMatchObject({ line: "Leaving Sunday" });
  });

  it("keeps the Next slot on its arrival date when the Transport leaves on a later day", () => {
    const stops = STOPS.map((s) => (s.id === "agh" ? { ...s, arriveDate: "2026-12-03" } : s));
    const leaving = { stops, currentStopId: "lon", todayISO: "2026-12-01" };
    expect(view({ ...leaving, leavingLine: "Leaving Thursday" }).next).toMatchObject({ name: "Aghalee", line: "from Thu 3 Dec" });
    expect(view(leaving).next).toMatchObject({ name: "Aghalee", line: "from Thu 3 Dec" });
  });

  it("says arriving today, arriving tomorrow or from {date} by the next Stop's arrival day when leaving today", () => {
    const at = (arriveDate: string) => ({
      stops: STOPS.map((s) => (s.id === "agh" ? { ...s, arriveDate } : s)),
      moment: { kind: "leaving", nextLegId: "lon-agh" } as const,
      currentStopId: "lon",
      todayISO: "2026-12-01",
    });
    expect(view(at("2026-12-01")).next).toMatchObject({ line: "arriving today" });
    expect(view(at("2026-12-02")).next).toMatchObject({ line: "arriving tomorrow" });
    expect(view(at("2026-12-04")).next).toMatchObject({ line: "from Fri 4 Dec" });
    expect(view({ ...at("2026-12-02"), legs: [] }).next).toMatchObject({ line: "arriving tomorrow" });
  });

  const dayOneTransit: Partial<TripCardView> = {
    state: "transit",
    pill: "On the road · Day 1 of 36",
    hue: "coral",
    before: { kind: "home", label: "Home", name: "Gold Coast", line: "leaving today", hue: null },
    here: { kind: "badge", mode: "FLIGHT", text: "On the way to Denpasar" },
    next: { kind: "stop", label: "First stop", name: "Denpasar", line: "arriving today", hue: "sky" },
    lineStart: "slot",
    lineEnd: "edge",
    footerRight: "35 nights to go",
  };

  it("day 1 before departure is in transit from Home", () => {
    expect(view({ moment: { kind: "leaving", nextLegId: "out" }, todayISO: "2026-11-13", currentStopId: null })).toMatchObject(dayOneTransit);
  });

  it("day 1 before departure is in transit from Home even when the first Stop is already today's Stop", () => {
    expect(view({ moment: { kind: "leaving", nextLegId: "out" }, todayISO: "2026-11-13", currentStopId: "dps" })).toMatchObject(dayOneTransit);
  });

  it("transport dial off: a day between Stops is in transit with a generic badge", () => {
    expect(view({ legs: [], moment: { kind: "none" }, todayISO: "2026-11-20" })).toEqual({
      state: "transit",
      pill: "On the road · Day 8 of 36",
      hue: "coral",
      before: { kind: "stop", label: "First stop", name: "Denpasar", line: "1 night", hue: "sky" },
      here: { kind: "badge", mode: null, text: "On the way to Paris" },
      next: { kind: "stop", label: "Next", name: "Paris", line: "from Tue 24 Nov", hue: "sun" },
      lineStart: "slot",
      lineEnd: "edge",
      footerRight: "28 nights to go",
    });
    expect(view({ legs: [], moment: { kind: "none" }, todayISO: "2026-11-24" }).next?.line).toBe("arriving today");
  });

  it("a day between Stops with legs badges the leg into the next Stop", () => {
    const v = view({ moment: { kind: "layover", toHome: false, toStopId: null, nextLegId: null }, todayISO: "2026-11-20" });
    expect(v.here).toEqual({ kind: "badge", mode: "FLIGHT", text: "On the way to Paris" });
  });

  it("a layover badges the next leg", () => {
    const legs = [...LEGS, leg("lon-agh-2", "BUS", "agh", "2026-12-01")];
    const v = view({ legs, moment: { kind: "layover", toHome: false, toStopId: "agh", nextLegId: "lon-agh-2" }, todayISO: "2026-12-01", currentStopId: "agh" });
    expect(v.state).toBe("transit");
    expect(v.here).toEqual({ kind: "badge", mode: "BUS", text: "On the way to Aghalee" });
  });

  it("Home as the next slot reads back tomorrow / back <date>", () => {
    expect(view({ currentStopId: "rom", todayISO: "2026-12-14" }).next).toEqual({
      kind: "home", label: "Home", name: "Gold Coast", line: "back Fri 18 Dec", hue: null,
    });
    expect(view({ currentStopId: "rom", todayISO: "2026-12-17" }).next?.line).toBe("back tomorrow");
  });

  it("a same-day return reads back today on the last Stop's depart day", () => {
    const legs = LEGS.map((l) => (l.id === "home-2" ? { ...l, arrDateISO: "2026-12-17" } : l));
    expect(view({ legs, currentStopId: "rom", todayISO: "2026-12-17" }).next?.line).toBe("back today");
  });

  it("on the morning an overnight leg lands the before slot still reads left today", () => {
    const legs = LEGS.map((l) => (l.id === "lon-agh" ? { ...l, arrDateISO: "2026-12-02" } : l));
    const stops = STOPS.map((s) => (s.id === "agh" ? { ...s, arriveDate: "2026-12-02" } : s));
    const v = view({ stops, legs, moment: { kind: "leg", legId: "lon-agh" }, todayISO: "2026-12-02", currentStopId: "agh" });
    expect(v.before).toEqual({ kind: "stop", label: "Before", name: "London", line: "left today", hue: "leaf" });
    expect(v.next?.line).toBe("arriving today");
  });

  it("overnight leg reads arriving tomorrow / back tomorrow", () => {
    const legs = LEGS.map((l) => (l.id === "lon-agh" ? { ...l, arrDateISO: "2026-12-02" } : l));
    expect(view({ legs, moment: { kind: "leg", legId: "lon-agh" }, todayISO: "2026-12-01" }).next?.line).toBe("arriving tomorrow");
    expect(view({ moment: { kind: "leg", legId: "home-2" }, todayISO: "2026-12-17" }).next?.line).toBe("back tomorrow");
  });

  it("no Home base names Home", () => {
    expect(view({ stage: "before", moment: { kind: "none" }, todayISO: "2026-11-01", homeName: null }).here).toEqual({
      kind: "pin", name: "Home", line: "At home for now", pips: null,
    });
    expect(view({ moment: { kind: "leg", legId: "home-2" }, todayISO: "2026-12-17", homeName: null }).next?.name).toBe("Home");
  });

  it("one-way trip ends on its last Stop", () => {
    const stops = STOPS.map((s) =>
      s.id === "agh" ? { ...s, departDate: "2026-12-13" } : s.id === "rom" ? { ...s, arriveDate: "2026-12-13", departDate: "2026-12-18" } : s,
    );
    const legs = LEGS.filter((l) => !l.id.startsWith("home"));
    const oneWay = { stops, legs, roundTrip: false };

    expect(view({ ...oneWay, stage: "after", moment: { kind: "none" }, todayISO: "2026-12-20" })).toEqual({
      state: "after",
      pill: "Trip over · 36 days",
      hue: "coral",
      before: { kind: "stop", label: "Before", name: "Aghalee", line: "12 nights", hue: "lilac" },
      here: { kind: "pin", name: "Rome", line: "Where it ended", pips: null },
      next: null,
      lineStart: "edge",
      lineEnd: "here",
      footerRight: "All 35 nights done",
    });

    expect(view({ ...oneWay, currentStopId: "rom", todayISO: "2026-12-18" })).toEqual({
      state: "stop",
      pill: "On the road · Day 36 of 36",
      hue: "pink",
      before: { kind: "stop", label: "Before", name: "Aghalee", line: "12 nights", hue: "lilac" },
      here: { kind: "pin", name: "Rome", line: "Leaving today", pips: ["slept", "slept", "slept", "slept", "slept"] },
      next: null,
      lineStart: "edge",
      lineEnd: "here",
      footerRight: "Last day",
    });

    expect(view({ ...oneWay, currentStopId: "agh", todayISO: "2026-12-05" }).lineEnd).toBe("slot");
  });

  it("is after once the journey home has landed, even during the trip's last day", () => {
    const v = view({ moment: { kind: "home" }, todayISO: "2026-12-18" });
    expect(v).toMatchObject({ state: "after", pill: "Home again · 36 days", footerRight: "All 35 nights done" });
  });

  it("card hue follows the current Stop, coral otherwise", () => {
    expect(view({ currentStopId: "lon" }).hue).toBe("leaf");
    expect(view({ currentStopId: "rom", todayISO: "2026-12-14" }).hue).toBe("pink");
    expect(view({ moment: { kind: "leg", legId: "lon-agh" }, todayISO: "2026-12-01", currentStopId: "agh" }).hue).toBe("coral");
    expect(view({ stage: "before", moment: { kind: "none" }, todayISO: "2026-11-01" }).hue).toBe("coral");
    expect(view({ stage: "after", moment: { kind: "none" }, todayISO: "2026-12-20" }).hue).toBe("coral");
  });

  it("counts a single day to go in the singular", () => {
    expect(view({ stage: "before", moment: { kind: "none" }, todayISO: "2026-11-12" }).pill).toBe("1 day to go");
  });
});

describe("longWordStep", () => {
  it.each([
    ["Aghalee", undefined],
    ["Denpasar", undefined],
    ["Frankfurt", "1"],
    ["Strasbourg", "1"],
    ["Gold Coast", undefined],
    ["Kirchberg in Tirol", "1"],
    ["Berchtesgaden", "2"],
  ])("%s", (name, step) => {
    expect(longWordStep(name)).toBe(step);
  });
});
