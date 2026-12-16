import { describe, expect, it } from "vitest";
import { waitingUnplanned } from "@/lib/outbox/merge-unplanned";
import type { OutboxItem, OutboxStatus } from "@/lib/outbox/types";

const BASE = { userId: "u1", tripId: "t1", error: null, attempts: 0, nextAttemptAt: 0 };
const NONE: ReadonlySet<string> = new Set();

const unplanned = (id: string, date: string, createdAt = 1, status: OutboxStatus = "waiting"): OutboxItem => ({
  ...BASE,
  kind: "unplanned",
  id,
  createdAt,
  status,
  item: { date, title: id, stopId: null, place: null },
});

const ids = (items: readonly OutboxItem[]) => items.map((item) => item.id);

describe("waitingUnplanned", () => {
  it("ignores other kinds", () => {
    const snack: OutboxItem = {
      ...BASE,
      kind: "snack",
      id: "s1",
      createdAt: 1,
      status: "waiting",
      snack: { date: "2026-12-07", name: "Pie", where: "", stopId: null },
      photo: null,
      verdict: null,
    };
    const verdict: OutboxItem = { ...BASE, kind: "verdict", id: "v1", createdAt: 2, status: "waiting", snackId: "s1", score: 8, comment: "" };
    expect(ids(waitingUnplanned([snack, verdict, unplanned("u1", "2026-12-07")], "2026-12-07", NONE))).toEqual(["u1"]);
  });

  it("ignores other dates", () => {
    expect(ids(waitingUnplanned([unplanned("u1", "2026-12-06"), unplanned("u2", "2026-12-07")], "2026-12-07", NONE))).toEqual(["u2"]);
  });

  it("leaves out one the server already lists", () => {
    const items = [unplanned("u1", "2026-12-07", 1, "sent"), unplanned("u2", "2026-12-07", 2)];
    expect(ids(waitingUnplanned(items, "2026-12-07", new Set(["u1"])))).toEqual(["u2"]);
  });

  it("still lists one that couldn't send", () => {
    expect(ids(waitingUnplanned([unplanned("u1", "2026-12-07", 1, "failed")], "2026-12-07", NONE))).toEqual(["u1"]);
  });

  it("lists oldest first", () => {
    const items = [unplanned("late", "2026-12-07", 3), unplanned("early", "2026-12-07", 1), unplanned("middle", "2026-12-07", 2)];
    expect(ids(waitingUnplanned(items, "2026-12-07", NONE))).toEqual(["early", "middle", "late"]);
  });
});
