import { describe, expect, it } from "vitest";

import { closingCard, entriesInOrder, journalCard, openingCard, sameDayCard } from "./photo-cards";
import type { WrappedEntry, WrappedInput, WrappedPerson, WrappedStop } from "./types";

const a: WrappedPerson = { id: "a", name: "Sam", initial: "S" };
const b: WrappedPerson = { id: "b", name: "Alex", initial: "A" };
const c: WrappedPerson = { id: "c", name: "Jo", initial: "J" };

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

const entry = (date: string, authorId: string, caption = "", url = `${date}-${authorId}`): WrappedEntry => ({
  date,
  authorId,
  caption,
  photo: { url, smallUrl: `${url}-small` },
});

const stops: WrappedStop[] = [
  { id: "one", name: "Munich", arriveDate: day(1), departDate: day(3), tone: "sky" },
  { id: "two", name: "Vienna", arriveDate: day(5), departDate: day(25), tone: "sun" },
];

const input = (journal: WrappedEntry[]): WrappedInput => ({
  audience: "traveller",
  trip: { name: "Christmas markets", startDate: day(1), endDate: day(25), homeName: null },
  people: [a, b, c],
  stops,
  legs: null,
  journal,
  snacks: [],
  items: null,
});

const run = (n: number) => Array.from({ length: n }, (_, i) => entry(day(i + 1), "a", "", `p${i}`));

describe("entriesInOrder", () => {
  it("orders by date then people, and ignores anyone not taking part", () => {
    const journal = [entry(day(2), "a"), entry(day(1), "b"), entry(day(1), "c"), entry(day(1), "a")];
    expect(entriesInOrder(input(journal), [a, b]).map((e) => `${e.date} ${e.authorId}`)).toEqual([
      `${day(1)} a`,
      `${day(1)} b`,
      `${day(2)} a`,
    ]);
  });
});

describe("openingCard", () => {
  it("samples 12 photos evenly", () => {
    const journal = Array.from({ length: 30 }, (_, i) =>
      entry(day(Math.floor(i / 2) + 1), i % 2 ? "b" : "a", "", `p${i}`),
    );
    const card = openingCard(input(journal), [a, b], null);
    expect(card.photos.map((p) => p.photo?.url)).toEqual(
      [0, 2, 5, 7, 10, 12, 15, 17, 20, 22, 25, 27].map((i) => `p${i}`),
    );
    expect(card.photos[0]).toEqual({
      photo: { url: "p0", smallUrl: "p0-small" },
      tone: "sky",
      caption: null,
      alt: "Sam, 1 Dec",
    });
  });

  it("shows every photo when there are few", () => {
    expect(openingCard(input(run(5)), [a], null).photos).toHaveLength(5);
  });

  it("falls back to the Stop tones and words the argument", () => {
    expect(openingCard(input([]), [a, b], "Glühwein")).toEqual({
      key: "opening",
      tone: "coral",
      title: "Christmas markets",
      byline: "Sam & Alex · Tue 1 Dec – Fri 25 Dec",
      line: "24 nights, 2 Stops and one argument about Glühwein.",
      photos: [],
      fallbackTones: ["sky", "sun"],
    });
  });

  it("leaves no dangling separator when nobody takes part", () => {
    expect(openingCard(input([]), [], null).byline).toBe("Tue 1 Dec – Fri 25 Dec");
  });
});

describe("journalCard", () => {
  const journal = [1, 2, 3, 4].flatMap((d) => [entry(day(d), "a"), entry(day(d), "b")]);

  it("drops under 8 photos", () => {
    const stray = entry(day(5), "c");
    expect(journalCard(input([...journal.slice(0, 7), stray]), [a, b])).toBeNull();
  });

  it("shows every photo with a legend and a foot", () => {
    const card = journalCard(input([...journal.slice(0, 7), entry(day(5), "a")]), [a, b]);
    expect(card?.photos).toHaveLength(8);
    expect(card?.photos.find((p) => p.alt === "Sam, 4 Dec")?.tone).toBeNull();
    expect(card?.legend).toEqual([
      { name: "Munich", tone: "sky" },
      { name: "Vienna", tone: "sun" },
    ]);
    expect(card?.foot).toBe("8 photos over 5 days.");
  });
});

describe("sameDayCard", () => {
  it("picks the longest combined captions, later date on a tie", () => {
    const journal = [
      entry(day(17), "b", "four"),
      entry(day(17), "a", "four"),
      entry(day(6), "a", "four"),
      entry(day(6), "b", "four"),
      entry(day(20), "a", "x"),
      entry(day(20), "b", "x"),
      entry(day(22), "a", "a very long caption with nobody else that day"),
    ];
    const card = sameDayCard(input(journal), [a, b]);
    expect(card).toMatchObject({
      key: "same-day",
      tone: "sun",
      heading: "Thursday 17 December, Vienna",
      foot: "The day you both wrote the most.",
    });
    expect(card?.views).toEqual([
      { person: a, photo: journal[1].photo, caption: "four" },
      { person: b, photo: journal[0].photo, caption: "four" },
    ]);
  });

  it("is coral with the date alone on a Gap day", () => {
    const card = sameDayCard(input([entry(day(4), "a"), entry(day(4), "b")]), [a, b]);
    expect(card).toMatchObject({ tone: "coral", heading: "Friday 4 December" });
  });

  it("drops with one person", () => {
    expect(sameDayCard(input([entry(day(4), "a"), entry(day(4), "b")]), [a])).toBeNull();
  });

  it("puts the most people first, then shows the two longest captions", () => {
    const journal = [
      entry(day(6), "a", "a very long caption indeed"),
      entry(day(6), "b", "another very long caption"),
      entry(day(7), "a", "x"),
      entry(day(7), "b", "three"),
      entry(day(7), "c", "seven!!"),
    ];
    const card = sameDayCard(input(journal), [a, b, c]);
    expect(card?.views.map((v) => v.person.id)).toEqual(["b", "c"]);
    expect(card?.foot).toBe("The day most of you posted.");
  });
});

describe("closingCard", () => {
  it("shows each poster's latest photo", () => {
    const journal = [entry(day(20), "a"), entry(day(2), "a"), entry(day(4), "b")];
    const card = closingCard(input(journal), [a, b, c]);
    expect(card.polaroids.map((p) => p.caption)).toEqual(["Sam · Sun 20 Dec", "Alex · Fri 4 Dec"]);
    expect(card.line).toBe("The last photo each of you took.");
    expect(card.photoCount).toBe(3);
  });

  it("shows at most three", () => {
    const d: WrappedPerson = { id: "d", name: "Kit", initial: "K" };
    const journal = ["a", "b", "c", "d"].map((id) => entry(day(6), id));
    expect(closingCard(input(journal), [a, b, c, d]).polaroids).toHaveLength(3);
  });

  it("words one poster in the singular, and no photos as no line", () => {
    expect(closingCard(input([entry(day(2), "a")]), [a, b]).line).toBe("The last photo you took.");
    expect(closingCard(input([]), [a, b])).toMatchObject({ line: null, polaroids: [], photoCount: 0 });
  });
});
