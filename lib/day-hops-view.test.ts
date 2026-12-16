import { describe, it, expect } from "vitest";
import { buildDayHopsView, type DayHopsViewInput } from "@/lib/day-hops-view";

const DATE = "2026-12-11";

const stop = { id: "s1", name: "Strasbourg", timezone: "Europe/Paris", lat: 48.5734, lng: 7.7521, localTravelMode: null };
const hotel = { id: "a1", stopId: "s1", name: "Hotel", checkIn: "2026-12-10", checkOut: "2026-12-14", lat: 48.5, lng: 7.7 };

const item = (id: string, startTime: string | null, endTime: string | null, lng: number | null, sortOrder = 0) => ({
  id,
  title: `Item ${id}`,
  date: DATE,
  startTime,
  endTime,
  sortOrder,
  stopId: "s1",
  lat: lng === null ? null : 48.5795,
  lng,
  endLat: null,
  endLng: null,
});

const input = (items: ReturnType<typeof item>[], over: Partial<DayHopsViewInput> = {}): DayHopsViewInput => ({
  rows: {
    trip: { drivingWindingFactor: 1.3, drivingAvgSpeedKph: 50 },
    items,
    stops: [stop],
    transports: [],
    accommodations: [hotel],
  } as unknown as DayHopsViewInput["rows"],
  date: DATE,
  travel: new Map(),
  hopModes: new Map(),
  markedFine: [],
  ...over,
});

const three = [item("a", "09:00", "10:00", 7.75), item("b", "10:05", "11:00", 7.77), item("c", "15:00", "16:00", 7.8)];

describe("buildDayHopsView", () => {
  it("returns a hop for each consecutive pair in start-time order, and a start hop from the stay", () => {
    const { hops } = buildDayHopsView(input([three[2], three[0], three[1]]));
    const plan = hops.filter((h) => !h.start);
    expect(plan.map((h) => [h.fromItemId, h.toItemId])).toEqual([["a", "b"], ["b", "c"]]);
    const start = hops.filter((h) => h.start);
    expect(start).toHaveLength(1);
    expect(start[0]).toMatchObject({ start: true, fromItemId: "a1", toItemId: "a", fromTitle: "Hotel", toTitle: "Item a" });
  });

  it("names no Skipped Item: no hop, warning or start hop touches it", () => {
    const skipped = (it: ReturnType<typeof item>) => ({ ...it, skipped: true });
    const view = buildDayHopsView(input([skipped(three[0]), skipped(three[1]), three[2]] as never));
    expect(view.hops.filter((h) => !h.start)).toEqual([]);
    expect(view.hops.filter((h) => h.start).map((h) => h.toItemId)).toEqual(["c"]);
    expect(view.feasibility).toEqual([]);
    const mid = buildDayHopsView(input([three[0], skipped(three[1]), three[2]] as never));
    expect(mid.hops.filter((h) => !h.start).map((h) => [h.fromItemId, h.toItemId])).toEqual([["a", "c"]]);
    expect(JSON.stringify(mid)).not.toContain("Item b");
  });

  it("keeps the hop into an Unplanned Item but raises no feasibility warning for it", () => {
    const view = buildDayHopsView(input([three[0], { ...three[1], unplanned: true }, three[2]] as never));
    expect(view.hops.filter((h) => !h.start).map((h) => [h.fromItemId, h.toItemId])).toEqual([["a", "b"], ["b", "c"]]);
    expect(view.feasibility).toEqual([]);
  });

  it("lists a tight pair in feasibility with its between", () => {
    const { feasibility, markedFine } = buildDayHopsView(input(three));
    expect(markedFine).toEqual([]);
    expect(feasibility).toHaveLength(1);
    expect(feasibility[0].fine.between).toEqual({ from: expect.any(String), to: expect.any(String) });
    expect(feasibility[0].fine.between.from).toContain("Item a");
  });

  it("moves a marked-fine pair out of feasibility and into markedFine with its between", () => {
    const [flag] = buildDayHopsView(input(three)).feasibility;
    const view = buildDayHopsView(
      input(three, { markedFine: [{ flagId: flag.fine.flagId, fingerprint: flag.fine.fingerprint, createdAt: new Date(0), markedByName: "Sam" }] }),
    );
    expect(view.feasibility).toEqual([]);
    expect(view.markedFine).toEqual([{ flagId: flag.fine.flagId, message: flag.message, markedByName: "Sam", between: flag.fine.between }]);
  });

  it("on a day before today keeps the hops but carries no warning and no marked-fine line", () => {
    const [flag] = buildDayHopsView(input(three)).feasibility;
    const fine = [{ flagId: flag.fine.flagId, fingerprint: flag.fine.fingerprint, createdAt: new Date(0), markedByName: "Sam" }];
    const live = buildDayHopsView(input(three, { markedFine: fine }));
    expect(live.markedFine).toHaveLength(1);
    const past = buildDayHopsView(input(three, { markedFine: fine, today: "2026-12-12" }));
    expect(past.feasibility).toEqual([]);
    expect(past.markedFine).toEqual([]);
    expect(past.hops).toEqual(live.hops);
    expect(buildDayHopsView(input(three, { today: DATE })).feasibility).toHaveLength(1);
    expect(buildDayHopsView(input(three, { today: null })).feasibility).toHaveLength(1);
  });

  it("returns three empty arrays for a day with no located Items", () => {
    expect(buildDayHopsView(input([item("a", "09:00", "10:00", null), item("b", "10:05", "11:00", null)]))).toEqual({ hops: [], feasibility: [], markedFine: [] });
  });

  it("a masked Surprise Item (title only, no location, as readDayRows hands it over) is never an end of a hop", () => {
    const masked = { ...item("m", "10:30", "11:30", null), title: "Surprise" };
    const { hops, feasibility } = buildDayHopsView(input([three[0], masked, three[2]]));
    const ends = hops.flatMap((h) => [h.fromItemId, h.toItemId]);
    expect(ends).not.toContain("m");
    expect(hops.some((h) => h.fromTitle === "Surprise" || h.toTitle === "Surprise")).toBe(false);
    expect(feasibility.flatMap((f) => [f.fine.between.from, f.fine.between.to])).not.toContain("Surprise");
  });
});
