import { describe, expect, it } from "vitest";
import { scopeCaption, tonightsStay } from "./view";
import {
  shareStage, dayIndex, stopStatuses, nextStopAfter, shareTally,
  travellersLabel, polaroidTilt, groupDaysByStop, shareSections,
  scheduledShareStops, shareStopNights, buildRouteListStops, staticMapProgress, shareMapFrame,
} from "./view";

const scope = (over: Partial<Parameters<typeof scopeCaption>[0]> = {}) => ({
  includeAccommodation: true,
  includeTransport: true,
  includeDailyPlans: true,
  ...over,
});

describe("scopeCaption", () => {
  it("calls the all-on scope a full itinerary", () => {
    expect(scopeCaption(scope())).toBe("Full itinerary");
  });

  it("calls the all-off scope route & dates only", () => {
    expect(
      scopeCaption(
        scope({
          includeAccommodation: false,
          includeTransport: false,
          includeDailyPlans: false,
        }),
      ),
    ).toBe("Route & dates only");
  });

  it("lists the on dials in a fixed order for a partial scope", () => {
    expect(scopeCaption(scope({ includeTransport: false }))).toBe(
      "Route & dates · Accommodation · Daily plans",
    );
    expect(
      scopeCaption(
        scope({ includeAccommodation: false, includeDailyPlans: false }),
      ),
    ).toBe("Route & dates · Transport");
  });
});

describe("tonightsStay", () => {
  const stay = (checkIn: string, checkOut: string, name = "Hotel") => ({
    checkIn,
    checkOut,
    name,
  });

  it("returns the stay covering tonight", () => {
    const s = stay("2026-12-06", "2026-12-10");
    expect(tonightsStay([s], "2026-12-08")).toBe(s);
  });

  it("includes the check-in day and excludes the check-out day", () => {
    const s = stay("2026-12-06", "2026-12-10");
    expect(tonightsStay([s], "2026-12-06")).toBe(s);
    expect(tonightsStay([s], "2026-12-10")).toBeNull();
  });

  it("prefers the latest check-in when stays genuinely overlap", () => {
    const longStay = stay("2026-12-05", "2026-12-12", "Munich apartment");
    const newStay = stay("2026-12-10", "2026-12-14", "Strasbourg hotel");
    expect(tonightsStay([newStay, longStay], "2026-12-10")).toBe(newStay);
    expect(tonightsStay([newStay, longStay], "2026-12-11")).toBe(newStay);
  });

  it("returns null when nothing covers tonight", () => {
    expect(tonightsStay([stay("2026-12-06", "2026-12-10")], "2026-12-20")).toBeNull();
    expect(tonightsStay([], "2026-12-08")).toBeNull();
  });
});

describe("shareStage", () => {
  it("maps every Phase to a stage", () => {
    expect(shareStage("sketching")).toBe("before");
    expect(shareStage("planning")).toBe("before");
    expect(shareStage("final-prep")).toBe("before");
    expect(shareStage("travelling")).toBe("during");
    expect(shareStage("past")).toBe("after");
  });
});

describe("dayIndex", () => {
  it("counts days inclusively, like describePhase, and nights left to the end", () => {
    expect(dayIndex({ startDate: "2026-12-04", endDate: "2027-01-08", today: "2026-12-12" }))
      .toEqual({ day: 9, total: 36, fraction: 9 / 36, nightsLeft: 27 });
  });
  it("clamps to 1..total", () => {
    expect(dayIndex({ startDate: "2026-12-04", endDate: "2026-12-06", today: "2026-12-01" }).day).toBe(1);
    expect(dayIndex({ startDate: "2026-12-04", endDate: "2026-12-06", today: "2026-12-09" }).day).toBe(3);
  });
});

const still = (currentStopId: string | null) => ({ currentStopId, moving: null, finished: false });
const moving = (fromId: string | null, toId: string | null) => ({ currentStopId: null, moving: { fromId, toId }, finished: false });

