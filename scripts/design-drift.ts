/**
 * Design-system drift scan (health audit 2026-12-08, Part 1).
 *
 * A line scanner, not an AST: it reads every .tsx/.ts/.css file under app/
 * and components/ and reports raw values that bypass the tokens in
 * app/globals.css — hex and rgb()/hsl() literals, arbitrary Tailwind values
 * (`p-[13px]`, `z-[60]`), pixel lengths in inline style objects and literal
 * motion durations.
 *
 * Not drift: anything referencing a token (`var(--…)`), currentColor,
 * transparent, CSS custom-property definitions (the tokens themselves),
 * comments, SVG path data and test files.
 *
 *   npm run audit:drift [-- --json <out>]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type DriftKind =
  | "hex"
  | "rgb"
  | "arbitrary-spacing"
  | "arbitrary-size"
  | "arbitrary-radius"
  | "arbitrary-text"
  | "arbitrary-color"
  | "arbitrary-z"
  | "arbitrary-shadow"
  | "inline-style-px"
  | "duration-ms";

export type DriftHit = { file: string; line: number; kind: DriftKind; raw: string };

const DRIFT_KINDS: DriftKind[] = [
  "hex",
  "rgb",
  "arbitrary-spacing",
  "arbitrary-size",
  "arbitrary-radius",
  "arbitrary-text",
  "arbitrary-color",
  "arbitrary-z",
  "arbitrary-shadow",
  "inline-style-px",
  "duration-ms",
];

const SPACING = new Set([
  "p", "px", "py", "pt", "pr", "pb", "pl", "ps", "pe",
  "m", "mx", "my", "mt", "mr", "mb", "ml", "ms", "me",
  "gap", "gap-x", "gap-y", "space-x", "space-y",
  "inset", "inset-x", "inset-y", "top", "right", "bottom", "left", "start", "end",
  "translate-x", "translate-y", "scroll-m", "scroll-mt", "scroll-mb", "scroll-p", "scroll-pt", "scroll-pb", "indent",
]);
const SIZE = new Set(["w", "h", "min-w", "min-h", "max-w", "max-h", "size", "basis"]);
const COLOR = new Set(["bg", "fill", "stroke", "from", "via", "to", "ring", "outline", "decoration", "caret", "accent", "divide", "placeholder"]);
const BORDER = /^border(-[xytrblse])?$/;
const TYPO = new Set(["leading", "tracking"]);

const COLOR_VALUE = /^(#|rgba?\(|hsla?\(|oklch\(|color:)/i;
const LENGTH_VALUE = /^(length:)?-?(\d|\.\d|calc\(|clamp\(|min\(|max\()/;

const ARBITRARY = /(?<![\w\]-])-?([a-z][a-z0-9-]*)-\[([^\]\s"'`]+)\]/g;
const HEX = /(?<![\w&#])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const RGB = /\b(?:rgba?|hsla?)\(\s*[\d.]/g;
const SVG_PATH_DATA = /\b(?:d|path)=(?:"[^"]*"|'[^']*'|\{["'`][^"'`]*["'`]\})/g;
const STYLE_LENGTH =
  /\b(width|height|minWidth|minHeight|maxWidth|maxHeight|margin\w*|padding\w*|top|left|right|bottom|inset|gap|rowGap|columnGap|fontSize|borderRadius|borderWidth|letterSpacing)\s*:\s*(["'`]?)(-?\d+(?:\.\d+)?)(px)?\2/g;
const MOTION_DURATION = /\b(duration|delay)\s*:\s*(\d*\.?\d+)(?![\d.]|m?s\b|\s*\))/g;
const CSS_DURATION = /\b(?:transition|animation)[\w-]*\s*:[^;]*?\b(\d*\.?\d+)(m?s)\b/g;
const ARBITRARY_MOTION_PROPERTY = /\[(?:animation|transition)-(?:duration|delay):(\d*\.?\d+)(m?s)\]/g;

const toMs = (n: string, unit: string) => Number(n) * (unit === "s" ? 1000 : 1);

// Motion takes seconds, so a duration of 1000+ or a delay of 10+ is a timer
// (toast timeout, dnd-kit touch hold), not an animation.
function isMotionLiteral(key: string, n: number): boolean {
  if (n === 0) return false;
  return key === "delay" ? n < 10 : n < 1000;
}

function classifyArbitrary(prefix: string, value: string): DriftKind | null {
  if (/var\(|^url\(|currentColor|transparent|^inherit$/i.test(value)) return null;
  if (prefix === "duration" || prefix === "delay") return "duration-ms";
  if (prefix === "z") return "arbitrary-z";
  if (prefix === "shadow" || prefix === "drop-shadow") return "arbitrary-shadow";
  if (prefix === "rounded" || prefix.startsWith("rounded-")) return "arbitrary-radius";
  if (prefix === "text") {
    if (COLOR_VALUE.test(value)) return "arbitrary-color";
    return LENGTH_VALUE.test(value) ? "arbitrary-text" : null;
  }
  if (TYPO.has(prefix)) return "arbitrary-text";
  if (BORDER.test(prefix)) return COLOR_VALUE.test(value) ? "arbitrary-color" : "arbitrary-size";
  if (COLOR.has(prefix)) return COLOR_VALUE.test(value) ? "arbitrary-color" : null;
  if (SPACING.has(prefix)) return "arbitrary-spacing";
  if (SIZE.has(prefix)) return "arbitrary-size";
  return null;
}

function blank(s: string, start: number, end: number): string {
  return s.slice(0, start) + " ".repeat(end - start) + s.slice(end);
}

export function scanSource(file: string, text: string): DriftHit[] {
  if (/\.test\.[jt]sx?$/.test(file) || file.endsWith(".d.ts")) return [];
  const isCss = file.endsWith(".css");
  const hits: DriftHit[] = [];
  let inBlockComment = false;
  let styleDepth = 0;

  text.split("\n").forEach((original, i) => {
    const line = i + 1;
    let src = original;

    if (inBlockComment) {
      const close = src.indexOf("*/");
      if (close === -1) return;
      src = blank(src, 0, close + 2);
      inBlockComment = false;
    }
    src = src.replace(/\/\*.*?\*\//g, (m) => " ".repeat(m.length));
    const open = src.indexOf("/*");
    if (open !== -1) {
      src = src.slice(0, open);
      inBlockComment = true;
    }
    if (!isCss) src = src.replace(/(^|[^:"'`\w])\/\/.*$/, "$1");
    if (isCss && /^\s*--[\w-]+\s*:/.test(src)) return;

    const add = (kind: DriftKind, raw: string) => hits.push({ file, line, kind, raw });

    src = src.replace(SVG_PATH_DATA, (m) => " ".repeat(m.length));

    if (!isCss) {
      src = src.replace(ARBITRARY, (m, prefix: string, value: string) => {
        const kind = classifyArbitrary(prefix, value);
        if (!kind) return m;
        add(kind, m.replace(/^-/, ""));
        return " ".repeat(m.length);
      });

      const styleStart = src.indexOf("style={{");
      if (styleStart !== -1 || styleDepth > 0) {
        const from = styleStart !== -1 && styleDepth === 0 ? styleStart + "style=".length : 0;
        const segment = src.slice(from);
        let depth = styleDepth;
        let end = segment.length;
        for (let c = 0; c < segment.length; c++) {
          if (segment[c] === "{") depth++;
          else if (segment[c] === "}") {
            depth--;
            if (depth === 0) {
              end = c;
              break;
            }
          }
        }
        styleDepth = depth;
        for (const m of segment.slice(0, end).matchAll(STYLE_LENGTH)) {
          if (Number(m[3]) !== 0 && (m[2] === "" || m[4] === "px")) add("inline-style-px", m[0]);
        }
      }

      src = src.replace(ARBITRARY_MOTION_PROPERTY, (m, n: string, unit: string) => {
        if (toMs(n, unit) >= 1) add("duration-ms", m);
        return " ".repeat(m.length);
      });
      for (const m of src.matchAll(MOTION_DURATION)) if (isMotionLiteral(m[1], Number(m[2]))) add("duration-ms", m[0]);
    } else {
      for (const m of src.matchAll(CSS_DURATION)) if (toMs(m[1], m[2]) >= 1) add("duration-ms", m[0].trim());
    }

    for (const m of src.matchAll(HEX)) add("hex", m[0]);
    for (const m of src.matchAll(RGB)) add("rgb", m[0]);
  });

  return hits;
}

export function summarise(hits: DriftHit[]): { byKind: Record<DriftKind, number>; byFile: { file: string; count: number }[] } {
  const byKind = Object.fromEntries(DRIFT_KINDS.map((k) => [k, 0])) as Record<DriftKind, number>;
  const files = new Map<string, number>();
  for (const h of hits) {
    byKind[h.kind]++;
    files.set(h.file, (files.get(h.file) ?? 0) + 1);
  }
  const byFile = [...files].map(([file, count]) => ({ file, count })).sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
  return { byKind, byFile };
}

function sourceFiles(root: string): string[] {
  return ["app", "components"].flatMap((dir) =>
    readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
      .map((f) => path.join(dir, f).split(path.sep).join("/"))
      .filter((f) => /\.(tsx|ts|css)$/.test(f) && !f.endsWith(".d.ts") && !/\.test\./.test(f)),
  );
}

function main() {
  const root = process.cwd();
  const hits = sourceFiles(root).flatMap((f) => scanSource(f, readFileSync(path.join(root, f), "utf8")));
  const summary = summarise(hits);

  console.log(`Design drift: ${hits.length} hits in ${summary.byFile.length} files\n`);
  for (const k of DRIFT_KINDS) console.log(`  ${k.padEnd(18)} ${summary.byKind[k]}`);
  console.log("\nTop files:");
  for (const { file, count } of summary.byFile.slice(0, 20)) console.log(`  ${String(count).padStart(4)}  ${file}`);

  const jsonAt = process.argv.indexOf("--json");
  if (jsonAt !== -1) {
    const out = process.argv[jsonAt + 1];
    writeFileSync(out, JSON.stringify({ summary, hits }, null, 2));
    console.log(`\nWrote ${out}`);
  }
}

if (process.argv[1]?.endsWith("design-drift.ts")) main();
