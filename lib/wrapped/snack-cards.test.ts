import { describe, expect, it } from "vitest";

import { countedSnacks } from "./people";
import { ateBestCard, bottomCard, jointCard, snackPolaroid, splitCard, topCards } from "./snack-cards";
import type { WrappedInput, WrappedPerson, WrappedSnack, WrappedStop } from "./types";

const sam: WrappedPerson = { id: "sam", name: "Sam", initial: "S" };
const alex: WrappedPerson = { id: "alex", name: "Alex", initial: "A" };
const jo: WrappedPerson = { id: "jo", name: "Jo", initial: "J" };
const pair = [sam, alex];

const stops: WrappedStop[] = (["Salzburg", "Paris", "Vienna", "Strasbourg", "Munich", "Prague"] as const).map(
  (name, i) => ({
    id: name,
    name,
    arriveDate: "2026-12-01",
    departDate: "2026-12-02",
    tone: (["sky", "sun", "leaf", "lilac", "pink", "teal"] as const)[i],
  }),
);

interface Spec {
  name: string;
  stop: string | null;
  scores: (number | null)[];
  at: number;
  comments?: string[];
  photo?: boolean;
}

const snack = (people: readonly WrappedPerson[], { name, stop, scores, at, comments, photo }: Spec): WrappedSnack => ({
  id: name,
  date: "2026-12-13",
  name,
  stopId: stop,
  createdAt: `2026-12-13T10:${String(at).padStart(2, "0")}:00.000Z`,
  photo: photo ? { url: name, smallUrl: name } : null,
  verdicts: people.map((p, i) => ({ authorId: p.id, score: scores[i], comment: comments?.[i] ?? "" })),
});

const counted = (specs: Spec[], people: readonly WrappedPerson[] = pair) => {
  const input: WrappedInput = {
    audience: "traveller",
    trip: { name: "Trip", startDate: "2026-12-01", endDate: "2026-12-25", homeName: null },
    people: [...people],
    stops,
    legs: null,
    journal: [],
    snacks: specs.map((s) => snack(people, s)),
    items: null,
  };
  return countedSnacks(input, people);
};

const FIXTURE: Spec[] = [
  { name: "Kaiserschmarrn", stop: "Salzburg", scores: [10, 10], at: 1 },
  { name: "Pain au chocolat", stop: "Paris", scores: [9, 9], at: 2 },
  { name: "Sachertorte", stop: "Vienna", scores: [9, 8], at: 3 },
  { name: "Glühwein", stop: "Strasbourg", scores: [9, 4], at: 4 },
  { name: "Käsespätzle", stop: "Munich", scores: [8, 9], at: 5 },
  { name: "Pretzel", stop: "Munich", scores: [8, 6], at: 6 },
  { name: "Svíčková", stop: "Prague", scores: [7, 9], at: 7 },
  { name: "Trdelník", stop: "Prague", scores: [4, 3], at: 8, comments: ["", "a cinnamon tube of regret"] },
  { name: "Klobása", stop: "Prague", scores: [5, 4], at: 9 },
  { name: "Flammekueche", stop: "Strasbourg", scores: [8, 8], at: 10 },
];

const all = counted(FIXTURE);

describe("snackPolaroid", () => {
  it("takes the Stop's tone, or none without a Stop", () => {
    expect(snackPolaroid(all[0], stops, "c")).toEqual({ photo: null, tone: "sky", caption: "c", alt: "Kaiserschmarrn" });
    const [loose] = counted([{ name: "Loose", stop: null, scores: [8, 8], at: 1 }]);
    expect(snackPolaroid(loose, stops, null).tone).toBeNull();
  });
});

