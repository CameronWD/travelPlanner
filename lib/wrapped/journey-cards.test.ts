import { describe, expect, it } from "vitest";

import { COPY } from "./copy";
import { busiestCard, EARTH_KM, numbersCard, routeCard, SPEED_KMH } from "./journey-cards";
import type { WrappedEntry, WrappedInput, WrappedItem, WrappedLeg, WrappedPerson, WrappedStop } from "./types";

const A: WrappedPerson = { id: "a", name: "Sam", initial: "S" };
const B: WrappedPerson = { id: "b", name: "Alex", initial: "A" };
const PEOPLE = [A, B];

const stop = (id: string, arriveDate: string, departDate: string, tone: WrappedStop["tone"]): WrappedStop => ({
  id,
  name: id.toUpperCase(),
  arriveDate,
  departDate,
  tone,
});
const STOPS = [
  stop("paris", "2026-12-01", "2026-12-04", "sky"),
  stop("munich", "2026-12-04", "2026-12-12", "lilac"),
  stop("vienna", "2026-12-12", "2026-12-15", "leaf"),
];

const at = (km: number) => ({ lat: 0, lng: km / ((6371 * Math.PI) / 180) });

const leg = (mode: string, km: number, extra: Partial<WrappedLeg> = {}): WrappedLeg => ({
  mode,
  fromStopId: null,
  toStopId: null,
  from: at(0),
  to: at(km),
  depAt: null,
  arrAt: null,
  ...extra,
});
const between = (a: string, b: string) => ({ fromStopId: a, toStopId: b });
const timed = (minutes: number) => ({
  depAt: new Date("2026-12-01T14:00:00Z"),
  arrAt: new Date(Date.parse("2026-12-01T14:00:00Z") + minutes * 60_000),
});

const photo = (id: string) => ({ url: `/${id}`, smallUrl: `/${id}-s` });
const entry = (date: string, authorId: string, id: string, caption = ""): WrappedEntry => ({
  date,
  authorId,
  caption,
  photo: photo(id),
});
const item = (date: string, title: string, startTime: string | null = null, category = "FOOD"): WrappedItem => ({
  date,
  title,
  startTime,
  category,
});

const input = (over: Partial<WrappedInput> = {}): WrappedInput => ({
  audience: "traveller",
  trip: { name: "T", startDate: "2026-12-01", endDate: "2026-12-15", homeName: "Gold Coast" },
  people: PEOPLE,
  stops: STOPS,
  legs: [],
  journal: [],
  snacks: [],
  items: [],
  ...over,
});

