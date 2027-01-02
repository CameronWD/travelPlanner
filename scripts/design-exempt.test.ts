import path from "node:path";
import { describe, expect, it } from "vitest";
import { DESIGN_EXEMPT, isDesignExempt } from "./design-exempt";

describe("design exemption list", () => {
  it("lists the illustration files and the weather art", () => {
    expect(DESIGN_EXEMPT).toEqual([
      "app/landing/sample-cards.tsx",
      "components/trips/polaroid.tsx",
      "components/trips/cover-stamp.tsx",
      "components/weather/**",
      "components/wrapped/wrapped.css",
    ]);
  });

  it("matches repo-relative, ./-prefixed and absolute paths", () => {
    expect(isDesignExempt("components/trips/polaroid.tsx")).toBe(true);
    expect(isDesignExempt("./app/landing/sample-cards.tsx")).toBe(true);
    expect(isDesignExempt(path.join(process.cwd(), "components/weather/scenes.tsx"))).toBe(true);
    expect(isDesignExempt("components/weather/deep/nested/sun.tsx")).toBe(true);
  });

  it("does not match neighbours", () => {
    expect(isDesignExempt("components/trips/polaroid.test.tsx")).toBe(false);
    expect(isDesignExempt("components/trips/trip-card.tsx")).toBe(false);
    expect(isDesignExempt("components/weatherish/x.tsx")).toBe(false);
    expect(isDesignExempt("app/landing/landing.tsx")).toBe(false);
  });
});
