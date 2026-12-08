import { describe, it, expect } from "vitest";
import { decls, lightTheme } from "@/test/helpers/css";
import { DURATION, EASE_EMPHASIZED, EASE_OUT, STAGGER_STEP, SPRING_POP } from "./motion";

describe("motion vocabulary", () => {
  it("matches the CSS duration table, in seconds", () => {
    const css = decls(lightTheme());
    for (const name of ["fast", "base", "slow", "exit"] as const) {
      expect(`${Math.round(DURATION[name] * 1000)}ms`, name).toBe(css[`--dur-${name}`]);
    }
    expect(`${Math.round(STAGGER_STEP * 1000)}ms`).toBe(css["--dur-stagger"]);
  });
  it("is fast 0.12, base 0.18, slow 0.32, exit 0.2 and a 0.04 stagger", () => {
    expect(DURATION).toMatchObject({ fast: 0.12, base: 0.18, slow: 0.32, exit: 0.2 });
    expect(STAGGER_STEP).toBe(0.04);
    expect(DURATION.countUp).toBe(0.7);
  });
  it("exposes the easing curves as cubic-bezier tuples", () => {
    expect(EASE_EMPHASIZED).toEqual([0.32, 0.72, 0, 1]);
    expect(EASE_OUT).toEqual([0, 0, 0.2, 1]);
  });
  it("exposes a pop spring", () => {
    expect(SPRING_POP).toMatchObject({
      type: "spring",
      stiffness: 500,
      damping: 28,
      mass: 0.6,
    });
  });
});
