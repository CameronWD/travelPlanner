import { describe, expect, it } from "vitest";

import { byRecency, countedSnacks, longDate, oneDecimal, participants, stopForDate } from "./people";
import type { WrappedInput, WrappedPerson, WrappedSnack, WrappedStop, WrappedVerdict } from "./types";

const person = (id: string): WrappedPerson => ({ id, name: id.toUpperCase(), initial: id[0].toUpperCase() });

const verdict = (authorId: string, score: number | null): WrappedVerdict => ({ authorId, score, comment: "" });

const snack = (id: string, verdicts: WrappedVerdict[]): WrappedSnack => ({
  id,
  date: "2026-12-02",
  name: id,
  stopId: null,
  createdAt: "2026-12-02T10:00:00.000Z",
  photo: null,
  verdicts,
});

const input = (overrides: Partial<WrappedInput>): WrappedInput => ({
  audience: "traveller",
  trip: { name: "Trip", startDate: "2026-12-01", endDate: "2026-12-25", homeName: null },
  people: [],
  stops: [],
  legs: null,
  journal: [],
  snacks: [],
  items: null,
  ...overrides,
});

const stop = (id: string, arriveDate: string, departDate: string): WrappedStop => ({
  id,
  name: id,
  arriveDate,
  departDate,
  tone: "sky",
});

describe("participants", () => {
  it("keeps, in join order, people with an entry or a scored Verdict", () => {
    const result = participants(
      input({
        people: [person("a"), person("b"), person("c")],
        journal: [{ date: "2026-12-02", authorId: "c", caption: "", photo: { url: "u", smallUrl: "s" } }],
        snacks: [snack("s", [verdict("a", 0), verdict("b", null)])],
      }),
    );
    expect(result.map((p) => p.id)).toEqual(["a", "c"]);
  });
});

describe("countedSnacks", () => {
  const people = [person("a"), person("b")];

  it("drops a Snack a participant has no Verdict on", () => {
    expect(countedSnacks(input({ snacks: [snack("s", [verdict("a", 8)])] }), people)).toEqual([]);
  });

  it("keeps a Skipped Verdict as a null score, in people order", () => {
    const [counted] = countedSnacks(input({ snacks: [snack("s", [verdict("b", null), verdict("a", 8)])] }), people);
    expect(counted.scores).toEqual([
      { person: people[0], score: 8 },
      { person: people[1], score: null },
    ]);
    expect(counted.combined).toBe(8);
    expect(counted.spread).toBeNull();
  });
});

describe("stopForDate", () => {
  const stops = [stop("A", "2026-12-01", "2026-12-04"), stop("B", "2026-12-04", "2026-12-07")];

  it("gives the Stop whose stay covers the date", () => {
    expect(stopForDate("2026-12-02", stops)?.id).toBe("A");
  });

  it("gives the arriving Stop on a Changeover day", () => {
    expect(stopForDate("2026-12-04", stops)?.id).toBe("B");
  });

  it("gives the last Stop on its depart date", () => {
    expect(stopForDate("2026-12-07", stops)?.id).toBe("B");
  });

  it("gives the Stop arrived at when it is left the same day", () => {
    const dayTrip = [stop("A", "2026-12-01", "2026-12-04"), stop("B", "2026-12-04", "2026-12-04")];
    expect(stopForDate("2026-12-04", dayTrip)?.id).toBe("B");
  });

  it("gives null on a date no Stop covers", () => {
    expect(stopForDate("2026-12-09", stops)).toBeNull();
  });
});

describe("oneDecimal and byRecency", () => {
  it("shows one decimal", () => {
    expect(oneDecimal(7)).toBe("7.0");
    expect(oneDecimal(7.8)).toBe("7.8");
  });

  it("sorts newer first", () => {
    const older = { createdAt: "2026-12-01T00:00:00.000Z" };
    const newer = { createdAt: "2026-12-02T00:00:00.000Z" };
    expect([older, newer].sort(byRecency)).toEqual([newer, older]);
  });
});

describe("longDate", () => {
  it("names the weekday, day and month without the year", () => {
    expect(longDate("2026-12-11")).toBe("Friday 11 December");
    expect(longDate("2027-01-02")).toBe("Saturday 2 January");
  });
});
