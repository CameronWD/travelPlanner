import { describe, it, expect } from "vitest";
import { skeletonFor } from "./skeleton-for";

describe("skeletonFor", () => {
  it("is null when nothing is pending", () => {
    expect(skeletonFor("/trips/a/plan", null)).toBeNull();
  });

  it("gives the list skeleton between two list sections", () => {
    expect(skeletonFor("/trips/a/plan", "/trips/a/budget")).toBe("list");
  });

  it("gives the Home skeleton for Home and for Tomorrow", () => {
    expect(skeletonFor("/trips/a/plan", "/trips/a")).toBe("home");
    expect(skeletonFor("/trips/a/plan", "/trips/a/tomorrow")).toBe("home");
  });

  it("gives the day skeleton for a move into the Day view", () => {
    expect(skeletonFor("/trips/a/plan", "/trips/a/day/2026-12-18")).toBe("day");
  });

  it("is null for a day-to-day move inside the Day view", () => {
    expect(skeletonFor("/trips/a/day/2026-12-17", "/trips/a/day/2026-12-18")).toBeNull();
  });

  it("is null for a move that stays on the same page", () => {
    expect(skeletonFor("/trips/a/plan", "/trips/a/plan")).toBeNull();
  });

  it("is null when either path is outside a Trip, or the Trips differ", () => {
    expect(skeletonFor("/trips", "/trips/a/plan")).toBeNull();
    expect(skeletonFor("/trips/a/plan", "/globe")).toBeNull();
    expect(skeletonFor("/trips/a/plan", "/trips/b/budget")).toBeNull();
  });
});
