import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

const { takingPart, toLegs, toPerson, toStops } = await import("./input-parts");

const stop = (id: string, sortOrder: number) => ({
  id,
  name: id,
  arriveDate: "2026-12-10",
  departDate: "2026-12-14",
  sortOrder,
  lat: 47,
  lng: 13,
});

describe("toPerson", () => {
  it("takes the first word of the display name, and its first letter upper-cased", () => {
    expect(toPerson("c", "cam the man")).toEqual({ id: "c", name: "cam", initial: "C" });
  });
});

describe("takingPart", () => {
  const people = ["a", "b", "c", "d"].map((id) => toPerson(id, id));

  it("keeps, in join order, people with an entry or a scored Verdict", () => {
    const verdicts = [{ authorId: "b", score: 0 }, { authorId: "c", score: null }];
    expect(takingPart(people, [{ authorId: "d" }], verdicts).map((p) => p.id)).toEqual(["b", "d"]);
  });
});

describe("toStops", () => {
  it("keeps the given order, drops hidden Stops and tones by sortOrder", () => {
    expect(toStops([stop("b", 3), stop("hidden", 1), stop("a", 0)], ["hidden"])).toEqual([
      { id: "b", name: "b", arriveDate: "2026-12-10", departDate: "2026-12-14", tone: "lilac" },
      { id: "a", name: "a", arriveDate: "2026-12-10", departDate: "2026-12-14", tone: "sky" },
    ]);
  });
});

describe("toLegs", () => {
  const leg = { mode: "FLIGHT", fromStopId: null, toStopId: "a", depIsHome: true, arrIsHome: false, depAt: null, arrAt: null };

  it("resolves a Home end from the Trip and a Stop end from the Stop", () => {
    expect(toLegs([leg], [stop("a", 0)], { homeLat: -27, homeLng: 153 })).toEqual([
      {
        mode: "FLIGHT", fromStopId: null, toStopId: "a",
        from: { lat: -27, lng: 153 }, to: { lat: 47, lng: 13 }, depAt: null, arrAt: null,
      },
    ]);
  });

  it("gives no Home point when the Trip has only half of one", () => {
    expect(toLegs([leg], [], { homeLat: -27, homeLng: null })[0]).toMatchObject({ from: null, to: null });
  });
});
