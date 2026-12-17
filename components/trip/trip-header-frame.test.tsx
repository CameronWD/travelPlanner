import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { pathname } = vi.hoisted(() => ({ pathname: { current: "/trips/t1" as string | null } }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));
vi.mock("@/components/shell/app-paths", async (orig) => {
  const actual = await orig<typeof import("@/components/shell/app-paths")>();
  return { ...actual, PAGE_HEADER_ROUTES: ["budget"], isPageHeaderPath: (p: string | null) => actual.isPageHeaderPath(p, ["budget"]) };
});

import { TripHeaderFrame } from "./trip-header-frame";

describe("TripHeaderFrame", () => {
  beforeEach(() => {
    pathname.current = "/trips/t1";
  });
  it.each([
    ["/trips/t1", "lg:hidden"],
    ["/trips/t1/day", "hidden"],
    ["/trips/t1/day/2026-12-12", "hidden"],
    ["/trips/t1/plan", null],
    ["/trips/t1/calendar", null],
    ["/trips/t1/budget", "hidden"],
    ["/trips/t1/budget/", "hidden"],
    ["/trips/t1/tomorrow", null],
  ])("%s → %s", (path, hiddenClass) => {
    pathname.current = path;
    render(<TripHeaderFrame>header</TripHeaderFrame>);
    const classes = screen.getByText("header").className.split(/\s+/);
    expect(classes.filter((c) => c === "hidden" || c === "lg:hidden")).toEqual(hiddenClass ? [hiddenClass] : []);
  });
  it("no top or bottom padding on a phone, sm+ unchanged", () => {
    render(<TripHeaderFrame>header</TripHeaderFrame>);
    const classes = screen.getByText("header").className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["pt-0", "sm:pt-2", "pb-0", "sm:pb-4"]));
    expect(classes).not.toContain("pt-2");
    expect(classes).not.toContain("pb-2");
  });
  it("marks Home and Day routes with their data hooks", () => {
    pathname.current = "/trips/t1/day/2026-12-12";
    const { unmount } = render(<TripHeaderFrame>h</TripHeaderFrame>);
    expect(screen.getByText("h")).toHaveAttribute("data-trip-day");
    expect(screen.getByText("h")).not.toHaveAttribute("data-trip-home");
    expect(screen.getByText("h")).toHaveAttribute("data-trip-header");
    unmount();
    pathname.current = "/trips/t1";
    render(<TripHeaderFrame>h</TripHeaderFrame>);
    expect(screen.getByText("h")).toHaveAttribute("data-trip-home");
  });
  it("gives the Tomorrow view Home's compact phone header", () => {
    pathname.current = "/trips/t1/tomorrow";
    render(<TripHeaderFrame>h</TripHeaderFrame>);
    expect(screen.getByText("h")).toHaveAttribute("data-trip-home");
    expect(screen.getByText("h")).not.toHaveAttribute("data-trip-day");
    expect(screen.getByText("h")).not.toHaveAttribute("data-trip-page-header");
  });
  it("marks a PageHeader route with data-trip-page-header", () => {
    pathname.current = "/trips/t1/budget";
    render(<TripHeaderFrame>h</TripHeaderFrame>);
    expect(screen.getByText("h")).toHaveAttribute("data-trip-page-header");
    expect(screen.getByText("h")).toHaveAttribute("data-trip-header");
  });
});
