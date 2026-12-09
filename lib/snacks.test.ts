import { describe, expect, it } from "vitest";
import {
  scoreBand,
  snackHighlights,
  defaultSnackStop,
  snackStop,
  snackStopOptions,
  sortSnacks,
  viewVerdicts,
  combinedOf,
  type SnackPerson,
  type SnackView,
  type StopSpan,
  type VerdictView,
} from "./snacks";

const cam: SnackPerson = { id: "cam", name: "Cam", image: null };
const xanni: SnackPerson = { id: "xanni", name: "Xanni", image: null };
const bea: SnackPerson = { id: "bea", name: "Bea", image: null };

let counter = 0;
function snack(overrides: Partial<SnackView> = {}): SnackView {
  counter += 1;
  return {
    id: `s${counter}`,
    date: "2026-12-14",
    name: `Snack ${counter}`,
    where: "",
    stop: null,
    stopOptions: [],
    photo: null,
    addedBy: null,
    createdAt: new Date(Date.UTC(2026, 11, 1, 0, counter)).toISOString(),
    verdicts: [],
    myVerdict: null,
    waitingOnMe: false,
    qualifies: false,
    combined: null,
    spread: null,
    ...overrides,
  };
}

function scored(
  combined: number,
  spread: number,
  overrides: Partial<SnackView> = {},
): SnackView {
  return snack({ qualifies: true, combined, spread, ...overrides });
}

function visible(
  author: SnackPerson,
  score: number,
  mine = author.id === "cam",
): VerdictView {
  return { author, mine, hidden: false, score, comment: "" };
}

describe("viewVerdicts", () => {
  it("hides another Traveller's Verdict until the viewer has scored", () => {
    const v = viewVerdicts(
      [{ author: xanni, score: 9, comment: "life-changing" }],
      "cam",
    );
    expect(v.verdicts).toStrictEqual([
      { author: xanni, mine: false, hidden: true },
    ]);
    expect(v.verdicts[0]).not.toHaveProperty("score");
    expect(v.verdicts[0]).not.toHaveProperty("comment");
    expect(JSON.stringify(v)).not.toContain("life-changing");
    expect(JSON.stringify(v)).not.toContain("9");
    expect(v).toMatchObject({
      myVerdict: null,
      waitingOnMe: true,
      qualifies: false,
      combined: null,
      spread: null,
    });
  });

  it("reveals every Verdict once the viewer has scored", () => {
    const v = viewVerdicts(
      [
        { author: xanni, score: 9, comment: "" },
        { author: cam, score: 4, comment: "meh" },
      ],
      "cam",
    );
    expect(v.verdicts.every((x) => !x.hidden)).toBe(true);
    expect(v).toMatchObject({
      myVerdict: { score: 4, comment: "meh" },
      waitingOnMe: false,
      qualifies: true,
      combined: 6.5,
      spread: 5,
    });
  });

  it("does not qualify on the viewer's Verdict alone", () => {
    expect(
      viewVerdicts([{ author: cam, score: 10, comment: "" }], "cam"),
    ).toMatchObject({ qualifies: false, combined: null, spread: null });
  });

  it("qualifies at two of three Travellers when the viewer is one", () => {
    const v = viewVerdicts(
      [
        { author: bea, score: 8, comment: "" },
        { author: cam, score: 9, comment: "" },
      ],
      "cam",
    );
    expect(v).toMatchObject({ qualifies: true, combined: 8.5, spread: 1 });
  });

  it("stays hidden for a third Traveller who has not scored", () => {
    const v = viewVerdicts(
      [
        { author: bea, score: 8, comment: "tasty" },
        { author: xanni, score: 3, comment: "grim" },
      ],
      "cam",
    );
    expect(v.verdicts).toStrictEqual([
      { author: bea, mine: false, hidden: true },
      { author: xanni, mine: false, hidden: true },
    ]);
    for (const entry of v.verdicts) {
      expect(entry).not.toHaveProperty("score");
      expect(entry).not.toHaveProperty("comment");
    }
    expect(JSON.stringify(v)).not.toContain("tasty");
    expect(JSON.stringify(v)).not.toContain("grim");
  });
});