describe("routeCard", () => {
  it("puts a leg row only where exactly one leg joins consecutive Stops", () => {
    const card = routeCard(input({ legs: [leg("TRAIN", 460, between("paris", "munich"))] }), PEOPLE);
    expect(card.rows.map((r) => r.kind)).toEqual(["stop", "leg", "stop", "stop"]);
    expect(card.rows[1]).toEqual({ kind: "leg", label: "Train · 460 km" });
    expect(card.rows[0]).toEqual({ kind: "stop", name: "PARIS", nights: 3, tone: "sky", photo: null });
  });

  it("has no leg row when two legs join the Stops, even if one cannot be measured", () => {
    const legs = [
      leg("TRAIN", 460, between("paris", "munich")),
      leg("BUS", 460, { ...between("paris", "munich"), from: null }),
    ];
    expect(routeCard(input({ legs }), PEOPLE).rows.map((r) => r.kind)).toEqual(["stop", "stop", "stop"]);
  });

  it("has no leg row for a single unmeasurable leg or a leg within one Stop", () => {
    const legs = [
      leg("TRAIN", 460, { ...between("paris", "munich"), to: null }),
      leg("FERRY", 0, between("munich", "munich")),
    ];
    const card = routeCard(input({ legs }), PEOPLE);
    expect(card.rows.map((r) => r.kind)).toEqual(["stop", "stop", "stop"]);
    expect(card.modeLine).toBe("1 train · 1 ferry");
  });

  it("uses the earliest photo at each Stop, A's on a same-day tie", () => {
    const journal = [
      entry("2026-12-03", "a", "late"),
      entry("2026-12-02", "b", "b-first"),
      entry("2026-12-02", "a", "a-first"),
      entry("2026-12-04", "b", "changeover"),
      entry("2026-12-13", "stranger", "ignored"),
    ];
    const card = routeCard(input({ journal }), PEOPLE);
    expect(card.rows.map((r) => (r.kind === "stop" ? (r.photo?.url ?? null) : ""))).toEqual([
      "/a-first",
      "/changeover",
      null,
    ]);
  });

  it("counts legs by mode, largest first, leaving out OTHER", () => {
    const legs = [leg("FLIGHT", 900), leg("TRAIN", 100), leg("OTHER", 5), leg("TRAIN", 100, { from: null })];
    expect(routeCard(input({ legs }), PEOPLE).modeLine).toBe("2 trains · 1 flight");
    expect(routeCard(input({ legs: [leg("OTHER", 5)] }), PEOPLE).modeLine).toBeNull();
    expect(routeCard(input(), PEOPLE).modeLine).toBeNull();
  });

  it("shows no legs when Transport is not read", () => {
    const card = routeCard(input({ legs: null }), PEOPLE);
    expect(card.rows.every((r) => r.kind === "stop")).toBe(true);
    expect(card.modeLine).toBeNull();
  });
});

