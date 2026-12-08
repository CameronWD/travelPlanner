// npm run design:codemod -- [--dry] '<glob or path>' ...
// Quote globs: `[tripId]` is matched literally here, but unquoted it is a character class to the shell.
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { isDesignExempt } from "./design-exempt";

export type RewriteKind = "type" | "radius" | "shadow" | "weight" | "duration" | "z" | "spacing";
export type Unresolved = { line: number; raw: string };

type Mapped = { out: string[]; kind: RewriteKind } | "unresolved" | null;

const SPACING = new Set([
  "p", "px", "py", "pt", "pr", "pb", "pl", "ps", "pe",
  "m", "mx", "my", "mt", "mr", "mb", "ml", "ms", "me",
  "gap", "gap-x", "gap-y", "space-x", "space-y",
  "inset", "inset-x", "inset-y", "top", "right", "bottom", "left", "start", "end",
  "translate-x", "translate-y", "scroll-m", "scroll-mt", "scroll-mb", "scroll-p", "scroll-pt", "scroll-pb", "indent",
]);

const NAMED_TEXT: Record<string, string | null> = {
  xs: "meta", sm: "body", base: "body", lg: "title", xl: "section", "2xl": "section", "3xl": "page", "4xl": "display",
  "5xl": null, "6xl": null, "7xl": null, "8xl": null, "9xl": null,
};
const NAMED_SHADOW: Record<string, string[]> = {
  "hard-5": ["shadow-hard-4"],
  soft: ["shadow-hard-2"],
  "soft-lg": ["shadow-hard-2"],
  cta: ["shadow-pop", "shadow-pop-coral"],
  sm: ["shadow-hard-1"],
  md: ["shadow-hard-2"],
  lg: ["shadow-hard-3"],
  xl: ["shadow-hard-4"],
  "2xl": ["shadow-hard-4"],
};
const NAMED_DURATION = /^duration-(\d+)$/;
const Z: Record<string, string> = { "500": "z-map-overlay", "60": "z-progress", "1": "z-sticky" };
const POP_HUES = new Set(["coral", "sun", "teal"]);
const INK = new Set(["shadow-ink", "border"]);
const CN_CALLEES = new Set(["cn", "clsx", "cx", "twMerge", "twJoin"]);
const CLASS_NAME = /class(es|name|names)?$/i;
const KEYWORD_VALUE = /^(inherit|initial|unset|revert|auto|none)$/;