describe("viewVerdicts with Didn't have it", () => {
  it("leaves Didn't have it out of the combined score and the spread", () => {
    const v = viewVerdicts(
      [
        { author: xanni, score: 7, comment: "" },
        { author: cam, score: null, comment: "" },
      ],
      "cam",
    );
    expect(v).toMatchObject({
      myVerdict: { score: null, comment: "" },
      waitingOnMe: false,
      qualifies: true,
      combined: 7,
      spread: null,
    });
    expect(v.verdicts).toContainEqual({ author: cam, mine: true, hidden: false, score: null, comment: "" });
  });

  it("has no combined score when nobody had it", () => {
    const v = viewVerdicts(
      [
        { author: xanni, score: null, comment: "" },
        { author: cam, score: null, comment: "" },
      ],
      "cam",
    );
    expect(v).toMatchObject({ qualifies: true, combined: null, spread: null });
  });

  it("averages and spreads only the scores", () => {
    const v = viewVerdicts(
      [
        { author: xanni, score: 4, comment: "" },
        { author: bea, score: 9, comment: "" },
        { author: cam, score: null, comment: "" },
      ],
      "cam",
    );
    expect(v).toMatchObject({ combined: 6.5, spread: 5 });
  });

  it("hides another Traveller's Didn't have it until the viewer has given a Verdict", () => {
    const v = viewVerdicts([{ author: xanni, score: null, comment: "skipped it" }], "cam");
    expect(v.verdicts).toStrictEqual([{ author: xanni, mine: false, hidden: true }]);
    expect(JSON.stringify(v)).not.toContain("skipped it");
    expect(v).toMatchObject({ myVerdict: null, waitingOnMe: true, combined: null, spread: null });
  });
});

describe("combinedOf", () => {
  it("is the mean of the scores to 1 dp and their spread, ignoring nulls", () => {
    expect(combinedOf([7, 7, 8])).toEqual({ combined: 7.3, spread: 1 });
    expect(combinedOf([7, null])).toEqual({ combined: 7, spread: null });
    expect(combinedOf([null, null])).toEqual({ combined: null, spread: null });
    expect(combinedOf([])).toEqual({ combined: null, spread: null });
  });
});

describe("scoreBand", () => {
  it.each([
    [1, "low"],
    [4, "low"],
    [5, "mid"],
    [7, "mid"],
    [7.5, "mid"],
    [8, "high"],
    [10, "high"],
  ])("bands %s as %s", (score, band) => {
    expect(scoreBand(score)).toBe(band);
  });
});

describe("stops", () => {
  const salzburg: StopSpan = {
    id: "salzburg",
    name: "Salzburg",
    arriveDate: "2026-12-10",
    departDate: "2026-12-14",
    sortOrder: 0,
  };
  const vienna: StopSpan = {
    id: "vienna",
    name: "Vienna",
    arriveDate: "2026-12-14",
    departDate: "2026-12-18",
    sortOrder: 1,
  };
  const prague: StopSpan = {
    id: "prague",
    name: "Prague",
    arriveDate: "2026-12-20",
    departDate: "2026-12-22",
    sortOrder: 2,
  };
  const stops = [salzburg, vienna, prague];

  it("gives the arriving Stop on a Changeover day and offers both", () => {
    expect(snackStop("2026-12-14", null, stops)).toEqual({
      id: "vienna",
      name: "Vienna",
    });
    expect(snackStopOptions("2026-12-14", stops)).toEqual([
      { id: "salzburg", name: "Salzburg", isDefault: false },
      { id: "vienna", name: "Vienna", isDefault: true },
    ]);
  });

  it("honours a chosen Stop while it still covers the day", () => {
    expect(snackStop("2026-12-14", "salzburg", stops)).toEqual({
      id: "salzburg",
      name: "Salzburg",
    });
  });

  it("falls back to the day's Stop when the chosen one no longer covers the day", () => {
    expect(snackStop("2026-12-16", "salzburg", stops)).toEqual({
      id: "vienna",
      name: "Vienna",
    });
  });

  it("has no Stop and no options on a Gap day", () => {
    expect(snackStop("2026-12-19", null, stops)).toBeNull();
    expect(snackStop("2026-12-19", "vienna", stops)).toBeNull();
    expect(snackStopOptions("2026-12-19", stops)).toEqual([]);
  });

  it("offers no options on an ordinary day", () => {
    expect(snackStop("2026-12-12", null, stops)).toEqual({
      id: "salzburg",
      name: "Salzburg",
    });
    expect(snackStopOptions("2026-12-12", stops)).toEqual([]);
  });
});

