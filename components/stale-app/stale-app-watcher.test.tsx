import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { markAppStale, readAutoUpdateAt, resetStaleAppForTests } from "@/lib/stale-app";
import { StaleAppWatcher } from "./stale-app-watcher";

const updateApp = vi.fn();
vi.mock("@/lib/stale-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stale-app")>()),
  updateApp: () => updateApp(),
}));

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

function showAgain() {
  setVisibility("visible");
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
  resetStaleAppForTests();
  updateApp.mockReset();
  sessionStorage.clear();
  setVisibility("visible");
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function markAfter(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
    markAppStale();
  });
}

describe("StaleAppWatcher", () => {
  it("updates once when the app goes stale shortly after it was opened", () => {
    render(<StaleAppWatcher />);
    markAfter(3_000);
    expect(updateApp).toHaveBeenCalledTimes(1);
    expect(readAutoUpdateAt()).toBe(Date.now());
  });

  it("waits for the app to come back to the front when it goes stale late", () => {
    render(<StaleAppWatcher />);
    markAfter(11_000);
    expect(updateApp).not.toHaveBeenCalled();
    showAgain();
    expect(updateApp).toHaveBeenCalledTimes(1);
  });

  it("does not update while the page is hidden", () => {
    render(<StaleAppWatcher />);
    setVisibility("hidden");
    markAfter(3_000);
    expect(updateApp).not.toHaveBeenCalled();
  });

  it("does not update again within ten minutes of the last automatic update", () => {
    sessionStorage.setItem("teepee.staleApp.autoUpdateAt", String(Date.now() - 5 * 60_000));
    markAppStale();
    render(<StaleAppWatcher />);
    expect(updateApp).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    showAgain();
    expect(updateApp).not.toHaveBeenCalled();
  });

  it("updates when the last automatic update was ten minutes ago", () => {
    sessionStorage.setItem("teepee.staleApp.autoUpdateAt", String(Date.now() - 10 * 60_000));
    markAppStale();
    render(<StaleAppWatcher />);
    expect(updateApp).toHaveBeenCalledTimes(1);
  });

  it("does not update while offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<StaleAppWatcher />);
    markAfter(3_000);
    expect(updateApp).not.toHaveBeenCalled();
  });

  it("does not update when the stamp cannot be written", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("denied");
      },
    });
    render(<StaleAppWatcher />);
    markAfter(3_000);
    expect(updateApp).not.toHaveBeenCalled();
  });

  it("does not update when session storage cannot be read", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {},
    });
    render(<StaleAppWatcher />);
    markAfter(3_000);
    expect(updateApp).not.toHaveBeenCalled();
  });

  it("does not update, or stamp, while a dialog is open, and updates once it is gone", () => {
    render(<StaleAppWatcher />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    markAfter(3_000);
    expect(updateApp).not.toHaveBeenCalled();
    expect(readAutoUpdateAt()).toBeNull();
    dialog.remove();
    showAgain();
    expect(updateApp).toHaveBeenCalledTimes(1);
  });
});
