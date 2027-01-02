import { describe, expect, it } from "vitest";

import { buildWrapped } from "./build";
import type { WrappedEntry, WrappedInput, WrappedItem, WrappedLeg, WrappedPerson, WrappedSnack } from "./types";

const sam: WrappedPerson = { id: "sam", name: "Sam", initial: "S" };
const alex: WrappedPerson = { id: "alex", name: "Alex", initial: "A" };
const jo: WrappedPerson = { id: "jo", name: "Jo", initial: "J" };

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

const entry = (n: number, authorId: string): WrappedEntry => ({
  date: day(n),
  authorId,
  caption: "A day out",
  photo: { url: `${n}-${authorId}`, smallUrl: `${n}-${authorId}-small` },
});

const snack = (name: string, n: number, scores: [number | null, number | null]): WrappedSnack => ({
  id: name,
  date: day(n),
  name,
  stopId: "munich",
  createdAt: `${day(n)}T12:00:00.000Z`,
  photo: null,
  verdicts: [
    { authorId: "sam", score: scores[0], comment: "" },
    { authorId: "alex", score: scores[1], comment: "" },
  ],
});

const leg = (fromStopId: string | null, toStopId: string | null): WrappedLeg => ({
  mode: "TRAIN",
  fromStopId,
  toStopId,
  from: { lat: 48.1, lng: 11.6 },
  to: { lat: 48.2, lng: 16.4 },
  depAt: null,
  arrAt: null,
});

const item = (title: string): WrappedItem => ({ date: day(2), title, startTime: null, category: "ACTIVITY" });

const input = (over: Partial<WrappedInput> = {}): WrappedInput => ({
  audience: "traveller",
  trip: { name: "Christmas markets", startDate: day(1), endDate: day(25), homeName: null },
  people: [sam, alex],
  stops: [
    { id: "munich", name: "Munich", arriveDate: day(1), departDate: day(12), tone: "sky" },
    { id: "vienna", name: "Vienna", arriveDate: day(12), departDate: day(25), tone: "sun" },
  ],
  legs: [leg("munich", "vienna"), leg("vienna", null)],
  journal: [1, 2, 3, 4].flatMap((n) => [entry(n, "sam"), entry(n, "alex")]),
  snacks: [
    snack("Glühwein", 1, [9, 3]),
    ...Array.from({ length: 8 }, (_, i) => snack(`Snack ${i}`, i + 2, [8, 7])),
  ],
  items: [item("Market"), item("Museum"), item("Dinner")],
  ...over,
});

const keys = (i: WrappedInput) => buildWrapped(i).cards.map((c) => c.key);
const openingLine = (i: WrappedInput) => {
  const [card] = buildWrapped(i).cards;
  return card.key === "opening" ? card.line : null;
};

describe("buildWrapped", () => {
  it("puts every card in order for two people", () => {
    expect(keys(input())).toEqual([
      "opening", "route", "numbers", "journal", "same-day", "snack-joint", "snack-top", "snack-top",
      "snack-bottom", "split", "ate-best", "busiest", "closing",
    ]);
  });

  it("drops the Snack cards with no Snacks", () => {
    expect(keys(input({ snacks: [] }))).toEqual([
      "opening", "route", "numbers", "journal", "same-day", "busiest", "closing",
    ]);
  });

  it("drops the cards that need two people for one person", () => {
    const shown = keys(input({ people: [sam] }));
    expect(shown).not.toContain("same-day");
    expect(shown).not.toContain("snack-joint");
    expect(shown).not.toContain("split");
    expect(shown.filter((k) => k === "snack-top")).toHaveLength(1);
  });

  it("takes the people it is given, one with nothing to show included", () => {
    expect(buildWrapped(input({ people: [sam, alex, jo] })).people).toEqual([sam, alex, jo]);
  });

  it("still opens, routes and closes on a nearly empty Trip", () => {
    const empty = { stops: [], journal: [], snacks: [] };
    expect(keys(input({ ...empty, legs: [], items: [] }))).toEqual(["opening", "route", "closing"]);
    expect(keys(input({ ...empty, legs: null, items: null }))).toEqual(["opening", "route", "closing"]);
  });

  it("shows no Snack card when every Verdict is Skipped and nobody takes part", () => {
    const skipped = Array.from({ length: 9 }, (_, i) => snack(`Snack ${i}`, i + 1, [null, null]));
    const built = buildWrapped(input({ people: [], journal: [], snacks: skipped, legs: [], items: [] }));
    expect(built.people).toEqual([]);
    expect(built.cards.map((c) => c.key)).toEqual(["opening", "route", "closing"]);
  });

  it("names the argument only when there is a split card", () => {
    expect(openingLine(input())).toMatch(/and one argument about Glühwein\.$/);
    expect(openingLine(input({ snacks: [] }))).toBe("24 nights and 2 Stops.");
  });
});
