import { describe, expect, it } from "vitest";
import { buildMatrix, type RunFile, type Shot } from "./matrix";
import { numberShots, renderSheet, sliceFiles, type FindingsFile } from "./sheet";

const matrix = buildMatrix();
const mainOf = (audience: string, moment: string) =>
  matrix.filter((s) => s.set === "main" && s.audience === audience && s.moment === moment);

function runOf(shots: Shot[], gaps: string[] = []): RunFile {
  const present = shots.filter((s) => !gaps.includes(s.id));
  return {
    shots: present.map((s) => ({
      ...s,
      files: [`shots/${s.id}-part1.png`, `shots/${s.id}-fold.png`],
      fold: `shots/${s.id}-fold.png`,
      pill: null,
      findings: [],
    })),
    gaps: gaps.map((id) => ({ id, error: "timed out" })),
    resize: [],
    moments: [
      { id: "before", label: "Before the trip", at: "2026-11-29T02:00:00.000Z", upTo: "2026-12-03", journalEntries: 0, pill: "5 days to go" },
      { id: "first-leg", label: "On the first leg", at: "2026-12-04T11:02:30.000Z", upTo: "2026-12-04", journalEntries: 1, pill: "On the road" },
    ],
  };
}

const twoByTwo = ["family", "default"].flatMap((a) => ["before", "first-leg"].flatMap((m) => mainOf(a, m)));

describe("numberShots", () => {
  it("numbers by audience, then moment, then real phone, photos phone, real desktop, photos desktop", () => {
    const numbers = numberShots(twoByTwo);
    const order = [...twoByTwo].sort((a, b) => numbers.get(a.id)! - numbers.get(b.id)!);
    expect(order.slice(0, 4).map((s) => `${s.trip}/${s.device}`)).toEqual([
      "real/iphone17-browser",
      "photos/iphone17-browser",
      "real/1440",
      "photos/1440",
    ]);
    expect(order.slice(0, 8).map((s) => `${s.audience}/${s.moment}`)).toEqual([
      ...Array(4).fill("family/before"),
      ...Array(4).fill("family/first-leg"),
    ]);
    expect(numbers.get(order[8].id)).toBe(9);
    expect(order[8].audience).toBe("default");
  });

  it("numbers the full matrix 1..160 with extras then journey after the main shots", () => {
    const numbers = numberShots(matrix);
    expect([...numbers.values()].sort((a, b) => a - b)).toEqual(Array.from({ length: 160 }, (_, i) => i + 1));
    const last = (set: Shot["set"]) => Math.max(...matrix.filter((s) => s.set === set).map((s) => numbers.get(s.id)!));
    const first = (set: Shot["set"]) => Math.min(...matrix.filter((s) => s.set === set).map((s) => numbers.get(s.id)!));
    expect(last("main")).toBe(140);
    expect(first("extra")).toBe(141);
    expect(first("journey")).toBe(last("extra") + 1);
  });
});

describe("renderSheet", () => {
  const run = runOf(twoByTwo);
  const html = renderSheet(run, null);
  const numbers = numberShots(matrix);

  it("headlines each audience once and numbers each shot", () => {
    for (const label of ["Close family", "Default link"]) {
      expect(html.match(new RegExp(`<h2[^>]*>${label}</h2>`, "g"))).toHaveLength(1);
    }
    for (const s of twoByTwo) expect(html).toContain(`id="shot-${numbers.get(s.id)}"`);
  });

  it("escapes finding titles", () => {
    const findings: FindingsFile = {
      ranked: [{ rank: 1, title: "<script>alert(1)</script>", kind: "polish", shots: [1], detail: "a & b" }],
      byShot: { "1": ["<b>note</b>"] },
    };
    const out = renderSheet(run, findings);
    expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(out).not.toContain("<script>");
    expect(out).toContain("a &amp; b");
    expect(out).toContain("&lt;b&gt;note&lt;/b&gt;");
  });

  it("links ranked findings to their shots, and says Not reviewed yet without findings", () => {
    const findings: FindingsFile = {
      ranked: [{ rank: 1, title: "Weather below the fold", kind: "order", shots: [1, 5], detail: "x" }],
      byShot: {},
    };
    const out = renderSheet(run, findings);
    expect(out).toContain('href="#shot-1"');
    expect(out).toContain('href="#shot-5"');
    expect(out).not.toContain("Not reviewed yet");
    expect(html).toContain("Not reviewed yet");
  });

  it("shows not captured for a gap and for a shot missing from the run", () => {
    const gapId = twoByTwo[0].id;
    const missing = renderSheet(runOf(twoByTwo.slice(1), [gapId]), null);
    const cell = missing.slice(missing.indexOf(`id="shot-${numbers.get(gapId)}"`));
    expect(cell.slice(0, cell.indexOf("</li>"))).toContain("not captured");
    expect(cell.slice(0, cell.indexOf("</li>"))).not.toContain("<img");
    expect((html.match(/not captured/g) ?? []).length).toBeGreaterThan(0);
  });

  it("makes no external requests", () => {
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("labels dark extras as light-only and shows the moment pill", () => {
    const dark = matrix.filter((s) => s.set === "extra" && s.theme === "dark");
    const out = renderSheet(runOf([...twoByTwo, ...dark]), null);
    expect(out).toContain("dark requested: Share is light-only");
    expect(out).toContain("5 days to go");
  });

  it("links continuation parts of a tall full image", () => {
    const id = twoByTwo[0].id;
    const out = renderSheet(run, null, new Map([[id, 3]]));
    expect(out).toContain(`img/${id}-full-2.webp`);
    expect(out).toContain(`img/${id}-full-3.webp`);
  });
});

describe("sliceFiles", () => {
  it("orders parts numerically, leaving out fold and end", () => {
    expect(sliceFiles(["a-part10.png", "a-fold.png", "a-part2.png", "a-end.png", "a-part1.png"])).toEqual([
      "a-part1.png",
      "a-part2.png",
      "a-part10.png",
    ]);
  });

  it("takes a lone unsuffixed file as the whole page", () => {
    expect(sliceFiles(["a.png", "a-fold.png", "a-end.png"])).toEqual(["a.png"]);
  });

  it("returns nothing when only fold and end exist", () => {
    expect(sliceFiles(["a-fold.png", "a-end.png"])).toEqual([]);
  });
});

describe("renderSheet without slices or with why", () => {
  it("shows the fold with no full link when a shot has no slices", () => {
    const id = twoByTwo[0].id;
    const out = renderSheet(runOf(twoByTwo), null, new Map([[id, 0]]));
    expect(out).not.toContain(`img/${id}-full.webp`);
    expect(out).toContain(`img/${id}-fold.webp`);
  });

  it("shows a moment's why line", () => {
    const run = runOf(twoByTwo);
    run.moments[0].why = "5 days before the start";
    expect(renderSheet(run, null)).toContain("5 days before the start");
  });
});

describe("renderSheet escaping", () => {
  it("escapes ranked shot entries, rank and why", () => {
    const run = runOf(twoByTwo);
    run.moments[0].why = "Stop <b>A</b> to B";
    const findings = {
      ranked: [{ rank: '1"><img src=x>', title: "t", kind: "polish", shots: ['1"><script>x</script>'], detail: "d" }],
      byShot: {},
    } as unknown as FindingsFile;
    const out = renderSheet(run, findings);
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("<img src=x>");
    expect(out).toContain("Stop &lt;b&gt;A&lt;/b&gt; to B");
  });
});