describe("stopStatuses", () => {
  const stops = [
    { id: "lon", arriveDate: "2026-12-05" },
    { id: "par", arriveDate: "2026-12-10" },
    { id: "rom", arriveDate: "2026-12-15" },
  ];
  it("marks the current stop, the ones before it past, the ones after future", () => {
    const m = stopStatuses(stops, still("par"), "2026-12-12");
    expect([...m.values()]).toEqual(["past", "current", "future"]);
  });
  it("on a changeover day the arriving stop is current and the departing one past", () => {
    const m = stopStatuses(stops, still("par"), "2026-12-10");
    expect(m.get("lon")).toBe("past");
    expect(m.get("par")).toBe("current");
  });
  const stops3 = [{ id: "a", arriveDate: "2026-12-01" }, { id: "b", arriveDate: "2026-12-05" }, { id: "c", arriveDate: "2026-12-09" }];
  it("finished: every Stop is past", () => {
    expect([...stopStatuses(stops3, { currentStopId: null, moving: null, finished: true }, "2026-12-09").values()]).toEqual(["past", "past", "past"]);
  });
  it("on a Changeover day before leaving, the arriving Stop is still ahead", () => {
    expect([...stopStatuses(stops3, still("a"), "2026-12-05").values()]).toEqual(["current", "future", "future"]);
  });
  it("moving a → b on b's arrive date: a is past, b and c are ahead", () => {
    expect([...stopStatuses(stops3, moving("a", "b"), "2026-12-05").values()]).toEqual(["past", "future", "future"]);
  });
  it("moving home: every Stop is past", () => {
    expect([...stopStatuses(stops3, moving("c", null), "2026-12-12").values()]).toEqual(["past", "past", "past"]);
  });
  it("no clock answer and nothing moving: by date", () => {
    expect([...stopStatuses(stops3, still(null), "2026-12-06").values()]).toEqual(["past", "past", "future"]);
  });
  it("no clock answer and nothing moving: a Stop arriving today is still ahead", () => {
    expect([...stopStatuses(stops3, still(null), "2026-12-01").values()]).toEqual(["future", "future", "future"]);
  });
  it("before the trip everything is future; after it everything is past", () => {
    expect([...stopStatuses(stops, still(null), "2026-11-01").values()]).toEqual(["future", "future", "future"]);
    expect([...stopStatuses(stops, still(null), "2027-02-01").values()]).toEqual(["past", "past", "past"]);
  });
});

describe("nextStopAfter", () => {
  const s = [{ id: "a" }, { id: "b" }];
  it("returns the following stop, or null at the end / without an id", () => {
    expect(nextStopAfter(s, "a")).toEqual({ id: "b" });
    expect(nextStopAfter(s, "b")).toBeNull();
    expect(nextStopAfter(s, null)).toBeNull();
  });
});

describe("shareTally", () => {
  it("counts nights, stops and distinct countries (nulls ignored)", () => {
    expect(shareTally([{ country: "France" }, { country: "France" }, { country: "Italy" }, { country: null }], 35))
      .toEqual({ nights: 35, stops: 4, countries: 2 });
  });
});

describe("travellersLabel", () => {
  it("reads naturally for 1, 2 and many", () => {
    expect(travellersLabel([])).toBe("");
    expect(travellersLabel(["Cameron"], { possessive: true })).toBe("Cameron's trip");
    expect(travellersLabel(["Cameron", "Sam"], { possessive: true })).toBe("Cameron & Sam's trip");
    expect(travellersLabel(["Cameron", "Sam"])).toBe("Cameron & Sam");
    expect(travellersLabel(["A", "B", "C"], { possessive: true })).toBe("A, B & 1 other");
    expect(travellersLabel(["A", "B", "C", "D"])).toBe("A, B & 2 others");
  });
});

describe("polaroidTilt", () => {
  it("is stable for an id and always within ±2°", () => {
    expect(polaroidTilt("2026-12-05:u1")).toBe(polaroidTilt("2026-12-05:u1"));
    for (const id of ["a", "b", "c", "2026-12-05:u1", "x".repeat(40)]) {
      const t = polaroidTilt(id);
      expect(Math.abs(t)).toBeLessThanOrEqual(2);
      expect(t).not.toBe(0);
    }
  });
});

describe("groupDaysByStop", () => {
  it("groups by the day's stop, a gap day joining the stop before it", () => {
    const days = [
      { d: 1, stop: { id: "a" } },
      { d: 2, stop: null },
      { d: 3, stop: { id: "b" } },
    ];
    const g = groupDaysByStop(days, ["a", "b"]);
    expect(g.get("a")!.map((x) => x.d)).toEqual([1, 2]);
    expect(g.get("b")!.map((x) => x.d)).toEqual([3]);
  });
  it("a leading gap day joins the first stop; an unknown stop id is dropped", () => {
    const g = groupDaysByStop([{ stop: null }, { stop: { id: "zz" } }], ["a"]);
    expect(g.get("a")).toHaveLength(1);
  });
});