describe("defaultSnackStop", () => {
  const span = (id: string, arriveDate: string, departDate: string, sortOrder: number): StopSpan => ({
    id,
    name: id,
    arriveDate,
    departDate,
    sortOrder,
  });
  const three = [span("a", "2026-12-10", "2026-12-14", 0), span("b", "2026-12-14", "2026-12-14", 1), span("c", "2026-12-14", "2026-12-18", 2)];

  it("picks the Stop arriving that date when three cover it, as snackStop does", () => {
    const arriving = three.map((s) => ({ ...s, arriveDate: s.id === "b" ? "2026-12-14" : s.id === "a" ? "2026-12-10" : "2026-12-13" }));
    expect(defaultSnackStop("2026-12-14", arriving)).toEqual({ id: "b", name: "b" });
    expect(defaultSnackStop("2026-12-14", arriving)).toEqual(snackStop("2026-12-14", null, arriving));
  });

  it("has none on a Gap day", () => {
    expect(defaultSnackStop("2026-12-30", three)).toBeNull();
  });
});

describe("sortSnacks", () => {
  it("puts qualifying Snacks first when sorting by best, ties to the more recent", () => {
    const older = scored(8, 1, { createdAt: "2026-12-01T10:00:00.000Z" });
    const newer = scored(8, 1, { createdAt: "2026-12-02T10:00:00.000Z" });
    const lower = scored(6, 1, { createdAt: "2026-12-03T10:00:00.000Z" });
    const unscored = snack({ createdAt: "2026-12-04T10:00:00.000Z" });
    expect(
      sortSnacks([unscored, lower, older, newer], "best").map((s) => s.id),
    ).toEqual([newer.id, older.id, lower.id, unscored.id]);
  });

  it("sorts worst by lowest combined and divisive by widest spread", () => {
    const a = scored(8, 1);
    const b = scored(3, 2);
    const c = scored(6, 7);
    expect(sortSnacks([a, b, c], "worst").map((s) => s.id)).toEqual([
      b.id,
      c.id,
      a.id,
    ]);
    expect(sortSnacks([a, b, c], "divisive").map((s) => s.id)).toEqual([
      c.id,
      b.id,
      a.id,
    ]);
  });

  it("keeps non-qualifying Snacks after, newest first", () => {
    const old = snack({ createdAt: "2026-12-01T10:00:00.000Z" });
    const fresh = snack({ createdAt: "2026-12-05T10:00:00.000Z" });
    const good = scored(7, 0, { createdAt: "2026-12-02T10:00:00.000Z" });
    for (const sort of ["best", "worst", "divisive"] as const) {
      expect(sortSnacks([old, fresh, good], sort).map((s) => s.id)).toEqual([
        good.id,
        fresh.id,
        old.id,
      ]);
    }
    expect(sortSnacks([old, good, fresh], "newest").map((s) => s.id)).toEqual([
      fresh.id,
      good.id,
      old.id,
    ]);
  });
});

describe("sortSnacks with Didn't have it", () => {
  it("never ranks a Snack with no combined score as best or worst, nor one with no spread as divisive", () => {
    const nobody = snack({ qualifies: true, combined: null, spread: null, createdAt: "2026-12-09T10:00:00.000Z" });
    const oneScore = snack({ qualifies: true, combined: 2, spread: null, createdAt: "2026-12-08T10:00:00.000Z" });
    const a = scored(8, 1, { createdAt: "2026-12-01T10:00:00.000Z" });
    const b = scored(3, 4, { createdAt: "2026-12-02T10:00:00.000Z" });
    expect(sortSnacks([nobody, a, b], "worst").map((s) => s.id)).toEqual([b.id, a.id, nobody.id]);
    expect(sortSnacks([nobody, a, b], "best").map((s) => s.id)).toEqual([a.id, b.id, nobody.id]);
    expect(sortSnacks([nobody, oneScore, a, b], "divisive").map((s) => s.id)).toEqual([b.id, a.id, nobody.id, oneScore.id]);
  });
});

