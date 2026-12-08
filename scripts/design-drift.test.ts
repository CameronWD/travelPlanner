import { describe, expect, it } from "vitest";
import { scanSource, summarise, type DriftHit } from "./design-drift";

const kinds = (hits: DriftHit[]) => hits.map((h) => h.kind).sort();

describe("scanSource", () => {
  it("classifies each arbitrary Tailwind value once, on the right line", () => {
    const text = [
      "export function X() {",
      '  return <div className="p-[13px] text-[15px] rounded-[28px] z-[60] bg-[#ff6b4a] shadow-[0_1px_2px_rgba(0,0,0,.1)]" />;',
      "}",
    ].join("\n");
    const hits = scanSource("components/x.tsx", text);
    expect(kinds(hits)).toEqual(
      ["arbitrary-color", "arbitrary-radius", "arbitrary-shadow", "arbitrary-spacing", "arbitrary-text", "arbitrary-z"].sort(),
    );
    expect(hits.every((h) => h.line === 2 && h.file === "components/x.tsx")).toBe(true);
  });

  it("counts arbitrary shadows even when they read a token colour", () => {
    const hits = scanSource("a.tsx", '<b className="hover:shadow-[5px_5px_0_hsl(var(--coral))] shadow-[2px_2px_0_currentColor]" />');
    expect(hits.map((h) => [h.kind, h.raw])).toEqual([
      ["arbitrary-shadow", "shadow-[5px_5px_0_hsl(var(--coral))]"],
      ["arbitrary-shadow", "shadow-[2px_2px_0_currentColor]"],
    ]);
  });

  it("flags pixel lengths in inline style objects", () => {
    expect(kinds(scanSource("a.tsx", "<div style={{ width: 12 }} />"))).toEqual(["inline-style-px"]);
    expect(kinds(scanSource("a.tsx", '<div style={{ marginTop: "8px" }} />'))).toEqual(["inline-style-px"]);
  });

  it("flags raw hex, but never inside SVG path data", () => {
    expect(kinds(scanSource("a.ts", 'const c = "#1d1d1b"'))).toEqual(["hex"]);
    const hits = scanSource("a.tsx", '<path d="M10 10 L20 20" fill="#000"/>');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ kind: "hex", raw: "#000" });
    expect(scanSource("a.tsx", '<path d="M10 10 #abc L20 20" />')).toEqual([]);
  });

  it("flags literal motion durations and arbitrary duration classes", () => {
    expect(kinds(scanSource("a.tsx", "<m.div transition={{ duration: 0.3 }} />"))).toEqual(["duration-ms"]);
    expect(kinds(scanSource("a.tsx", '<div className="duration-[250ms]" />'))).toEqual(["duration-ms"]);
    expect(kinds(scanSource("a.tsx", '<span className="[animation-delay:700ms] motion-reduce:[animation-delay:0s]" />'))).toEqual(["duration-ms"]);
    expect(kinds(scanSource("a.css", ".x { animation: pop 180ms ease; }"))).toEqual(["duration-ms"]);
  });

  it("does not read zero durations, timers or reduced-motion resets as motion drift", () => {
    expect(scanSource("a.tsx", "const t = reduce ? { duration: 0 } : spring;")).toEqual([]);
    expect(scanSource("a.ts", "export const TOAST = { duration: 5000 };")).toEqual([]);
    expect(scanSource("a.ts", "export const TOUCH_ACTIVATION = { delay: 200, tolerance: 8 } as const;")).toEqual([]);
    expect(scanSource("a.css", "* { animation-duration: 0.01ms !important; transition-duration: 0.01ms; }")).toEqual([]);
    expect(scanSource("a.css", ".x { animation-delay: 0s; }")).toEqual([]);
  });

  it("passes scale utilities", () => {
    expect(scanSource("a.tsx", '<div className="p-4 text-sm rounded-xl" />')).toEqual([]);
  });

  it("skips test files", () => {
    expect(scanSource("components/x.test.tsx", 'const c = "#1d1d1b"')).toEqual([]);
  });

  it("treats token references, currentColor and transparent as non-drift", () => {
    expect(
      scanSource("a.tsx", '<div className="bg-[var(--color-x)] w-[var(--w)] fill-current text-transparent" style={{ color: "currentColor" }} />'),
    ).toEqual([]);
    expect(scanSource("a.css", ".x { color: hsl(var(--foreground)); }")).toEqual([]);
  });

  it("skips token definitions in CSS", () => {
    const css = [":root {", "  --background: 40 100% 98%; /* #FFFBF3 */", "  --shadow-cta: 4px 4px 0 #ff6b4a;", "}", ".x { color: #ff0000; }"].join("\n");
    const hits = scanSource("app/globals.css", css);
    expect(hits).toEqual([{ file: "app/globals.css", line: 5, kind: "hex", raw: "#ff0000" }]);
  });

  it("ignores hex in comments", () => {
    expect(scanSource("a.ts", "// coral is #FF6B4A\nconst x = 1; /* #fff */")).toEqual([]);
  });
});

describe("summarise", () => {
  it("counts by kind and sorts files by count, descending", () => {
    const hits: DriftHit[] = [
      { file: "a.tsx", line: 1, kind: "hex", raw: "#fff" },
      { file: "b.tsx", line: 1, kind: "hex", raw: "#000" },
      { file: "b.tsx", line: 2, kind: "arbitrary-z", raw: "z-[60]" },
    ];
    const s = summarise(hits);
    expect(s.byKind.hex).toBe(2);
    expect(s.byKind["arbitrary-z"]).toBe(1);
    expect(s.byKind["duration-ms"]).toBe(0);
    expect(s.byFile).toEqual([
      { file: "b.tsx", count: 2 },
      { file: "a.tsx", count: 1 },
    ]);
  });
});
