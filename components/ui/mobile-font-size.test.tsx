import { describe, it, expect } from "vitest";
import { atRule, atRules, decls, rule } from "@/test/helpers/css";

describe("form controls are ≥16px on coarse pointers (iOS zoom guard)", () => {
  it("lifts the small type tokens to 16px on input, textarea and select, in the base layer", () => {
    const coarse = atRules("media", "(pointer: coarse)", atRule("layer", "base"));
    expect(coarse).toHaveLength(1);
    expect(decls(rule(["input", "textarea", "select"], coarse[0]))).toEqual({
      "--text-caption": "16px",
      "--text-meta": "16px",
      "--text-body": "16px",
      "font-size": "max(16px, 1em)",
    });
  });

  it("leaves text-title and up alone", () => {
    const coarse = atRules("media", "(pointer: coarse)", atRule("layer", "base"))[0];
    const vars = Object.keys(decls(rule(["input", "textarea", "select"], coarse)));
    for (const big of ["title", "section", "page", "display"]) expect(vars).not.toContain(`--text-${big}`);
  });
});
