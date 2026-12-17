import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";

const requestTripRefresh = vi.fn();
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: () => requestTripRefresh() }));

vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);

import { TomorrowDayGuard } from "./tomorrow-day-guard";

const ZONE = "Europe/Paris";

beforeEach(() => {
  vi.useFakeTimers();
  requestTripRefresh.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("TomorrowDayGuard", () => {
  it("shows the held copy while its date is still the Trip zone's tomorrow", () => {
    vi.setSystemTime(new Date("2026-12-17T22:30:00Z"));
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    expect(screen.getByText("Tomorrow body")).toBeTruthy();
    expect(screen.queryByLabelText("Loading Home")).toBeNull();
    expect(requestTripRefresh).not.toHaveBeenCalled();
  });

  it("drops a held copy once the Trip's day has rolled over, shows the skeleton and asks once for a refresh", () => {
    vi.setSystemTime(new Date("2026-12-17T23:30:00Z"));
    render(
      <StrictMode>
        <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day">
          <p>Tomorrow body</p>
        </TomorrowDayGuard>
      </StrictMode>,
    );
    expect(screen.queryByText("Tomorrow body")).toBeNull();
    expect(screen.getByLabelText("Loading Home")).toBeTruthy();
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
  });

  it("offline after the day has rolled over, points to the real tomorrow instead of waiting on a refresh that cannot come", () => {
    vi.setSystemTime(new Date("2026-12-17T23:30:00Z"));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    expect(screen.queryByText("Tomorrow body")).toBeNull();
    expect(screen.queryByLabelText("Loading Home")).toBeNull();
    expect(screen.getByText("This saved copy is from an earlier day.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the full day" }).getAttribute("href")).toBe("/trips/europe/day/2026-12-19");
    expect(requestTripRefresh).not.toHaveBeenCalled();
  });

  it("offline while still tomorrow, shows the held copy", () => {
    vi.setSystemTime(new Date("2026-12-17T22:30:00Z"));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    expect(screen.getByText("Tomorrow body")).toBeTruthy();
    expect(screen.queryByText("This saved copy is from an earlier day.")).toBeNull();
  });
  it("on screen across the Trip zone's midnight, drops the copy without waiting to be remounted", () => {
    vi.setSystemTime(new Date("2026-12-17T22:59:50Z"));
    render(
      <StrictMode>
        <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day">
          <p>Tomorrow body</p>
        </TomorrowDayGuard>
      </StrictMode>,
    );
    expect(screen.getByText("Tomorrow body")).toBeTruthy();
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.queryByText("Tomorrow body")).toBeNull();
    expect(screen.getByLabelText("Loading Home")).toBeTruthy();
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
  });

  it("re-reads the network state when the phone goes offline", () => {
    vi.setSystemTime(new Date("2026-12-17T23:30:00Z"));
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    expect(screen.getByLabelText("Loading Home")).toBeTruthy();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.queryByLabelText("Loading Home")).toBeNull();
    expect(screen.getByText("This saved copy is from an earlier day.")).toBeTruthy();
  });
});
