import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCHEMA = readFileSync(join(__dirname, "schema.prisma"), "utf8");
const MIGRATION = join(__dirname, "migrations/20261209120000_verdict_didnt_have_it/migration.sql");

function model(name: string): string {
  const start = SCHEMA.indexOf(`model ${name} {`);
  return SCHEMA.slice(start, SCHEMA.indexOf("\n}", start));
}

describe("Didn't have it migration (CONTEXT.md Verdict)", () => {
  it("only drops NOT NULL on the score, so every existing Verdict keeps its score", () => {
    expect(existsSync(MIGRATION)).toBe(true);
    const sql = readFileSync(MIGRATION, "utf8");
    expect(sql).toMatch(/ALTER TABLE "SnackVerdict" ALTER COLUMN "score" DROP NOT NULL;/);
    expect(sql).not.toMatch(/UPDATE|DELETE|DROP COLUMN/i);
  });
  it("is reflected in schema.prisma as Int?", () => {
    expect(model("SnackVerdict")).toMatch(/score\s+Int\?/);
  });
});
