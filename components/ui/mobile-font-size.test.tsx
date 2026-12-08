import { describe, it, expect } from "vitest";
import type { Node } from "postcss";
import { atRules, decls, findRules } from "@/test/helpers/css";

const insideLayer = (node: Node) => {
  for (let p = node.parent; p; p = p.parent) if (p.type === "atrule" && (p as { name?: string }).name === "layer") return true;
  return false;
};

describe("form controls are ≥16px on coarse pointers (iOS zoom guard)", () => {
  it("one unlayered rule lifts input, textarea and select to 16px", () => {
    const coarse = atRules("media", "(pointer: coarse)").filter((m) => !insideLayer(m));
    const fields = findRules("input", coarse).filter((r) => r.selector.replace(/\s+/g, " ") === "input, textarea, select");
    expect(fields).toHaveLength(1);
    expect(decls(fields[0])).toEqual({ "font-size": "max(16px, 1em)" });
  });
});
