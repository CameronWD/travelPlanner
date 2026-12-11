import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const ENTRIES = [
  "app/share/[token]/page.tsx",
  "app/share/[token]/journal-photo/[attachmentId]/route.ts",
  "app/share/[token]/traveller-photo/[userId]/route.ts",
];
const FORBIDDEN = ["lib/auth/auth.ts", "lib/guards.ts"];

const STATEMENT = /(?:^|\n)[ \t]*(import|export)\b([^;'"]*?)(?:\bfrom\s*)?(["'])([^"'\n]+)\3/g;

function resolveSpecifier(from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? path.join(ROOT, spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(from), spec)
      : null;
  if (!base) return null;
  const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")];
  return candidates.find((c) => /\.tsx?$/.test(c) && existsSync(c)) ?? null;
}

function isTypeOnly(clause: string): boolean {
  const c = clause.trim();
  if (/^type\b/.test(c)) return true;
  const named = /^\{([\s\S]*)\}$/.exec(c);
  if (!named) return false;
  const bindings = named[1].split(",").map((b) => b.trim()).filter(Boolean);
  return bindings.length > 0 && bindings.every((b) => /^type\b/.test(b));
}

function staticImports(file: string): string[] {
  const src = readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of src.matchAll(STATEMENT)) {
    const [whole, kind, clause, , spec] = m;
    if (kind === "export" && !/\bfrom\b/.test(whole)) continue;
    if (isTypeOnly(clause)) continue;
    const resolved = resolveSpecifier(file, spec);
    if (resolved) out.push(resolved);
  }
  return out;
}

function isClientFile(file: string): boolean {
  const src = readFileSync(file, "utf8").replace(/^(\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "");
  return /^(["'])use client\1/.test(src);
}

function reach(entry: string): Map<string, string[]> {
  const start = path.join(ROOT, entry);
  const chains = new Map<string, string[]>([[start, [start]]]);
  const queue = [start];
  while (queue.length) {
    const file = queue.shift()!;
    if (file !== start && isClientFile(file)) continue;
    for (const dep of staticImports(file)) {
      if (chains.has(dep)) continue;
      chains.set(dep, [...chains.get(file)!, dep]);
      queue.push(dep);
    }
  }
  return chains;
}

const rel = (f: string) => path.relative(ROOT, f);

describe("the public Share surface imports no auth", () => {
  for (const entry of ENTRIES) {
    it(entry, () => {
      const chains = reach(entry);
      for (const forbidden of FORBIDDEN) {
        const chain = chains.get(path.join(ROOT, forbidden));
        expect(chain && chain.map(rel).join("\n  -> "), `${forbidden} is reachable:`).toBeUndefined();
      }
    });
  }

  it("the walker sees the chain it guards against", () => {
    const chains = reach("lib/plan-reads.ts");
    expect(chains.has(path.join(ROOT, "lib/guards.ts"))).toBe(true);
  });
});
