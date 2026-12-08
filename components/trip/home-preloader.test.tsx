// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { act } from "react";
import { HomePreloader } from "@/components/trip/home-preloader";

const prefetch = vi.fn();
let pathname = "/trips/paris";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ prefetch }),
  usePathname: () => pathname,
}));

const HOME = "/trips/paris";
const FIVE_MIN = 5 * 60 * 1000;

function setVisibility(value: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(value);
}

function setConnection(value: { saveData: boolean } | undefined) {
  Object.defineProperty(navigator, "connection", { value, configurable: true });
}

beforeEach(() => {
  vi.useFakeTimers();
  pathname = "/trips/paris/day/2026-05-01";
  setVisibility("visible");
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  setConnection(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  prefetch.mockReset();
});

describe("HomePreloader", () => {
  it("prefetches Home in full when mounted off Home", () => {
    render(<HomePreloader homeHref={HOME} />);
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(prefetch).toHaveBeenCalledWith(HOME, { kind: "full", onInvalidate: expect.any(Function) });
  });

  it("does not prefetch while on Home", () => {
    pathname = HOME;
    render(<HomePreloader homeHref={HOME} />);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("starts when the pathname moves from Home to another page", () => {
    pathname = HOME;
    const { rerender } = render(<HomePreloader homeHref={HOME} />);
    pathname = "/trips/paris/day/2026-05-01";
    rerender(<HomePreloader homeHref={HOME} />);
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it("prefetches again when the prefetch is invalidated", () => {
    render(<HomePreloader homeHref={HOME} />);
    vi.setSystemTime(Date.now() + 30_000);
    act(() => prefetch.mock.calls[0][1].onInvalidate());
    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it("skips a preload within 30 s of the last one, however it was asked for", () => {
    render(<HomePreloader homeHref={HOME} />);
    const { onInvalidate } = prefetch.mock.calls[0][1];
    vi.setSystemTime(Date.now() + 29_999);
    act(() => {
      onInvalidate();
      onInvalidate();
    });
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it("does not prefetch when hidden, offline or saving data", () => {
    setVisibility("hidden");
    const hidden = render(<HomePreloader homeHref={HOME} />);
    hidden.unmount();
    setVisibility("visible");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const offline = render(<HomePreloader homeHref={HOME} />);
    offline.unmount();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    setConnection({ saveData: true });
    render(<HomePreloader homeHref={HOME} />);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("prefetches again every five minutes", () => {
    render(<HomePreloader homeHref={HOME} />);
    act(() => {
      vi.advanceTimersByTime(FIVE_MIN);
    });
    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it("prefetches on becoming visible after more than five minutes", () => {
    render(<HomePreloader homeHref={HOME} />);
    setVisibility("hidden");
    vi.setSystemTime(Date.now() + FIVE_MIN + 1000);
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it("does not prefetch on becoming visible within five minutes", () => {
    render(<HomePreloader homeHref={HOME} />);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it("stops after unmount", () => {
    const { unmount } = render(<HomePreloader homeHref={HOME} />);
    const { onInvalidate } = prefetch.mock.calls[0][1];
    unmount();
    onInvalidate();
    vi.advanceTimersByTime(FIVE_MIN);
    expect(prefetch).toHaveBeenCalledTimes(1);
  });
});
