import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const DIR = join(process.cwd(), "app/share/[token]");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
}

describe("share page style bans (README ground rules)", () => {
  it.each(files(DIR))("%s has no banned classes and no raw hex", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("the trip card's CSS module is scanned (spec 2026-12-02 D10)", () => {
  it("trip-card.module.css is in the scan", () => {
    expect(files(DIR)).toContain(join(DIR, "trip-card.module.css"));
  });

  it.each(["trip-card.tsx", "trip-card.module.css"])("%s never clips text", (name) => {
    const src = readFileSync(join(DIR, name), "utf8");
    expect(src).not.toMatch(/text-overflow|line-clamp/);
    if (name.endsWith(".tsx")) expect(src).not.toMatch(/\btruncate\b/);
  });
});

describe("the trip name wraps at spaces, never mid-word (LA-134)", () => {
  const css = readFileSync(join(DIR, "trip-card.module.css"), "utf8");

  it("balances the title and breaks only a word too long for the line", () => {
    const title = css.match(/\n\.title \{([^}]*)\}/)![1];
    expect(title).toMatch(/text-wrap:\s*balance;/);
    expect(title).toMatch(/overflow-wrap:\s*break-word;/);
  });

  it("never breaks words anywhere on the card", () => {
    expect(css).not.toMatch(/word-break:\s*break-all/);
  });
});

describe("the trip card never hyphenates and shows who is going at every width (P19d, P21, P22)", () => {
  const css = readFileSync(join(DIR, "trip-card.module.css"), "utf8");

  it("has no automatic hyphenation", () => {
    expect(css).not.toMatch(/hyphens:\s*auto/);
    for (const sel of [".side", ".here", ".transitText"]) {
      const body = css.match(new RegExp(`\\n\\${sel} \\{([^}]*)\\}`))![1];
      expect(body).toMatch(/hyphens:\s*manual;/);
      expect(body).toMatch(/overflow-wrap:\s*break-word;/);
    }
  });

  it("sets long slot names in two smaller steps", () => {
    expect(css).toMatch(/\.slotName\[data-long="1"\] \{\s*font-size:\s*clamp\(11px, 3\.5cqi, 15px\);/);
    expect(css).toMatch(/\.slotName\[data-long="2"\] \{\s*font-size:\s*clamp\(10px, 3cqi, 13px\);/);
  });

  it("does not hide the avatars by default", () => {
    const avatars = css.match(/\n\.avatars \{([^}]*)\}/)![1];
    expect(avatars).not.toMatch(/display:\s*none/);
  });

  it("scopes the coral fallback avatar rule to the card's hue", () => {
    expect(css).toMatch(/\.avatars\[data-hue="coral"\][^{]*\{[^}]*var\(--card\)/);
  });
});

describe("share motion client components are covered by the bans (Task 16)", () => {
  it.each(["share-reveal.tsx", "pending-link.tsx"])("%s is scanned and clean", (name) => {
    const file = join(DIR, name);
    expect(files(DIR)).toContain(file);
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/shadow-soft-lg|shadow-soft|border-border\/70|bg-card\/40/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("nothing on the share pages is struck through but a Skipped plan (spec S1, CONTEXT.md Skipped)", () => {
  const SKIPPED_STRIKE = 'row.skipped && "line-through text-muted-foreground"';
  const all = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? all(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
    });
  it.each(all(join(process.cwd(), "app/share")))("%s has no tp-strike and no line-through", (file) => {
    expect(readFileSync(file, "utf8").replace(SKIPPED_STRIKE, "")).not.toMatch(/tp-strike|line-through/);
  });
});