describe("snackHighlights", () => {
  it("returns null with two qualifying Snacks", () => {
    expect(snackHighlights([scored(8, 1), scored(5, 2)])).toBeNull();
  });

  it("names best, worst and most divisive from three qualifying Snacks", () => {
    const best = scored(9, 1);
    const worst = scored(2, 2);
    const divisive = scored(5, 8);
    const h = snackHighlights([best, worst, divisive]);
    expect(h?.best.id).toBe(best.id);
    expect(h?.worst.id).toBe(worst.id);
    expect(h?.divisive?.id).toBe(divisive.id);
  });

  it("never uses a Snack the viewer has not scored", () => {
    const hiddenNine = snack(
      viewVerdicts([{ author: xanni, score: 9, comment: "" }], "cam"),
    );
    expect(hiddenNine.verdicts[0]).not.toHaveProperty("score");
    const a = scored(7, 1);
    const b = scored(5, 1);
    const c = scored(3, 1);
    const h = snackHighlights([hiddenNine, a, b, c]);
    expect(h?.best.id).toBe(a.id);
    expect(h?.worst.id).toBe(c.id);
    expect(h?.divisive?.id).not.toBe(hiddenNine.id);
    expect(JSON.stringify(h)).not.toContain(hiddenNine.id);
  });

  it("gives one favourite per Traveller, the viewer first, ties to the more recent", () => {
    const older = scored(8, 2, {
      createdAt: "2026-12-01T10:00:00.000Z",
      verdicts: [visible(xanni, 9), visible(cam, 7)],
    });
    const newer = scored(8, 1, {
      createdAt: "2026-12-02T10:00:00.000Z",
      verdicts: [visible(xanni, 9), visible(cam, 7)],
    });
    const low = scored(4, 1, {
      createdAt: "2026-12-03T10:00:00.000Z",
      verdicts: [visible(xanni, 3), visible(cam, 5)],
    });
    const h = snackHighlights([older, newer, low]);
    expect(h?.favourites).toEqual([
      { person: cam, snack: newer, score: 7 },
      { person: xanni, snack: newer, score: 9 },
    ]);
  });

  it("puts the viewer's favourite first even when the viewer is last alphabetically and last in the input", () => {
    const make = (n: number) =>
      scored(7, 1, {
        createdAt: `2026-12-0${n}T10:00:00.000Z`,
        verdicts: [
          visible(cam, 6, false),
          visible(bea, 8, false),
          visible(xanni, 5, true),
        ],
      });
    const h = snackHighlights([make(1), make(2), make(3)]);
    expect(h?.favourites.map((f) => f.person.id)).toEqual([
      "xanni",
      "bea",
      "cam",
    ]);
  });

  it("never names a Snack nobody had as best, worst or divisive", () => {
    const nobody = snack({
      qualifies: true,
      combined: null,
      spread: null,
      createdAt: "2026-12-09T10:00:00.000Z",
      verdicts: [
        { author: xanni, mine: false, hidden: false, score: null, comment: "" },
        { author: cam, mine: true, hidden: false, score: null, comment: "" },
      ],
    });
    const best = scored(9, 1);
    const mid = scored(5, 0);
    const worst = scored(2, 3);
    const h = snackHighlights([nobody, best, mid, worst]);
    expect(h?.best.id).toBe(best.id);
    expect(h?.worst.id).toBe(worst.id);
    expect(h?.divisive?.id).toBe(worst.id);
    expect(JSON.stringify(h)).not.toContain(nobody.id);
  });

  it("counts a Snack nobody had towards too few", () => {
    const nobody = () => snack({ qualifies: true, combined: null, spread: null });
    expect(snackHighlights([nobody(), nobody(), nobody()])).toBeNull();
    expect(snackHighlights([nobody(), scored(8, 1), scored(4, 2)])).toBeNull();
  });

  it("keeps best and worst with no divisive when no qualifying Snack has a spread", () => {
    const one = (combined: number) => snack({ qualifies: true, combined, spread: null });
    const [high, mid, low] = [one(7), one(5), one(3)];
    const h = snackHighlights([high, mid, low]);
    expect(h?.best.id).toBe(high.id);
    expect(h?.worst.id).toBe(low.id);
    expect(h?.divisive).toBeNull();
  });

  it("never makes a Didn't have it a favourite", () => {
    const make = (n: number, camScore: number | null) =>
      scored(7, 1, {
        createdAt: `2026-12-0${n}T10:00:00.000Z`,
        verdicts: [
          { author: cam, mine: true, hidden: false, score: camScore, comment: "" },
          visible(xanni, 6 + n, false),
        ],
      });
    const h = snackHighlights([make(1, null), make(2, 4), make(3, null)]);
    expect(h?.favourites.find((f) => f.person.id === "cam")).toMatchObject({ score: 4 });
    const none = snackHighlights([make(1, null), make(2, null), make(3, null)]);
    expect(none?.favourites.map((f) => f.person.id)).toEqual(["xanni"]);
  });

  it("returns null for a solo Traveller however many Snacks they score", () => {
    const solo = Array.from({ length: 5 }, (_, i) => {
      const v = viewVerdicts(
        [{ author: cam, score: i + 3, comment: "" }],
        "cam",
      );
      return snack(v);
    });
    expect(solo.every((s) => !s.qualifies)).toBe(true);
    expect(snackHighlights(solo)).toBeNull();
  });
});
