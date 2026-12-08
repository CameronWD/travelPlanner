import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";
import { atRule, decls, lightTheme, rule, utility } from "@/test/helpers/css";
import tokens from "./tokens.json";

const light = () => decls(lightTheme());
const dark = () => decls(rule(".dark"));
const theme = () => decls(atRule("theme", "inline"));
const typeTheme = () => decls(atRule("theme", ""));

const TYPE = ["caption", "meta", "body", "title", "section", "page", "display"] as const;
const RADIUS = ["sm", "md", "lg", "xl"] as const;
const SHADOW = ["hard-1", "hard-2", "hard-3", "hard-4", "pressed", "pop"] as const;
const DURATION = ["fast", "base", "slow", "exit", "stagger"] as const;
const Z = ["map-overlay", "sticky", "overlay", "progress"] as const;
const POP_HUES = ["coral", "sun", "teal", "ink", "current"] as const;

type Shadow = { offsetX: string; offsetY: string; blur: string; spread: string; color: string };
type ShadowToken = { $value: Shadow; $extensions?: { dark?: { color: string } } };

const cssVarOf = (ref: string) => `--${ref.replace(/^\{color\.(light|dark)\./, "").replace(/\}$/, "")}`;
const popOffset = () => `${tokens.shadow.pop.$value.offsetX} ${tokens.shadow.pop.$value.offsetY} 0`;
const shadowCss = (s: Shadow, color: string) => `${s.offsetX} ${s.offsetY} ${s.blur === "0px" ? "0" : s.blur} hsl(var(${color}))`;

