import { describe, it, expect } from "vitest";
import { cardsByDate, journalStopId, lastEntryLabel, latestJournalCards } from "./journal-view";

const c = (dateISO: string, createdAt = `${dateISO}T10:00:00.000Z`) => ({ dateISO, createdAt });

describe("latestJournalCards", () => {
  it("the two most recent days that have any", () => {
    const cards = [c("2026-12-09"), c("2026-12-09"), c("2026-12-07"), c("2026-12-05")];
    expect(latestJournalCards(cards).map((x) => x.dateISO)).toEqual(["2026-12-09", "2026-12-09", "2026-12-07"]);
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
