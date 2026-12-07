import { describe, expect, it } from "vitest";
import type { OutboxItem } from "@/lib/outbox/types";
import type { SnackView } from "@/lib/snacks";
import { snackServerIds, waitingJournal, waitingSnacks, waitingVerdict } from "./merge";

const base = { userId: "u1", tripId: "t1", error: null, attempts: 0, nextAttemptAt: 0 };

function snack(id: string, date: string, overrides: Partial<Extract<OutboxItem, { kind: "snack" }>> = {}): OutboxItem {
  return {
    ...base,
    kind: "snack",
    id,
    createdAt: 1,
    status: "waiting",
    snack: { date, name: id, where: "", stopId: null },
    photo: null,
    verdict: null,
    ...overrides,
  };
}

function verdict(snackId: string, score: number, overrides: Partial<Extract<OutboxItem, { kind: "verdict" }>> = {}): OutboxItem {
  return { ...base, kind: "verdict", id: `verdict-u1-${snackId}`, createdAt: 2, status: "waiting", snackId, score, comment: "", ...overrides };
}

function journal(id: string, date: string): OutboxItem {
  return {
    ...base,
    kind: "journal",
    id,
    createdAt: 3,
    status: "waiting",
    date,
    caption: "",
    hiddenFromShares: false,
    photo: { id: "p", file: new Blob(), small: null, name: "a.jpg", type: "image/jpeg" },
  };
}

function server(id: string, myVerdict: SnackView["myVerdict"]): SnackView {
  return {
    id,
    date: "2026-12-05",
    name: id,
    where: "",
    stop: null,
    stopOptions: [],
    photo: null,
    addedBy: null,
    createdAt: "2026-12-05T10:00:00.000Z",
    verdicts: [],
    myVerdict,
    waitingOnMe: myVerdict === null,
    qualifies: false,
    combined: null,
    spread: null,
  };
}

describe("merge", () => {
  it("waitingSnacks filters by date and hides ids the server has", () => {
    const items = [snack("a", "2026-12-05"), verdict("s1", 7), snack("b", "2026-12-06"), snack("c", "2026-12-05", { status: "sent" })];
    expect(waitingSnacks(items).map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(waitingSnacks(items, "2026-12-05").map((i) => i.id)).toEqual(["a", "c"]);
    expect(waitingSnacks(items, "2026-12-05", new Set(["c"])).map((i) => i.id)).toEqual(["a"]);
  });

  it("waitingVerdict reads a standalone verdict or a waiting Snack's own", () => {
    const items = [
      verdict("s1", 7, { comment: "fine", status: "failed" }),
      snack("a", "2026-12-05", { verdict: { score: 9, comment: "yes" }, status: "sending" }),
      snack("b", "2026-12-05"),
    ];
    expect(waitingVerdict(items, "s1")).toEqual({ score: 7, comment: "fine", status: "failed" });
    expect(waitingVerdict(items, "a")).toEqual({ score: 9, comment: "yes", status: "sending" });
    expect(waitingVerdict(items, "b")).toBeNull();
    expect(waitingVerdict(items, "s2")).toBeNull();
    expect(waitingVerdict(items, "s1", new Set(["verdict-u1-s1"]))).toBeNull();
    const changedAfterSend = [snack("a", "2026-12-05", { verdict: { score: 5, comment: "" }, status: "sent" }), verdict("a", 8)];
    expect(waitingVerdict(changedAfterSend, "a")).toEqual({ score: 8, comment: "", status: "waiting" });
  });

  it("waitingJournal finds the day's entry unless the server has it", () => {
    const items = [journal("j1", "2026-12-05"), journal("j2", "2026-12-06")];
    expect(waitingJournal(items, "2026-12-06")?.id).toBe("j2");
    expect(waitingJournal(items, "2026-12-07")).toBeNull();
    expect(waitingJournal(items, "2026-12-05", new Set(["j1"]))).toBeNull();
  });

  it("counts a verdict as seen only once the server shows the same score and comment", () => {
    const items = [verdict("s1", 8, { status: "sent", comment: "better" }), verdict("s2", 5, { status: "sent", comment: "ok " }), verdict("s3", 4)];
    const ids = snackServerIds(
      [server("s1", { score: 6, comment: "fine" }), server("s2", { score: 5, comment: "ok" }), server("s3", null)],
      items,
    );
    expect(ids).toEqual(["s1", "s2", "s3", "verdict-u1-s2"]);
  });
});