describe("shareSections (SHARE.md §1 order)", () => {
  const all = { journal: true, recent: true, days: true, map: true, snacks: false };
  it("before", () => {
    expect(shareSections("before", all)).toEqual(["hero", "map", "days", "cta"]);
  });
  it("during", () => {
    expect(shareSections("during", all)).toEqual(["hero", "right-now", "recent", "map", "days", "cta"]);
  });
  it("after: the trip card, every photo, the tally (with the map inside it), the route (spec 2026-12-04 R5)", () => {
    expect(shareSections("after", all)).toEqual(["hero", "journal", "tally", "days", "cta"]);
    expect(shareSections("after", { journal: false, recent: false, days: false, map: false, snacks: false })).toEqual(["hero", "tally", "route", "cta"]);
  });
  it("the recent slot (R2) is during only, and the Journal key stays after only", () => {
    expect(shareSections("before", all)).not.toContain("recent");
    expect(shareSections("after", all)).not.toContain("recent");
    expect(shareSections("during", all)).not.toContain("journal");
  });
  it("the Snack scoreboard follows the recent slot during and the Journal after, never before", () => {
    const withSnacks = { ...all, snacks: true };
    expect(shareSections("during", withSnacks)).toEqual(["hero", "right-now", "recent", "snacks", "map", "days", "cta"]);
    expect(shareSections("after", withSnacks)).toEqual(["hero", "journal", "snacks", "tally", "days", "cta"]);
    expect(shareSections("before", withSnacks)).not.toContain("snacks");
    expect(shareSections("during", all)).not.toContain("snacks");
    expect(shareSections("after", all)).not.toContain("snacks");
  });
  it("skips what the link or the data hides", () => {
    expect(shareSections("during", { journal: false, recent: false, days: false, map: false, snacks: false }))
      .toEqual(["hero", "right-now", "route", "cta"]);
  });
});

describe("rough Stops on Share (ADR 0073)", () => {
  const rough = { id: "r", name: "Bali", country: "Indonesia", placeId: null, lat: null, lng: null, sortOrder: 2, timezone: "UTC", arriveDate: null, departDate: null, nights: 4 };
  const dated = { ...rough, id: "d", sortOrder: 1, arriveDate: "2026-11-04", departDate: "2026-11-05", nights: null };
  it("scheduledShareStops keeps only dated Stops", () => {
    expect(scheduledShareStops([rough, dated]).map((s) => s.id)).toEqual(["d"]);
  });
  it("shareStopNights reads dates when present, else the rough nights, else 0", () => {
    expect(shareStopNights(dated)).toBe(1);
    expect(shareStopNights(rough)).toBe(4);
    expect(shareStopNights({ arriveDate: null, departDate: null, nights: null })).toBe(0);
  });
  it("buildRouteListStops keeps rough Stops in plan order with their nights", () => {
    const out = buildRouteListStops([dated, rough], new Map([["d", "past"]]));
    expect(out.map((s) => [s.id, s.nights, s.status])).toEqual([["d", 1, "past"], ["r", 4, "future"]]);
  });
  it("shareTally counts rough Stops", () => {
    expect(shareTally([rough, dated], 5).stops).toBe(2);
  });
});

