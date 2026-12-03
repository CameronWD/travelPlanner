import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const shim = resolve(__dirname, "fake-clock.cjs");
const DAY = 86_400_000;

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fake-clock-"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function run(script: string, clockFile: string | null): string {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.SHARE_AUDIT_CLOCK_FILE;
  if (clockFile) env.SHARE_AUDIT_CLOCK_FILE = clockFile;
  return execFileSync("node", ["--require", shim, "-e", script], {
    env,
    encoding: "utf8",
  }).trim();
}

function clockWith(name: string, content: string): string {
  const file = join(dir, name);
  writeFileSync(file, content);
  return file;
}

describe("fake-clock shim", () => {
  it("moves Date.now() and new Date() by the offset", () => {
    const file = clockWith("day", String(DAY));
    const [now, ctor] = run(
      "console.log(Date.now()); console.log(new Date().getTime())",
      file,
    )
      .split("\n")
      .map(Number);
    const expected = Date.now() + DAY;
    expect(Math.abs(now - expected)).toBeLessThan(2000);
    expect(Math.abs(ctor - expected)).toBeLessThan(2000);
  });

  it("leaves explicit dates alone", () => {
    const file = clockWith("explicit", String(DAY));
    expect(
      run('console.log(new Date("2026-12-04T00:00:00Z").toISOString())', file),
    ).toBe("2026-12-04T00:00:00.000Z");
  });

  it("keeps Date identity checks working", () => {
    const file = clockWith("identity", String(DAY));
    const out = run(
      "console.log(new Date() instanceof Date); console.log(Object.prototype.toString.call(new Date()))",
      file,
    );
    expect(out.split("\n")).toEqual(["true", "[object Date]"]);
  });

  it.each([
    ["missing", null],
    ["empty", ""],
    ["banana", "banana"],
    ["huge", "9999999999999999999"],
    ["beyond the Date range", "8000000000000001"],
  ])("treats a %s clock file as offset 0", (name, content) => {
    const file =
      content === null ? join(dir, "does-not-exist") : clockWith(name, content);
    const [now, iso] = run(
      "console.log(Date.now()); console.log(new Date().toISOString())",
      file,
    ).split("\n");
    expect(Math.abs(Number(now) - Date.now())).toBeLessThan(2000);
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("picks up a rewritten clock file while running", () => {
    const file = clockWith("rewrite", "0");
    const script = `
      const fs = require("node:fs");
      const spin = (ms) => {
        const end = process.hrtime.bigint() + BigInt(ms) * 1_000_000n;
        while (process.hrtime.bigint() < end) {}
      };
      Date.now();
      spin(250);
      fs.writeFileSync(${JSON.stringify(file)}, "${DAY}");
      spin(350);
      console.log(Date.now());
    `;
    const later = Number(run(script, file));
    expect(Math.abs(later - (Date.now() + DAY))).toBeLessThan(2000);
  });

  it("does nothing when the env var is unset", () => {
    const out = run(
      "console.log(Date.name); console.log(Date.now()); console.log(performance.timeOrigin + performance.now())",
      null,
    ).split("\n");
    expect(out[0]).toBe("Date");
    expect(Math.abs(Number(out[1]) - Number(out[2]))).toBeLessThan(2000);
  });
});
