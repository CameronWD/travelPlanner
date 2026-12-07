import { describe, expect, it } from "vitest";
import { waitingJournal } from "@/lib/outbox/merge-journal";
import type { OutboxItem, OutboxStatus } from "@/lib/outbox/types";

const BASE = { userId: "u1", tripId: "t1", error: null, attempts: 0, nextAttemptAt: 0, createdAt: 1 };
const PHOTO = { id: "p1", file: new Blob(["x"]), small: null, name: "a.jpg", type: "image/jpeg" };

const journal = (id: string, date: string, status: OutboxStatus = "waiting"): OutboxItem => ({
  ...BASE,
  kind: "journal",
  id,
  status,
  date,
  caption: "",
  hiddenFromShares: false,
  photo: PHOTO,
});

describe("waitingJournal", () => {
  it("finds the day's journal item", () => {
    const items = [journal("j1", "2026-12-06"), journal("j2", "2026-12-07")];
    expect(waitingJournal(items, "2026-12-07")?.id).toBe("j2");
  });

  it("ignores other days and other kinds", () => {
    const verdict: OutboxItem = { ...BASE, kind: "verdict", id: "v1", status: "waiting", snackId: "s1", score: 8, comment: "" };
    expect(waitingJournal([verdict, journal("j1", "2026-12-06")], "2026-12-07")).toBeNull();
  });

  it("keeps a sent item until the server lists its id", () => {
    const items = [journal("j1", "2026-12-07", "sent")];
    expect(waitingJournal(items, "2026-12-07", [])?.id).toBe("j1");
    expect(waitingJournal(items, "2026-12-07", ["j1"])).toBeNull();
  });
});
