import { describe, expect, it } from "vitest";
import { comparePages, formatTable, summarisePage, type PageResult, type RunSample } from "./report";

function sample(count: number, ms: number, status = 200, keys?: string[]): RunSample {
  const ks = keys ?? Array.from({ length: count }, (_, i) => `k${i}`);
  return { status, ms, entries: ks.map((key) => ({ key, ms: 1 })) };
}

function result(name: string, queries: number, serverMs: number): PageResult {
  return { name, path: `/${name}`, ok: true, queries, repeated: 0, dbMs: 0, serverMs, unstable: false };
}

describe("summarisePage", () => {
  it("takes medians and is stable when counts agree", () => {
    const r = summarisePage("Plan", "/plan", [sample(10, 30), sample(10, 10), sample(10, 20)]);
    expect(r.queries).toBe(10);
    expect(r.serverMs).toBe(20);
    expect(r.unstable).toBe(false);
    expect(r.ok).toBe(true);
  });

  it("flags samples that disagree on entry count", () => {
    const r = summarisePage("Plan", "/plan", [sample(10, 10), sample(12, 10), sample(10, 10)]);
    expect(r.queries).toBe(10);
    expect(r.unstable).toBe(true);
  });

  it("counts entries whose key already appeared", () => {
    const r = summarisePage("Plan", "/plan", [sample(4, 10, 200, ["a", "b", "a", "a"])]);
    expect(r.repeated).toBe(2);
  });

  it("fails a page with a non-200 sample", () => {
    const r = summarisePage("Plan", "/plan", [sample(3, 10), sample(0, 10, 307)]);
    expect(r.ok).toBe(false);
    expect(r.note).toContain("307");
  });

  it("allows a 302 when asked to", () => {
    const r = summarisePage("Photo", "/p", [sample(3, 10, 302)], { okStatuses: [200, 302] });
    expect(r.ok).toBe(true);
  });
});

describe("comparePages", () => {
  it("is not worse when queries and time fall", () => {
    const [row] = comparePages([result("a", 40, 100)], [result("a", 25, 90)]);
    expect(row.worse).toBe(false);
    expect(row.queries).toEqual([40, 25]);
  });

  it("is worse when queries rise", () => {
    expect(comparePages([result("a", 40, 100)], [result("a", 41, 100)])[0].worse).toBe(true);
  });

  it("is worse when time rises more than 20%", () => {
    expect(comparePages([result("a", 40, 100)], [result("a", 40, 125)])[0].worse).toBe(true);
  });

  it("is worse when either side failed", () => {
    const failed = { ...result("a", 40, 100), ok: false };
    expect(comparePages([result("a", 40, 100)], [failed])[0].worse).toBe(true);
    expect(comparePages([failed], [result("a", 40, 100)])[0].worse).toBe(true);
  });

  it("leaves out pages on one side only", () => {
    const rows = comparePages([result("a", 1, 1), result("b", 1, 1)], [result("a", 1, 1), result("c", 1, 1)]);
    expect(rows.map((r) => r.name)).toEqual(["a"]);
  });
});

describe("formatTable", () => {
  it("shows failures and instability", () => {
    const out = formatTable([
      { ...result("a", 3, 10), ok: false, note: "status 307" },
      { ...result("b", 3, 10), unstable: true },
    ]);
    expect(out).toContain("307");
    expect(out).toContain("unstable");
  });
});
