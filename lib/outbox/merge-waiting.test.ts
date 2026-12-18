import { describe, it, expect } from "vitest";
import { stillWaiting } from "./merge-waiting";
import type { OutboxItem } from "./types";
import type { WaitingOnMe } from "@/lib/waiting-on-me";

const waiting: WaitingOnMe = { snackIds: ["s1", "s2"], journalDates: ["2026-12-12", "2026-12-13"] };

const base = { userId: "u1", tripId: "t1", createdAt: 1, status: "waiting", error: null, attempts: 0, nextAttemptAt: 0 } as const;
const photo = { id: "p", file: new Blob(["x"]), small: null, name: "a.jpg", type: "image/jpeg" };
const verdict = (over: Partial<OutboxItem> = {}) =>
  ({ ...base, id: "v", kind: "verdict", snackId: "s1", score: 4, comment: "", ...over }) as OutboxItem;
const journal = (over: Partial<OutboxItem> = {}) =>
  ({ ...base, id: "j", kind: "journal", date: "2026-12-13", caption: "", hiddenFromShares: false, photo, ...over }) as OutboxItem;

describe("stillWaiting", () => {
  it("drops a Snack this phone already holds a Verdict for", () => {
    expect(stillWaiting(waiting, [verdict()], "u1", "t1").snackIds).toEqual(["s2"]);
  });

  it("drops a Journal day this phone already holds an entry for", () => {
    expect(stillWaiting(waiting, [journal()], "u1", "t1").journalDates).toEqual(["2026-12-12"]);
  });

  it.each([{ userId: "u2" }, { tripId: "t2" }])("ignores items with a different %o", (over) => {
    expect(stillWaiting(waiting, [verdict(over), journal(over)], "u1", "t1")).toEqual(waiting);
  });

  it("still drops the entry of an item that failed", () => {
    const out = stillWaiting(waiting, [verdict({ status: "failed" }), journal({ status: "failed" })], "u1", "t1");
    expect(out).toEqual({ snackIds: ["s2"], journalDates: ["2026-12-12"] });
  });

  it("changes nothing for snack and unplanned items", () => {
    const snack = { ...base, id: "s", kind: "snack", snack: { date: "2026-12-12", name: "n", where: "w", stopId: null }, photo: null, verdict: null } as OutboxItem;
    const unplanned = { ...base, id: "x", kind: "unplanned", item: { date: "2026-12-12", title: "t", stopId: null, place: null } } as OutboxItem;
    expect(stillWaiting(waiting, [snack, unplanned], "u1", "t1")).toEqual(waiting);
  });
});