function hslToHex(channels: string): string {
  const m = channels.match(/^(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)% (\d+(?:\.\d+)?)%(?: \/ (\d*\.?\d+))?$/);
  if (!m) throw new Error(`not hsl channels: ${channels}`);
  const h = Number(m[1]);
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}${m[4] === undefined ? "" : hex(Number(m[4]))}`;
}

describe("design/tokens.json mirrors app/globals.css", () => {
  it("names every scale token from the design-foundations constraints", () => {
    expect(Object.keys(tokens.type)).toEqual([...TYPE]);
    expect(Object.keys(tokens.radius)).toEqual(expect.arrayContaining([...RADIUS]));
    expect(Object.keys(tokens.shadow)).toEqual([...SHADOW]);
    expect(Object.keys(tokens.duration)).toEqual([...DURATION]);
    expect(Object.keys(tokens.z)).toEqual([...Z]);
    expect(tokens.spacing.gutter.$value).toBe("18px");
    expect(Object.keys(tokens.scrim)).toEqual(["light", "dark"]);
    expect(tokens.shadow.pop.$extensions.hues).toEqual([...POP_HUES]);

    for (const name of TYPE) expect(typeTheme()).toHaveProperty(`--text-${name}`);
    const t = theme();
    for (const name of RADIUS) expect(t).toHaveProperty(`--radius-${name}`);
    expect(t).toHaveProperty("--spacing-gutter");
    expect(t["--color-scrim"]).toBe("hsl(var(--scrim))");
    const l = light();
    for (const name of DURATION) expect(l).toHaveProperty(`--dur-${name}`);
    for (const name of Z) expect(l).toHaveProperty(`--z-${name}`);
    expect(l).toHaveProperty("--shadow-pop");
  });

  it("type scale is 11 / 13 / 15 / 17 / 22 / 28 / 40, each with its line-height and any non-zero tracking", () => {
    expect(TYPE.map((n) => tokens.type[n].$value.fontSize)).toEqual(["11px", "13px", "15px", "17px", "22px", "28px", "40px"]);
    const t = typeTheme();
    for (const name of TYPE) {
      const v: { fontSize: string; lineHeight: number; letterSpacing?: string } = tokens.type[name].$value;
      expect(t[`--text-${name}`], name).toBe(v.fontSize);
      expect(t[`--text-${name}--line-height`], name).toBe(String(v.lineHeight));
      expect(t[`--text-${name}--letter-spacing`], name).toBe(v.letterSpacing);
    }
  });

  it("radius scale is sm 10, md 14, lg 20, xl 24", () => {
    expect(RADIUS.map((n) => tokens.radius[n].$value)).toEqual(["10px", "14px", "20px", "24px"]);
    const t = theme();
    for (const name of RADIUS) expect(t[`--radius-${name}`], name).toBe(tokens.radius[name].$value);
  });

  it("hard shadows draw in ink in light and in the border colour in dark", () => {
    const l = light();
    const d = dark();
    for (const name of ["hard-1", "hard-2", "hard-3", "hard-4", "pressed"] as const) {
      const tok = tokens.shadow[name] as ShadowToken;
      const cssName = name === "pressed" ? "--shadow-pressed" : `--shadow-${name.slice(-1)}`;
      expect(l[cssName], name).toBe(shadowCss(tok.$value, cssVarOf(tok.$value.color)));
      expect(d[cssName], name).toBe(shadowCss(tok.$value, cssVarOf(tok.$extensions!.dark!.color)));
    }
  });

  it("shadow-pop is one offset whose hue each use picks, coral by default and dark-safe ink", () => {
    const pop = tokens.shadow.pop;
    expect(light()["--shadow-pop"]).toBe(shadowCss(pop.$value, "--shadow-pop-hue"));
    expect(light()["--shadow-pop-hue"]).toBe(`var(${cssVarOf(pop.$value.color)})`);
    expect(decls(utility("shadow-pop"))["box-shadow"]).toBe(`${popOffset()} var(--shadow-pop-color, hsl(var(--shadow-pop-hue)))`);
    expect(light()["--shadow-pop-ink"]).toBe("var(--shadow-ink)");
    expect(dark()["--shadow-pop-ink"]).toBe("var(--border)");
    expect(decls(utility("shadow-pop-current"))).toEqual({ "--shadow-pop-color": "currentColor" });
    for (const hue of POP_HUES.filter((h) => h !== "current")) {
      const want = hue === "ink" ? "var(--shadow-pop-ink)" : `var(--${hue})`;
      const d = decls(utility(`shadow-pop-${hue}`));
      expect(d["--shadow-pop-hue"], hue).toBe(want);
      expect(d["--shadow-pop-color"], hue).toBe("initial");
    }
  });

  it("motion durations and easings match", () => {
    const l = light();
    for (const name of DURATION) expect(l[`--dur-${name}`], name).toBe(tokens.duration[name].$value);
    const t = theme();
    for (const [name, tok] of Object.entries(tokens.easing)) {
      expect(t[`--ease-${name}`], name).toBe(`cubic-bezier(${tok.$value.join(", ")})`);
    }
    for (const name of ["fast", "base", "slow", "exit"] as const) {
      expect(decls(utility(`duration-${name}`)), name).toEqual({
        "--tw-duration": `var(--dur-${name})`,
        "transition-duration": `var(--dur-${name})`,
      });
    }
  });

  it("spacing gutter, z steps and scrim match", () => {
    expect(theme()["--spacing-gutter"]).toBe(tokens.spacing.gutter.$value);
    const l = light();
    for (const name of Z) {
      expect(l[`--z-${name}`], name).toBe(String(tokens.z[name].$value));
      expect(decls(utility(`z-${name}`))["z-index"], name).toBe(`var(--z-${name})`);
    }
    expect(hslToHex(l["--scrim"])).toBe(tokens.scrim.light.$value);
    expect(hslToHex(dark()["--scrim"])).toBe(tokens.scrim.dark.$value);
  });

  it("keeps z steps in today's stacking order: sticky < overlay < progress < map overlay", () => {
    const z = Object.fromEntries(Z.map((n) => [n, tokens.z[n].$value]));
    expect(z.sticky).toBe(1);
    expect(z.overlay).toBe(50);
    expect(z.progress).toBe(60);
    expect(z["map-overlay"]).toBe(500);
  });

  it("the scrim darkens the page in dark mode", () => {
    const lightness = (channels: string) => Number(channels.split(" ")[2].replace("%", ""));
    const d = dark();
    expect(lightness(d["--scrim"])).toBeLessThan(lightness(d["--background"]));
  });

  it("the hue ramp matches, light and dark", () => {
    for (const mode of ["light", "dark"] as const) {
      const css = mode === "light" ? light() : dark();
      const ramp = tokens.hue[mode] as Record<string, { $value: string }>;
      const cssNames = Object.keys(css).filter((k) => k.startsWith("--hue-"));
      expect(Object.keys(ramp).map((k) => `--hue-${k}`).sort(), mode).toEqual(cssNames.sort());
      for (const [name, tok] of Object.entries(ramp)) expect(hslToHex(css[`--hue-${name}`]), `${mode} ${name}`).toBe(tok.$value);
    }
  });
});

describe("compiled with Tailwind", () => {
  const root = process.cwd();
  const twDir = path.dirname(createRequire(import.meta.url).resolve("tailwindcss/package.json"));

  async function build(candidates: string[]) {
    const globals = path.join(root, "app/globals.css");
    const compiler = await compile(readFileSync(globals, "utf8"), {
      base: path.dirname(globals),
      loadStylesheet: async (id, base) => {
        const file = id === "tailwindcss" ? path.join(twDir, "index.css") : path.resolve(base, id);
        return { path: file, base: path.dirname(file), content: readFileSync(file, "utf8") };
      },
    });
    return compiler.build(candidates);
  }

  const block = (css: string, selector: string) => {
    const out: string[] = [];
    for (let at = css.indexOf(`\n${selector} {`); at >= 0; at = css.indexOf(`\n${selector} {`, at + 1)) {
      out.push(css.slice(at, css.indexOf("}", at)));
    }
    if (!out.length) throw new Error(`no ${selector.trim()} in compiled CSS`);
    return out.join("\n");
  };

  it("emits shadow-pop as a plain box-shadow, untouched by Tailwind's shadow colour", async () => {
    const css = await build(["shadow-pop", "shadow-pop-sun"]);
    const pop = block(css, "  .shadow-pop");
    expect(pop).toContain(`box-shadow: ${popOffset()} var(--shadow-pop-color, hsl(var(--shadow-pop-hue)))`);
    expect(pop).not.toContain("--tw-shadow-color");
    expect(block(css, "  .shadow-pop-sun")).toContain("--shadow-pop-hue: var(--sun)");
  });

  it("emits a font-size for every type token, plus bg-scrim and p-gutter", async () => {
    const css = await build([...TYPE.map((n) => `text-${n}`), "bg-scrim", "p-gutter"]);
    for (const name of TYPE) expect(block(css, `  .text-${name}`), name).toContain(`font-size: var(--text-${name})`);
    expect(block(css, "  .text-display")).not.toContain("font-family");
    expect(block(css, "  .bg-scrim")).toContain("background-color: hsl(var(--scrim))");
    expect(block(css, "  .p-gutter")).toContain("padding: 18px");
  });

  it("sets the page body to 15px and .text-label to the caption size", async () => {
    const css = await build(TYPE.map((n) => `text-${n}`));
    for (const name of TYPE) expect(block(css, "  :root, :host"), name).toContain(`--text-${name}: ${tokens.type[name].$value.fontSize}`);
    expect(block(css, "  body")).toContain("font-size: var(--text-body)");
    expect(block(css, "  .text-label")).toContain("font-size: var(--text-caption)");
    expect(block(css, "  .text-label")).toContain("letter-spacing: 0.08em");
  });
});