describe("numbersCard", () => {
  const card = (legs: WrappedLeg[]) => numbersCard(input({ legs }))!;

  it("has fixed speeds and an Earth", () => {
    expect(SPEED_KMH).toEqual({ FLIGHT: 800, TRAIN: 110, BUS: 60, CAR: 70, FERRY: 6, WALK: 5 });
    expect(EARTH_KM).toBe(40075);
  });

  it("drops with fewer than two measurable legs", () => {
    expect(numbersCard(input({ legs: null }))).toBeNull();
    expect(numbersCard(input({ legs: [leg("TRAIN", 100), leg("TRAIN", 100, { from: null })] }))).toBeNull();
  });

  it("uses real times and has no footnote", () => {
    const flight = leg("FLIGHT", 16300, timed(20 * 60 + 30));
    const result = card([flight, flight]);
    expect(result.tiles).toEqual([
      { big: "41 h", label: "in the air", small: "2 flights, 32,600 km", tone: "sky" },
    ]);
    expect(result.footnote).toBeNull();
    expect(result.total).toBe("32,600 km");
    expect(result.homeName).toBe("Gold Coast");
    expect(result.earthPct).toBe(81);
    expect(result.earthLine).toBe(COPY.numbers.earth(32600 / EARTH_KM));
  });

  it("estimates a leg with no times", () => {
    const result = card([leg("TRAIN", 220), leg("TRAIN", 220, timed(60))]);
    expect(result.tiles[0].big).toBe("≈3 h");
    expect(result.footnote).toBe(COPY.numbers.footnote);
    expect(card([leg("FERRY", 4), leg("OTHER", 1)]).tiles[0].big).toBe("≈40 min");
  });

  it("estimates a leg that arrives before it leaves", () => {
    expect(card([leg("TRAIN", 220, timed(-90)), leg("OTHER", 1)]).tiles[0].big).toBe("≈2 h");
  });

  it("leaves unmeasurable legs out and counts OTHER as distance only", () => {
    const result = card([leg("TRAIN", 100), leg("OTHER", 50), leg("BUS", 999, { from: null })]);
    expect(result.total).toBe("150 km");
    expect(result.tiles.map((t) => t.label)).toEqual(["on trains"]);
  });

  it("shows at most four modes, largest distance first, and footnotes only what is shown", () => {
    const real = (mode: string, km: number) => leg(mode, km, timed(120));
    const result = card([
      leg("WALK", 5),
      real("BUS", 200),
      real("FLIGHT", 900),
      real("CAR", 100),
      real("TRAIN", 500),
    ]);
    expect(result.tiles.map((t) => t.label)).toEqual(["in the air", "on trains", "on buses", "in a car"]);
    expect(result.tiles.map((t) => t.tone)).toEqual(["sky", "sun", "leaf", "lilac"]);
    expect(result.footnote).toBeNull();
  });

  it("names longest and shortest between two Stops only", () => {
    const result = card([
      leg("FLIGHT", 9000, { toStopId: "paris" }),
      leg("TRAIN", 460, between("paris", "munich")),
      leg("TRAIN", 150, between("munich", "vienna")),
      leg("CAR", 2, between("munich", "nowhere")),
    ]);
    expect(result.tiles.slice(-2)).toEqual([
      { big: "460 km", label: "longest leg", small: COPY.numbers.fromTo("PARIS", "MUNICH"), tone: "lilac" },
      { big: "150 km", label: "shortest leg", small: COPY.numbers.fromTo("MUNICH", "VIENNA"), tone: "pink" },
    ]);
  });

  it("counts a leg within one Stop but never names it longest or shortest", () => {
    const result = card([
      leg("TRAIN", 460, between("paris", "munich")),
      leg("TRAIN", 150, between("munich", "vienna")),
      leg("FERRY", 0, { ...between("munich", "munich"), ...timed(40) }),
    ]);
    expect(result.tiles.find((t) => t.label === "on a ferry")).toMatchObject({ big: "40 min", small: "1 ferry" });
    expect(result.tiles.slice(-2).map((t) => t.small)).toEqual(["PARIS → MUNICH", "MUNICH → VIENNA"]);
  });

  it("treats a leg to an unknown Stop as distance only", () => {
    const legs = [
      leg("TRAIN", 460, between("paris", "munich")),
      leg("CAR", 900, between("munich", "hidden")),
    ];
    const result = card(legs);
    expect(result.total).toBe("1,360 km");
    expect(result.tiles.map((t) => t.label)).toEqual(["in a car", "on trains", "longest leg"]);
    expect(result.tiles[2].small).toBe("PARIS → MUNICH");
    expect(routeCard(input({ legs }), PEOPLE).rows.filter((r) => r.kind === "leg")).toHaveLength(1);
  });

  it("takes the next unused tones after four mode tiles", () => {
    const result = card([
      leg("FLIGHT", 900, between("paris", "munich")),
      leg("TRAIN", 500, between("munich", "vienna")),
      leg("BUS", 200),
      leg("CAR", 100),
    ]);
    expect(result.tiles.slice(-2).map((t) => t.tone)).toEqual(["pink", "teal"]);
  });

  it("has a longest and no shortest with one Stop-to-Stop leg", () => {
    const result = card([leg("TRAIN", 460, between("paris", "munich")), leg("TRAIN", 100)]);
    expect(result.tiles.map((t) => t.label)).toEqual(["on trains", "longest leg"]);
  });

  it("caps the bar and counts times round", () => {
    const result = card([leg("FLIGHT", 19000), leg("FLIGHT", 19000), leg("FLIGHT", 19000)]);
    expect(result.earthPct).toBe(100);
    expect(result.earthLine).toContain("1.4 times round");
  });

  it("never prints NaN", () => {
    const at0 = new Date("2026-12-01T14:00:00Z");
    const result = card([
      leg("WALK", 0),
      leg("BUS", 60, { depAt: at0 }),
      leg("CAR", 70, { arrAt: at0 }),
      leg("TRAIN", 110, { depAt: at0, arrAt: at0 }),
      leg("OTHER", 0),
      leg("SOMETHING", 0, between("paris", "munich")),
    ]);
    expect(JSON.stringify(result)).not.toContain("NaN");
    expect(Number.isFinite(result.earthPct)).toBe(true);
    expect(result.tiles.map((t) => t.big)).toEqual(["≈1 h", "≈1 h", "≈1 h", "0 km"]);
  });

  it("gives no tile to a mode that rounds to no time, but still counts it", () => {
    const legs = [leg("TRAIN", 460), leg("TRAIN", 150), leg("WALK", 0)];
    expect(card(legs).tiles.map((t) => t.label)).toEqual(["on trains"]);
    expect(routeCard(input({ legs }), PEOPLE).modeLine).toBe("2 trains · 1 walk");
  });
});

