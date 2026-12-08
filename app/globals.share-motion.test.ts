import { describe, it, expect } from "vitest";
import { allSelectors, declValues, decls, findRules, keyframes, mentions, reducedMotion, rule, selectorsOf, utility } from "@/test/helpers/css";

describe("share motion (MOTION.md S1–S5, S7–S10)", () => {
  it.each(["tp-share-hero-in", "tp-reveal", "tp-tag-drop"])(
    "defines %s",
    (name) => {
      expect(mentions(name)).toBe(true);
    },
  );
  it("no share animation loops", () => {
    const infinite = declValues("animation").filter((a) => a.includes("infinite"));
    expect(infinite.filter((a) => /tp-(share|live|progress|reveal|tag)/.test(a))).toEqual([]);
  });
  it("the removed hero motion is gone", () => {
    for (const name of ["tp-share-polaroid-in", "tp-live-ring", "tp-progress-fill", "data-count-pending"]) expect(mentions(name)).toBe(false);
  });
  it("hero drop-in is a slow-step bounce", () => {
    expect(decls(utility("tp-share-hero-in")).animation).toContain("var(--dur-slow) var(--ease-bounce)");
  });
  it("reduced motion shows unrevealed sections", () => {
    expect(decls(rule(".tp-reveal", reducedMotion())).opacity).toBe("1");
  });
  it("reduced motion settles every delayed share entrance at once", () => {
    const settled: string[] = [];
    for (const block of reducedMotion()) {
      block.walkRules((r) => { if (decls(r)["animation-delay"] === "0s !important") settled.push(...selectorsOf(r)); });
    }
    for (const cls of [".tp-reveal[data-revealed]", ".tp-tag-drop"]) {
      expect(settled).toContain(cls);
    }
  });
  it("entrances inside an armed, unrevealed section wait for the reveal", () => {
    const armed = rule(".tp-reveal[data-reveal-armed]:not([data-revealed]) :is(.tp-pin-pop, .tp-tag-drop)");
    expect(decls(armed)).toEqual({ "animation-play-state": "paused" });
    expect(allSelectors().filter((s) => s.startsWith(".tp-reveal:not([data-revealed]) :is("))).toEqual([]);
  });
  it("only a section JS hasn't armed unhides after 3s", () => {
    expect(decls(rule("to", keyframes("tp-unhide")))).toEqual({ opacity: "1" });
    expect(decls(rule(".tp-reveal:not([data-revealed]):not([data-reveal-armed])"))).toEqual({ animation: "tp-unhide 0s 3s forwards" });
    expect(findRules(".tp-reveal:not([data-revealed])").filter((r) => decls(r).animation?.startsWith("tp-unhide"))).toEqual([]);
  });
});
