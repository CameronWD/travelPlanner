import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

const mockUsePathname = vi.fn(() => "/trips/a/plan");
vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => new URLSearchParams(),
}));

import { PendingSkeleton } from "./pending-skeleton";
import { NavigationPendingProvider, useBeginNavigation, useSettleNavigation } from "./navigation-pending";

function Go({ href }: { href: string }) {
  const begin = useBeginNavigation();
  return <button onClick={() => begin(href)}>{`go ${href}`}</button>;
}

function Settle({ href }: { href: string }) {
  const settle = useSettleNavigation();
  return <button onClick={() => settle(href)}>{`settle ${href}`}</button>;
}

const DAY = "/trips/a/day/2026-12-18";

function ui() {
  return (
    <NavigationPendingProvider>
      <Go href={DAY} />
      <Go href="/trips/a/budget" />
      <Go href="/trips/a" />
      <Settle href={DAY} />
      <PendingSkeleton>
        <p>Plan page</p>
      </PendingSkeleton>
    </NavigationPendingProvider>
  );
}

const page = () => screen.getByText("Plan page");
const daySkeleton = () => document.querySelector("[data-day-slot-skeleton]");

afterEach(() => {
  vi.useRealTimers();
  mockUsePathname.mockReturnValue("/trips/a/plan");
});

describe("PendingSkeleton", () => {
  it("keeps the page on screen for a navigation pending under the delay", () => {
    vi.useFakeTimers();
    render(ui());
    fireEvent.click(screen.getByText(`go ${DAY}`));
    act(() => { vi.advanceTimersByTime(250); });
    expect(daySkeleton()).toBeNull();
    expect(page().closest("[hidden]")).toBeNull();
  });

  it("past the delay shows the day skeleton and hides the page without unmounting it", () => {
    vi.useFakeTimers();
    render(ui());
    fireEvent.click(screen.getByText(`go ${DAY}`));
    act(() => { vi.advanceTimersByTime(350); });
    expect(daySkeleton()).not.toBeNull();
    expect(page().closest("[hidden]")).not.toBeNull();
  });

  it("shows the Home skeleton for Home", () => {
    vi.useFakeTimers();
    render(ui());
    fireEvent.click(screen.getByText("go /trips/a"));
    act(() => { vi.advanceTimersByTime(350); });
    expect(screen.getByLabelText("Loading Home")).toBeInTheDocument();
  });

  it("shows the busy list skeleton for any other section", () => {
    vi.useFakeTimers();
    render(ui());
    fireEvent.click(screen.getByText("go /trips/a/budget"));
    act(() => { vi.advanceTimersByTime(350); });
    expect(document.querySelector("[data-list-skeleton]")).toHaveAttribute("aria-busy", "true");
    expect(page().closest("[hidden]")).not.toBeNull();
  });

  it("swaps one skeleton for another without the page flashing back when the target changes", () => {
    vi.useFakeTimers();
    render(ui());
    fireEvent.click(screen.getByText(`go ${DAY}`));
    act(() => { vi.advanceTimersByTime(350); });
    expect(daySkeleton()).not.toBeNull();
    fireEvent.click(screen.getByText("go /trips/a/budget"));
    expect(daySkeleton()).toBeNull();
    expect(document.querySelector("[data-list-skeleton]")).not.toBeNull();
    expect(page().closest("[hidden]")).not.toBeNull();
  });

  it("shows the page again when the navigation settles without a URL change", () => {
    vi.useFakeTimers();
    render(ui());
    fireEvent.click(screen.getByText(`go ${DAY}`));
    act(() => { vi.advanceTimersByTime(350); });
    expect(daySkeleton()).not.toBeNull();
    fireEvent.click(screen.getByText(`settle ${DAY}`));
    expect(daySkeleton()).toBeNull();
    expect(page().closest("[hidden]")).toBeNull();
  });
});
