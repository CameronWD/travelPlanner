import { describe, it, expect } from "vitest";
import { cardsByDate, groupJourney, journalStopId, lastEntryLabel, latestJournalCards } from "./journal-view";

const c = (dateISO: string, createdAt = `${dateISO}T10:00:00.000Z`) => ({ dateISO, createdAt });

describe("latestJournalCards", () => {
  it("seven cards on seven days: the five newest, newest first", () => {
    const days = ["2026-12-03", "2026-12-07", "2026-12-01", "2026-12-05", "2026-12-02", "2026-12-06", "2026-12-04"];
    expect(latestJournalCards(days.map((d) => c(d))).map((x) => x.dateISO)).toEqual([
      "2026-12-07",
      "2026-12-06",
      "2026-12-05",
      "2026-12-04",
      "2026-12-03",
    ]);
  });

  it("two cards on one day: the later createdAt first", () => {
    const early = c("2026-12-07", "2026-12-07T08:00:00.000Z");
    const late = c("2026-12-07", "2026-12-07T19:00:00.000Z");
    expect(latestJournalCards([early, late])).toEqual([late, early]);
  });

  it("fewer than five: all of them", () => {
    expect(latestJournalCards([c("2026-12-01"), c("2026-12-02"), c("2026-12-03")])).toHaveLength(3);
  });

  it("an explicit count caps the result", () => {
    const cards = ["2026-12-01", "2026-12-02", "2026-12-03"].map((d) => c(d));
    expect(latestJournalCards(cards, 2).map((x) => x.dateISO)).toEqual(["2026-12-03", "2026-12-02"]);
  });
});

describe("lastEntryLabel", () => {
  const now = new Date("2026-12-20T12:00:00.000Z");
  it.each([
    [30_000, "Last entry just now"],
    [60_000, "Last entry 1 minute ago"],
    [59 * 60_000, "Last entry 59 minutes ago"],
    [60 * 60_000, "Last entry 1 hour ago"],
    [23 * 3_600_000, "Last entry 23 hours ago"],
    [24 * 3_600_000, "Last entry 1 day ago"],
    [6 * 86_400_000, "Last entry 6 days ago"],
  ])("last entry %i ms ago reads %s", (ago, label) => {
    expect(lastEntryLabel([{ createdAt: new Date(now.getTime() - ago).toISOString() }], now, "Europe/Rome")).toBe(label);
  });

  it("a week or more ago names the day in the given zone", () => {
    expect(lastEntryLabel([{ createdAt: "2026-12-05T23:30:00.000Z" }], now, "Europe/Rome")).toBe("Last entry on 6 Dec");
  });

  it("no cards, no label", () => expect(lastEntryLabel([], new Date(), "UTC")).toBeNull());

  it("uses the newest card", () => {
    const cards = [{ createdAt: "2026-12-20T08:00:00.000Z" }, { createdAt: "2026-12-20T11:00:00.000Z" }];
    expect(lastEntryLabel(cards, now, "UTC")).toBe("Last entry 1 hour ago");
  });
});

describe("journalStopId", () => {
  const stops = [
    { id: "a", arriveDate: "2026-12-05", departDate: "2026-12-08" },
    { id: "b", arriveDate: "2026-12-09", departDate: "2026-12-12" },
  ];
  it("covering Stop, else the one just left, else the first", () => {
    expect(journalStopId(stops, "2026-12-06")).toBe("a");
    expect(journalStopId(stops, "2026-12-13")).toBe("b");
    expect(journalStopId(stops, "2026-12-04")).toBe("a");
    expect(journalStopId([], "2026-12-04")).toBeNull();
  });
});

describe("cardsByDate", () => {
  it("groups by date, keeping order", () => {
    const m = cardsByDate([c("2026-12-09"), c("2026-12-07"), c("2026-12-09", "x")]);
    expect([...m.keys()]).toEqual(["2026-12-09", "2026-12-07"]);
    expect(m.get("2026-12-09")).toHaveLength(2);
  });
});

describe("groupJourney", () => {
  const stops = [
    { id: "a", name: "Munich", arriveDate: "2026-12-05", departDate: "2026-12-08" },
    { id: "b", name: "Vienna", arriveDate: "2026-12-09", departDate: "2026-12-12" },
  ];
  it("groups oldest first by Stop, the day before a Stop arrives joining the first", () => {
    const groups = groupJourney([c("2026-12-10"), c("2026-12-06"), c("2026-12-04")], stops);
    expect(groups.map((g) => [g.stopId, g.name, g.days.map((d) => d.dateISO)])).toEqual([
      ["a", "Munich", ["2026-12-04", "2026-12-06"]],
      ["b", "Vienna", ["2026-12-10"]],
    ]);
    expect(groups[1]).toMatchObject({ arriveDate: "2026-12-09", departDate: "2026-12-12" });
  });
  it("a Stop visited twice makes two groups", () => {
    const twice = [...stops, { id: "a2", name: "Munich", arriveDate: "2026-12-13", departDate: "2026-12-14" }];
    expect(groupJourney([c("2026-12-06"), c("2026-12-10"), c("2026-12-13")], twice).map((g) => g.stopId)).toEqual(["a", "b", "a2"]);
  });
  it("keeps a day's cards in the order given", () => {
    const g = groupJourney([c("2026-12-06", "x1"), c("2026-12-06", "x2")], stops);
    expect(g[0].days[0].cards.map((x) => x.createdAt)).toEqual(["x1", "x2"]);
  });
  it("no Stops, one nameless group", () => {
    expect(groupJourney([c("2026-12-06")], [])).toEqual([
      { stopId: null, name: null, arriveDate: null, departDate: null, days: [{ dateISO: "2026-12-06", cards: [c("2026-12-06")] }] },
    ]);
  });
});
