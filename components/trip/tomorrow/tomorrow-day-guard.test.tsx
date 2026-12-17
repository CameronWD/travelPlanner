import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";

const requestTripRefresh = vi.fn();
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: () => requestTripRefresh() }));

const midnightReads = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/lib/tz", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tz")>();
  return {
    ...actual,
    zonedWallTimeToInstant: (...args: Parameters<typeof actual.zonedWallTimeToInstant>) => {
      midnightReads.count += 1;
      return actual.zonedWallTimeToInstant(...args);
    },
  };
});

vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);

import { TomorrowDayGuard } from "./tomorrow-day-guard";
import { GIVE_UP_AFTER_MS } from "@/components/trip/home/home-freshness";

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
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe">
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
        <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe">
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
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe">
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
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe">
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
        <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe">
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
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe">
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
  it("online but unanswered, gives up on the refresh after the give-up window and points to the real tomorrow", () => {
    vi.setSystemTime(new Date("2026-12-17T23:30:00Z"));
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    act(() => vi.advanceTimersByTime(GIVE_UP_AFTER_MS - 1));
    expect(screen.getByLabelText("Loading Home")).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByLabelText("Loading Home")).toBeNull();
    expect(screen.queryByText("Tomorrow body")).toBeNull();
    expect(screen.getByText("This saved copy is from an earlier day.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the full day" }).getAttribute("href")).toBe("/trips/europe/day/2026-12-19");
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
  });

  it("shows the freshness line only with the held copy, never over a copy it is hiding", () => {
    vi.setSystemTime(new Date("2026-12-17T22:59:50Z"));
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2027-01-10" homeHref="/trips/europe" freshness={<p>Freshness line</p>}>
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    expect(screen.getByText("Freshness line")).toBeTruthy();
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.queryByText("Freshness line")).toBeNull();
    act(() => vi.advanceTimersByTime(GIVE_UP_AFTER_MS));
    expect(screen.getByText("This saved copy is from an earlier day.")).toBeTruthy();
    expect(screen.queryByText("Freshness line")).toBeNull();
  });
  it("past the Trip's last day, sends the note's link to the Trip's Home instead of a day outside the Trip", () => {
    vi.setSystemTime(new Date("2026-12-17T23:30:00Z"));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2026-12-18" homeHref="/trips/europe">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    expect(screen.getByText("This saved copy is from an earlier day.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open the full day" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to the trip" }).getAttribute("href")).toBe("/trips/europe");
  });

  it("on the Trip's last day itself, still opens that day", () => {
    vi.setSystemTime(new Date("2026-12-17T23:30:00Z"));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE} dayHrefBase="/trips/europe/day" endDate="2026-12-19" homeHref="/trips/europe">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    expect(screen.getByRole("link", { name: "Open the full day" }).getAttribute("href")).toBe("/trips/europe/day/2026-12-19");
  });
  it("where the DST gap starts at local midnight, waits for the real day change instead of spinning", () => {
    vi.setSystemTime(new Date("2026-09-06T03:30:00Z"));
    render(
      <TomorrowDayGuard date="2026-09-06" zone="America/Santiago" dayHrefBase="/trips/chile/day" endDate="2026-09-30" homeHref="/trips/chile">
        <p>Tomorrow body</p>
      </TomorrowDayGuard>,
    );
    midnightReads.count = 0;
    act(() => vi.advanceTimersByTime(5_000));
    expect(midnightReads.count).toBeLessThanOrEqual(1);
    expect(screen.getByText("Tomorrow body")).toBeTruthy();
    act(() => vi.advanceTimersByTime(32 * 60_000));
    expect(screen.queryByText("Tomorrow body")).toBeNull();
    expect(screen.getByLabelText("Loading Home")).toBeTruthy();
  });
});
