import { describe, it, expect } from "vitest";
import { decls, findRules, mentions, reducedMotion, rule, utility } from "@/test/helpers/css";

describe("globals.css view-transition rules (ADR 0063)", () => {
  it.each(["::view-transition-old(.day-fade)", "::view-transition-new(.day-fade)", "::view-transition-old(.day-text)", "::view-transition-new(.day-text)"])("defines %s", (selector) => {
    expect(findRules(selector)).not.toHaveLength(0);
  });
  it("switches off the browser's default root crossfade, so only the named boundaries animate", () => {
    expect(decls(rule(["::view-transition-old(root)", "::view-transition-new(root)"]))).toEqual({ animation: "none" });
  });
  it("lets clicks through while a transition runs", () => {
    expect(decls(rule("::view-transition"))).toEqual({ "pointer-events": "none" });
  });
  it("collapses every view transition to a cut under prefers-reduced-motion", () => {
    const groups = findRules("::view-transition-group(*)", reducedMotion());
    expect(groups).toHaveLength(1);
    expect(decls(groups[0])["animation-duration"]).toBe("0s !important");
  });
  it("has no section crossfade: a section switch is a cut (ADR 0065)", () => {
    expect(mentions("tp-crossfade")).toBe(false);
  });
  it("layers the phone bars' transition groups above every section group", () => {
    expect(decls(rule(["::view-transition-group(tp-tab-bar)", "::view-transition-group(tp-top-bar)"]))["z-index"]).toMatch(/^\d+$/);
  });
  it("defines the navigation progress utility", () => {
    expect(utility("tp-nav-progress").nodes?.length).toBeGreaterThan(0);
  });
  it("day heading text crossfades on the base step, in step with the body (spec 2026-09-29 D4)", () => {
    expect(decls(rule("::view-transition-old(.day-text)")).animation).toMatch(/^var\(--dur-base\)/);
    expect(decls(rule("::view-transition-new(.day-text)")).animation).toMatch(/^var\(--dur-base\)/);
  });
  it("no day page-turn: below lg the carousel scrolls the body itself (ADR 0065, amended 2026-11-19)", () => {
    expect(mentions("tp-vt-page")).toBe(false);
    expect(mentions("tp-vt-slide")).toBe(false);
  });
  it("wide-screen day change: the body crossfades in place in 150ms, no slide (spec 2026-11-18 D2)", () => {
    for (const side of ["old", "new"]) {
      const animation = decls(rule(`::view-transition-${side}(.day-fade)`)).animation;
      expect(animation).toMatch(/^var\(--dur-base\)/);
      expect(animation).toContain("tp-vt-fade");
      expect(animation).not.toContain("tp-vt-page");
    }
    expect(decls(rule("::view-transition-old(.day-fade)")).animation).toContain("reverse");
  });
});