describe("jointCard", () => {
  it("shows the highest combined Snack and how often the scores matched", () => {
    const card = jointCard(all, stops);
    expect(card).toMatchObject({
      key: "snack-joint",
      name: "Kaiserschmarrn",
      tone: "sky",
      polaroid: { caption: "Salzburg · Sun 13 Dec" },
      foot: "You gave the same score 3 times in 10 Snacks. This was the best of them.",
    });
    expect(card?.scores.map((s) => s.score)).toEqual([10, 10]);
  });

  it("gives a tie to the more recent Snack", () => {
    const tied = counted([
      { name: "older", stop: null, scores: [9, 9], at: 1 },
      { name: "newer", stop: null, scores: [9, 9], at: 2 },
    ]);
    expect(jointCard(tied, stops)?.name).toBe("newer");
  });

  it("is coral and dated alone with no Stop", () => {
    const card = jointCard(counted([{ name: "Loose", stop: null, scores: [8, 7], at: 1 }]), stops);
    expect(card).toMatchObject({
      tone: "coral",
      polaroid: { caption: "Sun 13 Dec" },
      foot: "1 Snack, and you never once gave the same score.",
    });
  });

  it("drops with one person", () => {
    expect(jointCard(counted([{ name: "x", stop: null, scores: [8], at: 1 }], [sam]), stops)).toBeNull();
  });
});

describe("topCards", () => {
  const cards = topCards(all, pair, stops);

  it("ranks each person's five, ties by the other's score", () => {
    expect(cards.map((c) => c.tone)).toEqual(["coral", "ink"]);
    expect(cards.map((c) => c.personIndex)).toEqual([0, 1]);
    expect(cards[0].rows.map((r) => r.name)).toEqual([
      "Kaiserschmarrn",
      "Pain au chocolat",
      "Sachertorte",
      "Glühwein",
      "Käsespätzle",
    ]);
    expect(cards[0].rows[3]).toMatchObject({ stopName: "Strasbourg", score: 9, otherLine: "Alex gave it 4" });
  });

  it("gives a full tie to the more recent Snack", () => {
    const tied = counted([
      { name: "older", stop: null, scores: [9, 7], at: 1 },
      { name: "newer", stop: null, scores: [9, 7], at: 2 },
    ]);
    expect(topCards(tied, pair, stops)[0].rows.map((r) => r.name)).toEqual(["newer", "older"]);
  });

  it("writes the headlines and feet", () => {
    expect(cards[0]).toMatchObject({
      kicker: "Sam’s top 5",
      headline: "Sam liked nearly everything.",
      foot: "Sam’s average: 7.7.",
    });
    expect(cards[1]).toMatchObject({
      headline: "Alex, harder to please.",
      foot: "Alex’s average: 7.0. 4 of these made Sam’s top 5. The other one is why you argue.",
    });
  });

  it("splits the headlines at 0.5 apart and not under it", () => {
    const close = topCards(
      counted([
        { name: "x", stop: null, scores: [8, 8], at: 1 },
        { name: "y", stop: null, scores: [8, null], at: 2 },
        { name: "z", stop: null, scores: [8, 7], at: 3 },
      ]),
      pair,
      stops,
    );
    expect(close.map((c) => c.headline)).toEqual(["Sam liked nearly everything.", "Alex, harder to please."]);
    expect(close[1].foot).toBe("Alex’s average: 7.5. All 2 made Sam’s top 5.");
    expect(close[0].rows.map((r) => r.otherLine)).toEqual(["Alex gave it 8", "Alex gave it 7", "Alex skipped it"]);
    const closer = topCards(
      counted([
        { name: "x", stop: null, scores: [8, 8], at: 1 },
        { name: "y", stop: null, scores: [8, 8], at: 2 },
        { name: "z", stop: null, scores: [8, 7], at: 3 },
      ]),
      pair,
      stops,
    );
    expect(closer.map((c) => c.headline)).toEqual(["Sam’s favourites.", "Alex’s favourites."]);
    expect(closer[1].foot).toBe("Alex’s average: 7.7. All 3 made Sam’s top 5. Your averages are 0.3 apart.");
  });

  it("speaks to one person", () => {
    const solo = topCards(counted(FIXTURE.map((s) => ({ ...s, scores: [s.scores[0]] })), [sam]), [sam], stops);
    expect(solo).toHaveLength(1);
    expect(solo[0]).toMatchObject({ kicker: "Your top 5", headline: "Your five best.", foot: "Your average: 7.7." });
    expect(solo[0].rows.every((r) => r.otherLine === null)).toBe(true);
  });

  it("gives three people a card each", () => {
    const trio = [sam, alex, jo];
    const cards3 = topCards(
      counted(FIXTURE.map((s) => ({ ...s, scores: [...s.scores, 6] })), trio),
      trio,
      stops,
    );
    expect(cards3.map((c) => c.tone)).toEqual(["coral", "ink", "coral"]);
    expect(cards3[0].rows[0].otherLine).toMatch(/^Others/);
  });
});

