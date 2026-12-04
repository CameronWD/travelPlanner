import { describe, it, expect } from "vitest";
import { journeyPhotoGroups } from "./journey-groups";
import type { JournalCard } from "../journal-polaroids";

const card = (dateISO: string, n = 1): JournalCard =>
  ({ key: `${dateISO}:${n}`, dateISO, anchor: `j-${dateISO}-${n}` }) as JournalCard;

const STOPS = [
  { id: "a", name: "Munich", arriveDate: "2026-12-05", departDate: "2026-12-08", sortOrder: 0 },
  { id: "b", name: "Vienna", arriveDate: "2026-12-08", departDate: "2026-12-10", sortOrder: 1 },
  { id: "c", name: "Prague", arriveDate: "2026-12-10", departDate: "2026-12-12", sortOrder: 2 },
];

const keys = (g: { photos: JournalCard[] }) => g.photos.map((p) => p.key);

describe("journeyPhotoGroups", () => {
  const cards = [card("2026-12-11"), card("2026-12-06", 1), card("2026-12-06", 2), card("2026-12-07")];

  it("after the trip: groups and photos run from the start, a photo's day order kept", () => {
    const groups = journeyPhotoGroups(cards, STOPS, "after");
    expect(groups.map((g) => g.stopName)).toEqual(["Munich", "Prague"]);
    expect(keys(groups[0])).toEqual(["2026-12-06:1", "2026-12-06:2", "2026-12-07:1"]);
    expect(keys(groups[1])).toEqual(["2026-12-11:1"]);
  });

  it("during the trip: newest group first, newest photo first, inside a day too", () => {
    const groups = journeyPhotoGroups(cards, STOPS, "during");
    expect(groups.map((g) => g.stopName)).toEqual(["Prague", "Munich"]);
    expect(keys(groups[1])).toEqual(["2026-12-07:1", "2026-12-06:2", "2026-12-06:1"]);
  });

  it("a group carries its Stop's dates and the trip card's colour by Stop order", () => {
    const [munich, prague] = journeyPhotoGroups(cards, STOPS, "after");
    expect(munich).toMatchObject({ arriveDate: "2026-12-05", departDate: "2026-12-08", hue: "sky" });
    expect(prague).toMatchObject({ arriveDate: "2026-12-10", departDate: "2026-12-12", hue: "leaf" });
  });

  it("a Stop with no photos has no group", () => {
    const groups = journeyPhotoGroups(cards, STOPS, "after");
    expect(groups.some((g) => g.stopName === "Vienna")).toBe(false);
  });

  it("one photo makes one group of one", () => {
    const groups = journeyPhotoGroups([card("2026-12-09")], STOPS, "during");
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ stopName: "Vienna", hue: "sun" });
    expect(keys(groups[0])).toEqual(["2026-12-09:1"]);
  });

  it("no photos, no groups", () => {
    expect(journeyPhotoGroups([], STOPS, "during")).toEqual([]);
  });

  it("no Stops at all: one stone group", () => {
    const groups = journeyPhotoGroups([card("2026-12-09")], [], "after");
    expect(groups).toMatchObject([{ stopName: "On the way", hue: "stone", arriveDate: null, departDate: null }]);
  });
});
