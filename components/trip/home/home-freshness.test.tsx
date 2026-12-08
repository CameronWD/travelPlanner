import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";

const requestTripRefresh = vi.fn();
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: () => requestTripRefresh() }));

import { HomeFreshness } from "./home-freshness";

const NOW = 1_800_000_000_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  requestTripRefresh.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("HomeFreshness", () => {
  it("does nothing for a fresh render", () => {
    render(<HomeFreshness renderedAt={NOW - 5_000} />);
    expect(requestTripRefresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("asks once and says Updating… for an old render", () => {
    render(<HomeFreshness renderedAt={NOW - 60_000} />);
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("Updating…");
  });

  it("hides the line and asks no more when a fresh render arrives", () => {
    const { rerender } = render(<HomeFreshness renderedAt={NOW - 60_000} />);
    rerender(<HomeFreshness renderedAt={NOW} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
  });

  it("gives up after 15 s with no fresh render", () => {
    render(<HomeFreshness renderedAt={NOW - 60_000} />);
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.getByRole("status").textContent).toBe("Couldn't update just now. Showing the copy you had.");
  });

  it("does not ask again for the same renderedAt", () => {
    const { rerender } = render(<HomeFreshness renderedAt={NOW - 60_000} />);
    rerender(<HomeFreshness renderedAt={NOW - 60_000} />);
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
  });
});
