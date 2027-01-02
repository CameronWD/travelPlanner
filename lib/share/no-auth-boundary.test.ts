import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const ENTRIES = [
  "app/share/[token]/page.tsx",
  "app/share/[token]/wrapped/page.tsx",
  "app/share/[token]/journal-photo/[attachmentId]/route.ts",
  "app/share/[token]/traveller-photo/[userId]/route.ts",
  "lib/wrapped/share-loader.ts",
];
const FORBIDDEN = ["lib/auth/auth.ts", "lib/guards.ts"];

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

function parse(source: string): ts.SourceFile {
  return ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function moduleSpecifiers(source: string): string[] {
  const out: string[] = [];
  for (const node of parse(source).statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      if (clause?.isTypeOnly) continue;
      const bindings = clause?.namedBindings;
      const allNamedTypeOnly =
        !!clause &&
        !clause.name &&
        !!bindings &&
        ts.isNamedImports(bindings) &&
        bindings.elements.length > 0 &&
        bindings.elements.every((e) => e.isTypeOnly);
      if (allNamedTypeOnly) continue;
      out.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      out.push(node.moduleSpecifier.text);
    }
  }
  return out;
}

function staticImports(file: string): string[] {
  const out: string[] = [];
  for (const spec of moduleSpecifiers(readFileSync(file, "utf8"))) {
    const resolved = resolveSpecifier(file, spec);
    if (resolved) out.push(resolved);
  }
  return out;
}

function isClientFile(file: string): boolean {
  const first = parse(readFileSync(file, "utf8")).statements[0];
  return (
    !!first &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use client"
  );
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

describe("moduleSpecifiers", () => {
  it("finds imports a line-based reader misses", () => {
    const src = [
      "import {",
      "  mergePlanItems, // pure; no db",
      "  other,",
      '} from "./commented";',
      '/* note */ import "./after-block-comment";',
      'const x = 1; import { y } from "./after-statement";',
      'export * from "./reexport";',
      'export { z } from "./named-reexport";',
    ].join("\n");
    expect(moduleSpecifiers(src)).toEqual([
      "./commented",
      "./after-block-comment",
      "./after-statement",
      "./reexport",
      "./named-reexport",
    ]);
  });

  it("skips type-only imports and exports, and dynamic import()", () => {
    const src = [
      'import type { A } from "./type-only";',
      'import { type B, type C } from "./all-type";',
      'import D, { type E } from "./default-plus-type";',
      'export type { F } from "./type-export";',
      'const lazy = () => import("./dynamic");',
    ].join("\n");
    expect(moduleSpecifiers(src)).toEqual(["./default-plus-type"]);
  });
});
