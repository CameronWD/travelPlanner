import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StrictMode } from "react";
import { render, screen, act } from "@testing-library/react";

const requestTripRefresh = vi.fn();
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: () => requestTripRefresh() }));

import { HomeFreshness } from "./home-freshness";

const NOW = 1_800_000_000_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  requestTripRefresh.mockClear();
  sessionStorage.clear();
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

  it("gives up after 15 s under Strict Mode, still asking once", () => {
    render(
      <StrictMode>
        <HomeFreshness renderedAt={NOW - 60_000} />
      </StrictMode>,
    );
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("Couldn't update just now. Showing the copy you had.");
  });

  it("a reload into the copy it already asked to refresh says so instead of asking again", async () => {
    const first = render(<HomeFreshness renderedAt={NOW - 60_000} />);
    first.unmount();

    vi.resetModules();
    const { HomeFreshness: Reloaded } = await import("./home-freshness");
    render(<Reloaded renderedAt={NOW - 60_000} />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(requestTripRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("Couldn't update just now. Showing the copy you had.");
  });

  it("returning to Home in the same page still asks again", () => {
    render(<HomeFreshness renderedAt={NOW - 60_000} />).unmount();
    render(<HomeFreshness renderedAt={NOW - 60_000} />);
    expect(requestTripRefresh).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toBe("Updating…");
  });

  it("a different old copy still asks", () => {
    render(<HomeFreshness renderedAt={NOW - 60_000} />).unmount();
    render(<HomeFreshness renderedAt={NOW - 90_000} />);
    expect(requestTripRefresh).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toBe("Updating…");
  });

  it("keeps Home's ask under its own key and another screen's under the key it is given", () => {
    render(<HomeFreshness renderedAt={NOW - 60_000} />).unmount();
    render(<HomeFreshness renderedAt={NOW - 90_000} storageKey="teepee:tomorrow-refresh-asked" />);
    expect(sessionStorage.getItem("teepee:home-refresh-asked")).toBe(String(NOW - 60_000));
    expect(sessionStorage.getItem("teepee:tomorrow-refresh-asked")).toBe(String(NOW - 90_000));
  });
});
