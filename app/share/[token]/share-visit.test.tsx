import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { NewCount, ShareRefresh, ShareVisitProvider } from "./share-visit";

const KEY = "tp-share-visit:abc";
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  setVisibility("visible");
  refresh.mockClear();
});

describe("NewCount", () => {
  it("render nothing on a first visit", () => {
    render(
      <ShareVisitProvider refKey="abc">
        <NewCount createdAts={["2026-12-05T00:00:00.000Z"]} />
      </ShareVisitProvider>,
    );
    expect(screen.queryByText(/new since/)).toBeNull();
  });

  it("counts only what is newer than a baseline from a visit over 30 minutes ago", () => {
    localStorage.setItem(KEY, JSON.stringify({ baseline: null, seenAt: day(-5) }));
    render(
      <ShareVisitProvider refKey="abc">
        <NewCount createdAts={[day(-3), day(-2), day(-8)]} />
      </ShareVisitProvider>,
    );
    expect(screen.getByText(/^2 new since /)).toBeTruthy();
  });

  it("nothing on the page is tagged New", () => {
    localStorage.setItem(KEY, JSON.stringify({ baseline: null, seenAt: day(-5) }));
    render(
      <ShareVisitProvider refKey="abc">
        <NewCount createdAts={[day(-3), day(-2)]} />
      </ShareVisitProvider>,
    );
    expect(screen.getByText(/^2 new since /)).toBeTruthy();
    expect(document.querySelector("[data-slot='share-new']")).toBeNull();
  });

  it("reads 'since you last looked' when the baseline is today", () => {
    // Midday, so two hours ago is still today whatever the hour the suite runs at.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
    const seen = new Date(Date.now() - 2 * 3_600_000).toISOString();
    localStorage.setItem(KEY, JSON.stringify({ baseline: null, seenAt: seen }));
    const future = new Date(Date.now() + 1000).toISOString();
    render(
      <ShareVisitProvider refKey="abc">
        <NewCount createdAts={[future, future]} />
      </ShareVisitProvider>,
    );
    expect(screen.getByText("2 new since you last looked")).toBeTruthy();
  });

  it("render nothing and do not throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(
      <ShareVisitProvider refKey="abc">
        <NewCount createdAts={["2026-12-05T00:00:00.000Z"]} />
      </ShareVisitProvider>,
    );
    expect(screen.queryByText(/new since/)).toBeNull();
  });
});

describe("ShareVisitProvider keeps the visit alive", () => {
  const T0 = new Date("2026-12-10T12:00:00.000Z");
  const B = "2026-12-08T09:00:00.000Z";
  const between = "2026-12-09T09:00:00.000Z";

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    setVisibility("visible");
    localStorage.setItem(KEY, JSON.stringify({ baseline: B, seenAt: T0.toISOString() }));
  });

  it("after 35 minutes of reading, a second provider (the story page) still has the visit's baseline", () => {
    const main = render(
      <ShareVisitProvider refKey="abc">
        <NewCount createdAts={[between]} />
      </ShareVisitProvider>,
    );
    expect(within(main.container).getByText(/^1 new since /)).toBeTruthy();
    for (let i = 0; i < 35; i++) act(() => void vi.advanceTimersByTime(60_000));
    expect(within(main.container).getByText(/^1 new since /)).toBeTruthy();
    const story = render(
      <ShareVisitProvider refKey="abc">
        <NewCount createdAts={[between]} />
      </ShareVisitProvider>,
    );
    expect(within(story.container).getByText(/^1 new since /)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(KEY)!).baseline).toBe(B);
  });

  it("keeps on pagehide, and not while hidden", () => {
    render(<ShareVisitProvider refKey="abc">{null}</ShareVisitProvider>);
    setVisibility("hidden");
    act(() => void vi.advanceTimersByTime(10 * 60_000));
    expect(JSON.parse(localStorage.getItem(KEY)!).seenAt).toBe(T0.toISOString());
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ baseline: B, seenAt: new Date(T0.getTime() + 10 * 60_000).toISOString() });
  });

  it("a tab hidden past the gap does not revive the visit on pagehide", () => {
    render(<ShareVisitProvider refKey="abc">{null}</ShareVisitProvider>);
    const atMount = localStorage.getItem(KEY);
    setVisibility("hidden");
    act(() => void vi.advanceTimersByTime(40 * 60_000));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(JSON.parse(localStorage.getItem(KEY)!).seenAt).toBe(JSON.parse(atMount!).seenAt);
  });

  it("a minute tick after a long sleep starts a new visit", () => {
    const late = new Date(T0.getTime() + 60 * 60_000).toISOString();
    const view = render(
      <ShareVisitProvider refKey="abc">
        <span data-testid="early"><NewCount createdAts={[between]} /></span>
        <span data-testid="late"><NewCount createdAts={[late]} /></span>
      </ShareVisitProvider>,
    );
    expect(within(view.getByTestId("early")).queryByText(/^1 new since /)).toBeTruthy();
    vi.setSystemTime(new Date(T0.getTime() + 2 * 3_600_000));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(JSON.parse(localStorage.getItem(KEY)!).baseline).toBe(T0.toISOString());
    expect(within(view.getByTestId("early")).queryByText(/new since/)).toBeNull();
    expect(within(view.getByTestId("late")).queryByText(/^1 new since /)).toBeTruthy();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(JSON.parse(localStorage.getItem(KEY)!).baseline).toBe(T0.toISOString());
  });
});

describe("ShareRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setVisibility("visible");
  });

  it("does not refresh on a timer while the tab stays visible", () => {
    render(<ShareRefresh />);
    act(() => void vi.advanceTimersByTime(10 * 60_000));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("never refreshes while hidden", () => {
    render(<ShareRefresh />);
    setVisibility("hidden");
    act(() => void vi.advanceTimersByTime(900_000));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes on return to visible only after 60s", () => {
    render(<ShareRefresh />);
    act(() => void vi.advanceTimersByTime(30_000));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(refresh).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(31_000));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("two returns within 60s refresh once", () => {
    render(<ShareRefresh />);
    act(() => void vi.advanceTimersByTime(61_000));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    act(() => void vi.advanceTimersByTime(20_000));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
