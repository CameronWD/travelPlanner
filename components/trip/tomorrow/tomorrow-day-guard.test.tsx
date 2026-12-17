import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { render, screen } from "@testing-library/react";

const requestTripRefresh = vi.fn();
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: () => requestTripRefresh() }));

import { TomorrowDayGuard } from "./tomorrow-day-guard";

const ZONE = "Europe/Paris";

beforeEach(() => {
  vi.useFakeTimers();
  requestTripRefresh.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("TomorrowDayGuard", () => {
  it("shows the held copy while its date is still the Trip zone's tomorrow", () => {
    vi.setSystemTime(new Date("2026-12-17T22:30:00Z"));
    render(
      <TomorrowDayGuard date="2026-12-18" zone={ZONE}>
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
        <TomorrowDayGuard date="2026-12-18" zone={ZONE}>
          <p>Tomorrow body</p>
        </TomorrowDayGuard>
      </StrictMode>,
    );
    expect(screen.queryByText("Tomorrow body")).toBeNull();
    expect(screen.getByLabelText("Loading Home")).toBeTruthy();
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
  });
});
