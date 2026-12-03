import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

let pathname = "/trips";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { TopBarTripSlot } from "@/components/shell/top-bar-trip-slot";

afterEach(cleanup);

const slot = (container: HTMLElement) => container.querySelector("#top-bar-trip-slot") as HTMLElement;
const hiddenWhenEmpty = (el: HTMLElement) => el.className.split(/\s+/).includes("empty:hidden");

describe("TopBarTripSlot", () => {
  it.each(["/trips/t1/day", "/trips/t1/day/", "/trips/my-trip/day"])("reserves room on %s and does not hide when empty", (p) => {
    pathname = p;
    const el = slot(render(<TopBarTripSlot />).container);
    expect(el.className.split(/\s+/)).toContain("max-md:min-w-20");
    expect(hiddenWhenEmpty(el)).toBe(false);
  });
  it("on a phone Day reserves two 36px circles with an 8px gap, and says so for the wordmark to step aside", () => {
    pathname = "/trips/t1/day/2026-12-01";
    const el = slot(render(<TopBarTripSlot />).container);
    expect(el.className.split(/\s+/)).toEqual(expect.arrayContaining(["max-md:min-w-20", "gap-2"]));
    expect(el).toHaveAttribute("data-top-bar-slot", "day");
  });
  it("is not marked as a Day slot elsewhere", () => {
    pathname = "/trips/t1/plan";
    expect(slot(render(<TopBarTripSlot />).container)).not.toHaveAttribute("data-top-bar-slot");
  });
  it.each(["/trips/t1/plan", "/trips/t1", "/trips/t1/today", "/trips", "/globe"])("takes no space when empty on %s", (p) => {
    pathname = p;
    const el = slot(render(<TopBarTripSlot />).container);
    expect(el.className).not.toContain("min-w-");
    expect(hiddenWhenEmpty(el)).toBe(true);
  });
  it("still shows a child on a non-Day path", () => {
    pathname = "/trips/t1/plan";
    const el = slot(render(<TopBarTripSlot />).container);
    el.appendChild(document.createElement("button"));
    expect(el.children).toHaveLength(1);
    expect(hiddenWhenEmpty(el)).toBe(true);
  });
});