describe("staticMapProgress", () => {
  const stopIds = ["a", "b", "c", "d"];
  const base = { stopIds, where: still(null) };
  it("is undefined before the trip", () => {
    expect(staticMapProgress({ ...base, stage: "before" })).toBeUndefined();
  });
  it("has every leg travelled after the trip", () => {
    expect(staticMapProgress({ ...base, stage: "after" })).toEqual({ travelled: 3, hereId: null, moving: null });
    expect(staticMapProgress({ ...base, stage: "after", stopIds: [] })).toEqual({ travelled: 0, hereId: null, moving: null });
  });
  it("marks the leg being travelled", () => {
    expect(staticMapProgress({ ...base, stage: "during", where: moving("b", "c") })).toEqual({
      travelled: 1, hereId: null, moving: { fromId: "b", toId: "c" },
    });
  });
  it("starts from nothing on a leg from Home", () => {
    expect(staticMapProgress({ ...base, stage: "during", where: moving(null, "a") })).toEqual({
      travelled: 0, hereId: null, moving: { fromId: null, toId: "a" },
    });
  });
  it("has everything travelled on a leg home", () => {
    expect(staticMapProgress({ ...base, stage: "during", where: moving("d", null) })).toEqual({
      travelled: 3, hereId: null, moving: { fromId: "d", toId: null },
    });
  });
  it("marks the Stop the Travellers are in", () => {
    expect(staticMapProgress({ ...base, stage: "during", where: still("c") })).toEqual({
      travelled: 2, hereId: "c", moving: null,
    });
  });
  it("finished during the trip reads as after", () => {
    expect(staticMapProgress({ stage: "during", stopIds: ["a", "b", "c"], where: { currentStopId: null, moving: null, finished: true } })).toEqual({ travelled: 2, hereId: null, moving: null });
  });
  it("moving from a Stop the frame dropped: travelled never goes negative", () => {
    expect(staticMapProgress({ stage: "during", stopIds: ["b", "c"], where: moving("a", "b") })!.travelled).toBe(0);
  });
  it("with no Stop current and nothing moving, the legs up to the last Stop done are travelled, with no here", () => {
    expect(staticMapProgress({ ...base, stage: "during", travelledToId: "c" })).toEqual({ travelled: 2, hereId: null, moving: null });
    expect(staticMapProgress({ ...base, stage: "during", travelledToId: null })).toEqual({ travelled: 0, hereId: null, moving: null });
  });
  it("counts nothing travelled when the current Stop is not located", () => {
    expect(staticMapProgress({ ...base, stage: "during", where: still("zzz") })).toEqual({
      travelled: 0, hereId: "zzz", moving: null,
    });
  });
});

describe("shareMapFrame", () => {
  const stop = (id: string, lat: number, lng: number, sortOrder: number, nights = 2) => ({ id, name: id, lat, lng, nights, sortOrder });
  const denpasar = stop("denpasar", -8.65, 115.2, 0, 3);
  const munich = stop("munich", 48.14, 11.58, 1);
  const paris = stop("paris", 48.86, 2.35, 2);
  const london = stop("london", 51.51, -0.13, 3);
  const rome = stop("rome", 41.9, 12.5, 4);
  const all = [denpasar, munich, paris, london, rome];
  const europe = [munich, paris, london, rome];
  const ids = (xs: { id: string }[]) => xs.map((s) => s.id);

  it("frames the cluster the focus Stop is in", () => {
    const r = shareMapFrame(all, "london");
    expect(ids(r.main)).toEqual(ids(europe));
    expect(ids(r.offFrame)).toEqual(["denpasar"]);
  });
  it("a focus alone in its cluster gets the Main cluster and is named off the frame", () => {
    const r = shareMapFrame(all, "denpasar");
    expect(ids(r.main)).toEqual(ids(europe));
    expect(ids(r.offFrame)).toEqual(["denpasar"]);
  });
  it("a focus alone when every cluster is a single Stop keeps the whole route", () => {
    const pair = [denpasar, munich];
    const r = shareMapFrame(pair, "denpasar");
    expect(ids(r.main)).toEqual(ids(pair));
    expect(r.offFrame).toEqual([]);
  });
  it("a focus naming no located Stop gives the Main cluster", () => {
    const r = shareMapFrame(all, "nowhere");
    expect(ids(r.main)).toEqual(ids(europe));
    expect(ids(r.offFrame)).toEqual(["denpasar"]);
  });
  it("no focus gives the Main cluster", () => {
    const r = shareMapFrame(all, null);
    expect(ids(r.main)).toEqual(ids(europe));
    expect(ids(r.offFrame)).toEqual(["denpasar"]);
  });
  it("one cluster leaves nothing off the frame", () => {
    const r = shareMapFrame(europe, null);
    expect(ids(r.main)).toEqual(ids(europe));
    expect(r.offFrame).toEqual([]);
  });
  it("a single Stop is the frame", () => {
    const r = shareMapFrame([paris], null);
    expect(ids(r.main)).toEqual(["paris"]);
    expect(r.offFrame).toEqual([]);
  });
});