function themeColours(): { names: Set<string>; byVar: Map<string, string> } {
  const names = new Set<string>();
  const byVar = new Map<string, string>();
  const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
  for (const m of css.matchAll(/--color-([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    names.add(m[1]);
    const v = /^hsl\(var\(--([a-z0-9-]+)\)\)$/.exec(m[2].trim());
    if (v) byVar.set(v[1], m[1]);
  }
  return { names, byVar };
}
const THEME = themeColours();

function toPx(value: string): number | null {
  const m = /^(-?\d*\.?\d+)(px|rem)?$/.exec(value);
  if (!m) return null;
  if (!m[2] && Number(m[1]) !== 0) return null;
  return Number(m[1]) * (m[2] === "rem" ? 16 : 1);
}

function typeToken(px: number): string | null {
  if (px < 10 || px >= 48) return null;
  if (px <= 11.5) return "caption";
  if (px <= 13.5) return "meta";
  if (px <= 16.5) return "body";
  if (px <= 19.5) return "title";
  if (px <= 25) return "section";
  if (px <= 31) return "page";
  return "display";
}

function radiusToken(px: number): string | null {
  if (px === 0) return "none";
  if (px >= 3 && px <= 4) return "full";
  if (px >= 8 && px <= 12) return "sm";
  if (px >= 14 && px <= 16) return "md";
  if (px >= 18 && px <= 22) return "lg";
  if (px >= 24 && px <= 28) return "xl";
  if (px >= 9999) return "full";
  return null;
}

// Under 16px a .5 step (2px) is allowed and a tie goes to the whole step; from 16px on, whole steps only and a tie goes down.
function spacingStep(px: number): string {
  if (px === 0) return "0";
  if (px === 1) return "px";
  if (px === 18) return "gutter";
  const q = px / 4;
  if (px < 16) {
    const lo = Math.floor(q * 2) / 2;
    const hi = lo + 0.5;
    if (q - lo < hi - q) return String(lo);
    if (hi - q < q - lo) return String(hi);
    return String(Number.isInteger(lo) ? lo : hi);
  }
  return String(q - Math.floor(q) > 0.5 ? Math.ceil(q) : Math.floor(q));
}

const DURATIONS: [string, number][] = [["fast", 120], ["base", 180], ["slow", 320]];
function durationToken(ms: number): string | null {
  if (ms === 0) return "0";
  if (ms >= 600) return null;
  let best = DURATIONS[0];
  for (const d of DURATIONS) if (Math.abs(ms - d[1]) < Math.abs(ms - best[1])) best = d;
  return best[0];
}

function splitTopLevel(value: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === sep && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

type Colour = { hue: string; alpha: string | null; themeName: string | null };
function parseColour(raw: string): Colour | null {
  if (/^currentcolor$/i.test(raw)) return { hue: "current", alpha: null, themeName: null };
  const hsl = /^hsl\(var\(--([a-z0-9-]+)\)\s*(?:\/\s*([\d.]+%?))?\)$/.exec(raw);
  if (hsl) return { hue: hsl[1], alpha: hsl[2] ?? null, themeName: THEME.byVar.get(hsl[1]) ?? null };
  const v = /^var\(--color-([a-z0-9-]+)\)$/.exec(raw);
  if (v) return { hue: v[1], alpha: null, themeName: THEME.names.has(v[1]) ? v[1] : null };
  return null;
}

function alphaSuffix(alpha: string | null): string {
  if (!alpha) return "";
  if (alpha.endsWith("%")) return `/${alpha.slice(0, -1)}`;
  return `/${Math.round(Number(alpha) * 100)}`;
}

function mapShadowValue(value: string, variants: string[]): Mapped {
  const layers = splitTopLevel(value.replace(/_/g, " "), ",");
  if (layers.length !== 1) return "unresolved";
  const parts = splitTopLevel(layers[0].trim(), " ").filter(Boolean);
  const colour = parseColour(parts[parts.length - 1]);
  if (!colour) return "unresolved";
  const lengths = parts.slice(0, -1).map(toPx);
  if (lengths.some((n) => n === null)) return "unresolved";
  const n = lengths as number[];

  if (n.length === 4 && n[0] === 0 && n[1] === 0 && n[2] === 0 && n[3] > 0) {
    if (!colour.themeName) return "unresolved";
    return { out: [`ring-${n[3]}`, `ring-${colour.themeName}${alphaSuffix(colour.alpha)}`], kind: "shadow" };
  }
  if (n.length !== 3 || n[0] !== n[1] || n[0] <= 0 || n[2] !== 0 || colour.alpha) return "unresolved";
  const offset = n[0];
  const hue = colour.hue;
  if (hue === "current" || POP_HUES.has(hue)) {
    if (offset < 4 || offset > 5) return "unresolved";
    return { out: ["shadow-pop", `shadow-pop-${hue}`], kind: "shadow" };
  }
  if (INK.has(hue)) {
    if (offset === 1) return { out: [variants.includes("active") ? "shadow-pressed" : "shadow-hard-1"], kind: "shadow" };
    const hard: Record<number, string> = { 3: "hard-1", 4: "hard-2", 5: "hard-3", 6: "hard-4", 7: "hard-4", 8: "hard-4" };
    return hard[offset] ? { out: [`shadow-${hard[offset]}`], kind: "shadow" } : "unresolved";
  }
  return "unresolved";
}

function mapArbitrary(prefix: string, value: string, modifier: string, negative: boolean, variants: string[]): Mapped {
  const neg = negative ? "-" : "";
  if (prefix === "shadow") return negative || modifier ? "unresolved" : mapShadowValue(value, variants);

  if (prefix === "text") {
    const v = value.replace(/^length:/, "");
    const px = toPx(v);
    if (px === null) return /^(-?\d|\.\d|calc\(|clamp\(|min\(|max\()/.test(v) ? "unresolved" : null;
    const t = typeToken(px);
    return t ? { out: [`text-${t}${modifier}`], kind: "type" } : "unresolved";
  }

  if (prefix === "rounded" || prefix.startsWith("rounded-")) {
    if (KEYWORD_VALUE.test(value)) return null;
    const px = value === "50%" ? 9999 : toPx(value);
    const t = px === null ? null : radiusToken(px);
    return t ? { out: [`${prefix}-${t}`], kind: "radius" } : "unresolved";
  }

  if (prefix === "z") {
    const t = Z[value];
    return t ? { out: [`${neg}${t}`], kind: "z" } : "unresolved";
  }

  if (prefix === "duration") {
    const dur = /^var\(--dur-(fast|base|slow|exit)\)$/.exec(value);
    if (dur) return { out: [`duration-${dur[1]}`], kind: "duration" };
    const m = /^(\d*\.?\d+)(ms|s)$/.exec(value);
    if (!m) return "unresolved";
    const t = durationToken(Number(m[1]) * (m[2] === "s" ? 1000 : 1));
    return t ? { out: [`duration-${t}`], kind: "duration" } : "unresolved";
  }

  if (SPACING.has(prefix)) {
    if (KEYWORD_VALUE.test(value)) return null;
    const px = toPx(value);
    if (px === null || Math.abs(px) >= 48) return "unresolved";
    const sign = (px < 0) !== negative && px !== 0 ? "-" : "";
    return { out: [`${sign}${prefix}-${spacingStep(Math.abs(px))}`], kind: "spacing" };
  }

  return null;
}

function mapBare(util: string): Mapped {
  if (util === "font-medium") return { out: ["font-semibold"], kind: "weight" };

  const text = /^text-([a-z0-9]+)(\/.+)?$/.exec(util);
  if (text && text[1] in NAMED_TEXT) {
    const t = NAMED_TEXT[text[1]];
    return t ? { out: [`text-${t}${text[2] ?? ""}`], kind: "type" } : "unresolved";
  }

  const rounded = /^rounded(?:-(t|r|b|l|tl|tr|br|bl|s|e|ss|se|es|ee))?(?:-(.+))?$/.exec(util);
  if (rounded) {
    const side = rounded[1] ? `-${rounded[1]}` : "";
    if (rounded[2] === undefined) return { out: [`rounded${side}-full`], kind: "radius" };
    if (rounded[2] === "2xl" || rounded[2] === "3xl") return { out: [`rounded${side}-xl`], kind: "radius" };
    return null;
  }

  if (util === "shadow") return { out: ["shadow-hard-1"], kind: "shadow" };
  const shadow = /^shadow-(.+)$/.exec(util);
  if (shadow && NAMED_SHADOW[shadow[1]]) return { out: NAMED_SHADOW[shadow[1]], kind: "shadow" };

  const duration = NAMED_DURATION.exec(util);
  if (duration) {
    const t = durationToken(Number(duration[1]));
    if (t === "0") return null;
    return t ? { out: [`duration-${t}`], kind: "duration" } : "unresolved";
  }
  return null;
}

function splitVariants(token: string): { variants: string[]; util: string } {
  let depth = 0;
  let start = 0;
  const variants: string[] = [];
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth--;
    else if (ch === ":" && depth === 0) {
      variants.push(token.slice(start, i));
      start = i + 1;
    }
  }
  return { variants, util: token.slice(start) };
}

const ARBITRARY = /^([a-z][a-z0-9-]*?)-\[([^\]]+)\](\/\S+)?$/;

export function migrateToken(token: string, inClassContext: boolean): Mapped {
  const { variants, util: full } = splitVariants(token);
  let util = full;
  const leadBang = util.startsWith("!") ? "!" : "";
  if (leadBang) util = util.slice(1);
  const trailBang = util.endsWith("!") ? "!" : "";
  if (trailBang) util = util.slice(0, -1);
  const negative = util.startsWith("-");
  if (negative) util = util.slice(1);

  const arb = ARBITRARY.exec(util);
  let mapped: Mapped;
  if (arb) mapped = mapArbitrary(arb[1], arb[2], arb[3] ?? "", negative, variants);
  else if (!inClassContext || negative) mapped = null;
  else mapped = mapBare(util);

  if (!mapped || mapped === "unresolved") return mapped;
  const prefix = variants.map((v) => `${v}:`).join("");
  return { kind: mapped.kind, out: mapped.out.map((u) => `${prefix}${leadBang}${u}${trailBang}`) };
}

function propertyName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  return null;
}

function isClassContext(literal: ts.Node): boolean {
  let child: ts.Node = literal;
  if (ts.isTemplateHead(literal)) child = literal.parent;
  else if (ts.isTemplateMiddle(literal) || ts.isTemplateTail(literal)) child = literal.parent.parent;
  const steps: { name: string; via: "key" | "value" }[] = [];

  for (let p = child.parent; p; child = p, p = p.parent) {
    if (ts.isJsxAttribute(p)) return CLASS_NAME.test(p.name.getText());
    if (
      ts.isJsxExpression(p) || ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isSatisfiesExpression(p) ||
      ts.isTypeAssertionExpression(p) || ts.isNonNullExpression(p) || ts.isArrayLiteralExpression(p) ||
      ts.isObjectLiteralExpression(p) || ts.isTemplateSpan(p) || ts.isTemplateExpression(p) || ts.isSpreadElement(p) ||
      ts.isReturnStatement(p) || ts.isBlock(p)
    ) continue;
    if (ts.isIfStatement(p)) {
      if (child === p.expression) return false;
      continue;
    }
    if (ts.isConditionalExpression(p)) {
      if (child === p.condition) return false;
      continue;
    }
    if (ts.isBinaryExpression(p)) {
      const op = p.operatorToken.kind;
      if (op === ts.SyntaxKind.PlusToken) continue;
      const logical = op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken;
      if (logical && child === p.right) continue;
      return false;
    }
    if (ts.isPropertyAssignment(p)) {
      const name = propertyName(p.name);
      if (name === null) return false;
      if (child === p.name) steps.push({ name, via: "key" });
      else {
        if (CLASS_NAME.test(name)) return true;
        steps.push({ name, via: "value" });
      }
      continue;
    }
    if (ts.isArrowFunction(p) || ts.isFunctionExpression(p)) {
      if (child !== p.body) return false;
      continue;
    }
    if (ts.isFunctionDeclaration(p)) return !!p.name && CLASS_NAME.test(p.name.text);
    if (ts.isVariableDeclaration(p)) return child === p.initializer && ts.isIdentifier(p.name) && CLASS_NAME.test(p.name.text);
    if (ts.isPropertyAccessExpression(p) && p.name.text === "join" && child === p.expression && ts.isCallExpression(p.parent) && p.parent.expression === p) {
      p = p.parent;
      continue;
    }
    if (ts.isCallExpression(p)) {
      if (child === p.expression || !ts.isIdentifier(p.expression)) return false;
      const callee = p.expression.text;
      if (CN_CALLEES.has(callee)) return steps.length === 0 || (steps.length === 1 && steps[0].via === "key");
      if (callee === "cva") {
        const arg = p.arguments.indexOf(child as ts.Expression);
        if (arg === 0) return steps.length === 0;
        if (arg !== 1 || steps.some((s) => s.via === "key")) return false;
        return steps[steps.length - 1]?.name === "variants";
      }
      return false;
    }
    return false;
  }
  return false;
}

function isModuleSpecifier(node: ts.Node): boolean {
  const p = node.parent;
  return (
    ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p) || ts.isLiteralTypeNode(p) ||
    (ts.isCallExpression(p) && (p.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(p.expression) && p.expression.text === "require")))
  );
}

export type MigrateResult = { output: string; unresolved: Unresolved[]; rewrites: Record<RewriteKind, number> };

export function migrate(source: string, fileName = "x.tsx"): MigrateResult {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const edits: { start: number; end: number; text: string }[] = [];
  const unresolved: Unresolved[] = [];
  const rewrites: Record<RewriteKind, number> = { type: 0, radius: 0, shadow: 0, weight: 0, duration: 0, z: 0, spacing: 0 };

  const visitLiteral = (node: ts.Node, from: number, to: number, gluedStart: boolean, gluedEnd: boolean) => {
    const body = source.slice(from, to);
    const inClass = isClassContext(node);
    for (const m of body.matchAll(/\S+/g)) {
      const start = m.index!;
      const end = start + m[0].length;
      const glued = (gluedStart && start === 0) || (gluedEnd && end === body.length);
      const res = migrateToken(m[0], inClass);
      if (!res) continue;
      if (res === "unresolved" || glued) {
        unresolved.push({ line: sf.getLineAndCharacterOfPosition(from + start).line + 1, raw: m[0] });
        continue;
      }
      rewrites[res.kind]++;
      edits.push({ start: from + start, end: from + end, text: res.out.join(" ") });
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!isModuleSpecifier(node)) visitLiteral(node, node.getStart(sf) + 1, node.end - 1, false, false);
      return;
    }
    if (ts.isTemplateHead(node)) return visitLiteral(node, node.getStart(sf) + 1, node.end - 2, false, true);
    if (ts.isTemplateMiddle(node)) return visitLiteral(node, node.getStart(sf) + 1, node.end - 2, true, true);
    if (ts.isTemplateTail(node)) return visitLiteral(node, node.getStart(sf) + 1, node.end - 1, true, false);
    ts.forEachChild(node, visit);
  };
  visit(sf);

  let output = source;
  for (const e of edits.sort((a, b) => b.start - a.start)) output = output.slice(0, e.start) + e.text + output.slice(e.end);
  unresolved.sort((a, b) => a.line - b.line);
  return { output, unresolved, rewrites };
}

export function migrateClasses(source: string, fileName = "x.tsx"): { output: string; unresolved: Unresolved[] } {
  const { output, unresolved } = migrate(source, fileName);
  return { output, unresolved };
}

function walk(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f).split(path.sep).join("/"));
}

