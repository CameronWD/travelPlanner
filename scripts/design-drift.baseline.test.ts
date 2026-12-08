import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type DriftKind, scanSource, summarise } from "./design-drift";
import { isDesignExempt } from "./design-exempt";
import baseline from "./design-drift.baseline.json";

function currentCounts(): Record<DriftKind, number> {
  const files = ["app", "components"].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .map((f) => path.join(dir, f).split(path.sep).join("/"))
      .filter((f) => /\.(tsx|ts|css)$/.test(f) && !f.endsWith(".d.ts") && !/\.test\./.test(f) && !isDesignExempt(f)),
  );
  return summarise(files.flatMap((f) => scanSource(f, readFileSync(f, "utf8")))).byKind;
}

describe("design drift baseline (npm run audit:drift, exempt files excluded)", () => {
  const current = currentCounts();

  it("covers every drift kind", () => {
    expect(Object.keys(baseline).sort()).toEqual(Object.keys(current).sort());
  });

  for (const [kind, count] of Object.entries(current)) {
    it(`${kind} equals its baseline`, () => {
      const allowed = (baseline as Record<string, number>)[kind];
      expect(
        count,
        count > allowed
          ? `${kind} is ${count}, baseline ${allowed}. Use the tokens in app/globals.css, or add the file to scripts/design-exempt.json if it is art.`
          : `${kind} fell to ${count} from a baseline of ${allowed}. Lower it to ${count} in scripts/design-drift.baseline.json so the drop cannot grow back.`,
      ).toBe(allowed);
    });
  }
});
