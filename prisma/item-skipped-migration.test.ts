import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCHEMA = readFileSync(join(__dirname, "schema.prisma"), "utf8");
const SQL = readFileSync(join(__dirname, "migrations/20261209130000_item_skipped/migration.sql"), "utf8");

function model(name: string): string {
  const start = SCHEMA.indexOf(`model ${name} {`);
  return SCHEMA.slice(start, SCHEMA.indexOf("\n}", start));
}

describe("Item.skipped migration (CONTEXT.md Skipped)", () => {
  it("adds the column NOT NULL DEFAULT false, so nothing already planned reads as Skipped", () => {
    expect(SQL).toMatch(/ALTER TABLE "Item" ADD COLUMN "skipped" BOOLEAN NOT NULL DEFAULT false/);
    expect(SQL).not.toMatch(/UPDATE\s+"Item"/i);
  });
  it("is reflected in schema.prisma with @default(false)", () => {
    expect(model("Item")).toMatch(/skipped\s+Boolean\s+@default\(false\)/);
  });
});