describe("bottomCard", () => {
  it("lists the five lowest with the harshest comment or the Stop", () => {
    const card = bottomCard(all, stops);
    expect(card?.rows.map((r) => r.name)).toEqual(["Trdelník", "Klobása", "Glühwein", "Pretzel", "Flammekueche"]);
    expect(card?.rows[0].sub).toBe("Alex: “a cinnamon tube of regret”");
    expect(card?.rows[1].sub).toBe("Prague");
    expect(card?.foot).toBe("Prague owns 2 of these. Sorry, Prague.");
  });

  it("drops under 8 Snacks", () => {
    expect(bottomCard(all.slice(0, 7), stops)).toBeNull();
  });
});

describe("splitCard", () => {
  it("shows the widest gap and the next", () => {
    const card = splitCard(all, pair, stops);
    expect(card).toMatchObject({
      name: "Glühwein",
      tone: "lilac",
      polaroid: { caption: "Strasbourg · Sun 13 Dec" },
      foot: "5 points apart. The next biggest split was 2, over Svíčková.",
    });
    expect(card?.sides.map((s) => s.score)).toEqual([9, 4]);
  });

  it("drops under a gap of 2 and with one person", () => {
    expect(splitCard(counted([{ name: "x", stop: null, scores: [8, 7], at: 1 }]), pair, stops)).toBeNull();
    expect(splitCard(counted([{ name: "x", stop: null, scores: [8], at: 1 }], [sam]), [sam], stops)).toBeNull();
  });

  it("takes the highest and lowest of three", () => {
    const trio = [sam, alex, jo];
    const card = splitCard(counted([{ name: "x", stop: null, scores: [6, 2, 9], at: 1 }], trio), trio, stops);
    expect(card?.sides.map((s) => [s.person.id, s.score])).toEqual([
      ["jo", 9],
      ["alex", 2],
    ]);
    expect(card?.foot).toBe("7 points apart.");
  });
});

describe("ateBestCard", () => {
  it("picks the only Stop with 3 Snacks", () => {
    const card = ateBestCard(all, pair, stops);
    expect(card).toMatchObject({
      stopName: "Prague",
      tone: "teal",
      line: "3 Snacks. Average 5.3 from both of you.",
      polaroids: [],
      tags: [],
    });
  });

  it("shows up to 6 photos best first and tags the other Stops", () => {
    const group = (stop: string, score: number, n: number): Spec[] =>
      Array.from({ length: n }, (_, i) => ({
        name: `${stop}${i}`,
        stop,
        scores: [score, score],
        at: i,
        photo: true,
      }));
    const card = ateBestCard(
      counted([
        ...group("Paris", 7, 3),
        ...group("Vienna", 5, 3),
        ...group("Munich", 8, 3),
        ...group("Prague", 6, 3),
        ...group("Salzburg", 9, 7),
      ]),
      pair,
      stops,
    );
    expect(card?.stopName).toBe("Salzburg");
    expect(card?.polaroids.map((p) => p.caption)).toEqual([6, 5, 4, 3, 2, 1].map((i) => `Salzburg${i}`));
    expect(card?.tags).toEqual(["Munich 8.0", "Paris 7.0", "Prague 6.0"]);
  });

  it("drops with no Stop reaching 3", () => {
    expect(ateBestCard(all.slice(0, 6), pair, stops)).toBeNull();
  });
});