describe("busiestCard", () => {
  const many = (date: string, n: number) =>
    Array.from({ length: n }, (_, i) => item(date, `${date}-${i}`, `${String(8 + i).padStart(2, "0")}:00`));

  it("drops without a date of three Items", () => {
    expect(busiestCard(input({ items: null }), PEOPLE)).toBeNull();
    expect(busiestCard(input({ items: many("2026-12-11", 2) }), PEOPLE)).toBeNull();
  });

  it("picks the fullest date, the earlier on a tie", () => {
    const card = busiestCard(input({ items: [...many("2026-12-13", 3), ...many("2026-12-11", 3)] }), PEOPLE)!;
    expect(card.heading).toBe("Friday 11 December, MUNICH. 3 things.");
    expect(card.tone).toBe("lilac");
    const fuller = busiestCard(input({ items: [...many("2026-12-11", 3), ...many("2026-12-13", 4)] }), PEOPLE)!;
    expect(fuller.heading).toBe("Sunday 13 December, VIENNA. 4 things.");
  });

  it("is coral with no Stop on a Gap day", () => {
    const card = busiestCard(input({ items: many("2026-12-20", 3) }), PEOPLE)!;
    expect(card.tone).toBe("coral");
    expect(card.heading).toBe("Sunday 20 December. 3 things.");
  });

  it("lists timed rows first in time order, then untimed", () => {
    const items = [
      item("2026-12-11", "untimed one", null, "SIGHTSEEING"),
      item("2026-12-11", "late", "15:00"),
      item("2026-12-11", "untimed two", null, "MYSTERY"),
      item("2026-12-11", "early", "08:30"),
    ];
    const card = busiestCard(input({ items }), PEOPLE)!;
    expect(card.rows).toEqual([
      { time: "08:30", title: "early", category: "Food & Drink" },
      { time: "15:00", title: "late", category: "Food & Drink" },
      { time: null, title: "untimed one", category: "Sightseeing" },
      { time: null, title: "untimed two", category: "MYSTERY" },
    ]);
  });

  it("shows nine rows, or eight and the rest counted", () => {
    const nine = busiestCard(input({ items: many("2026-12-11", 9) }), PEOPLE)!;
    expect(nine.rows).toHaveLength(9);
    expect(nine.more).toBeNull();
    const eleven = busiestCard(input({ items: many("2026-12-11", 11) }), PEOPLE)!;
    expect(eleven.rows).toHaveLength(8);
    expect(eleven.more).toBe("+ 3 more");
    expect(eleven.heading).toContain("11 things.");
  });

  it("shows that date's photos captioned with the name alone", () => {
    const journal = [
      entry("2026-12-11", "b", "b1", "surfers"),
      entry("2026-12-11", "a", "a1"),
      entry("2026-12-10", "a", "other-day"),
      entry("2026-12-11", "stranger", "ignored"),
    ];
    const card = busiestCard(input({ items: many("2026-12-11", 3), journal }), PEOPLE)!;
    expect(card.polaroids).toEqual([
      { photo: photo("a1"), tone: "lilac", caption: "Sam", alt: "Sam" },
      { photo: photo("b1"), tone: "lilac", caption: "Alex", alt: "surfers" },
    ]);
  });
});