// Brackets are always literal here: Next's dynamic segments ([tripId]) are everywhere, character classes nowhere.
export function expandArgs(args: string[], root = process.cwd()): string[] {
  const files = new Set<string>();
  for (const arg of args) {
    const abs = path.resolve(root, arg);
    if (existsSync(abs)) {
      const stat = statSync(abs);
      const rel = path.relative(root, abs).split(path.sep).join("/");
      if (stat.isDirectory()) walk(rel).forEach((f) => files.add(f));
      else files.add(rel);
      continue;
    }
    const segments = arg.split("/");
    const firstGlob = segments.findIndex((s) => /[*?{]/.test(s));
    const base = firstGlob === -1 ? arg : segments.slice(0, firstGlob).join("/") || ".";
    if (!existsSync(path.resolve(root, base))) continue;
    const pattern = path.posix.normalize(arg).replace(/[[\]]/g, (c) => (c === "[" ? "[[]" : "[]]"));
    for (const f of walk(base === "." ? "." : base)) {
      const rel = path.posix.normalize(f);
      if (path.posix.matchesGlob(rel, pattern)) files.add(rel);
    }
  }
  return [...files]
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts") && !/\.test\.tsx?$/.test(f) && !f.includes("__snapshots__"))
    .filter((f) => !isDesignExempt(f))
    .filter((f) => statSync(path.resolve(root, f)).isFile())
    .sort();
}

function main() {
  const argv = process.argv.slice(2);
  const dry = argv.includes("--dry");
  const files = expandArgs(argv.filter((a) => a !== "--dry"));
  const totals: Record<RewriteKind, number> = { type: 0, radius: 0, shadow: 0, weight: 0, duration: 0, z: 0, spacing: 0 };
  let unresolvedCount = 0;
  let changed = 0;

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const { output, unresolved, rewrites } = migrate(source, file);
    for (const k of Object.keys(totals) as RewriteKind[]) totals[k] += rewrites[k];
    unresolvedCount += unresolved.length;
    if (output !== source) {
      changed++;
      if (!dry) writeFileSync(file, output);
    }
    if (!dry && unresolved.length) {
      console.log(file);
      for (const u of unresolved) console.log(`  ${String(u.line).padStart(4)}  ${u.raw}`);
    }
  }

  console.log(`\n${dry ? "Dry run: " : ""}${files.length} files scanned, ${changed} ${dry ? "would change" : "changed"}`);
  for (const [k, n] of Object.entries(totals)) console.log(`  ${k.padEnd(9)} ${n}`);
  console.log(`  ${"rewrites".padEnd(9)} ${Object.values(totals).reduce((a, b) => a + b, 0)}`);
  console.log(`  ${"unresolved".padEnd(9)} ${unresolvedCount}`);
}

if (process.argv[1]?.endsWith("design-codemod.ts")) main();
