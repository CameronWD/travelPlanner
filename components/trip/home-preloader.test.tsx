// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { act } from "react";
import { HomePreloader } from "@/components/trip/home-preloader";

const prefetch = vi.fn();
const router = { prefetch };
let pathname = "/trips/paris";
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => pathname,
}));

const HOME = "/trips/paris";
const TOMORROW = "/trips/paris/tomorrow";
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
    render(<HomePreloader hrefs={[HOME]} />);
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(prefetch).toHaveBeenCalledWith(HOME, { kind: "full" });
  });

  it("does not prefetch while on Home", () => {
    pathname = HOME;
    render(<HomePreloader hrefs={[HOME]} />);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("starts when the pathname moves from Home to another page", () => {
    pathname = HOME;
    const { rerender } = render(<HomePreloader hrefs={[HOME]} />);
    pathname = "/trips/paris/day/2026-05-01";
    rerender(<HomePreloader hrefs={[HOME]} />);
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it("passes no onInvalidate, so an edit does not trigger another preload", () => {
    render(<HomePreloader hrefs={[HOME]} />);
    expect(prefetch.mock.calls[0][1]).not.toHaveProperty("onInvalidate");
  });

  it("does not prefetch when hidden, offline or saving data", () => {
    setVisibility("hidden");
    const hidden = render(<HomePreloader hrefs={[HOME]} />);
    hidden.unmount();
    setVisibility("visible");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const offline = render(<HomePreloader hrefs={[HOME]} />);
    offline.unmount();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    setConnection({ saveData: true });
    render(<HomePreloader hrefs={[HOME]} />);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("prefetches again every five minutes", () => {
    render(<HomePreloader hrefs={[HOME]} />);
    act(() => {
      vi.advanceTimersByTime(FIVE_MIN);
    });
    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it("prefetches on becoming visible after more than five minutes", () => {
    render(<HomePreloader hrefs={[HOME]} />);
    setVisibility("hidden");
    vi.setSystemTime(Date.now() + FIVE_MIN + 1000);
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it("does not prefetch on becoming visible within five minutes", () => {
    render(<HomePreloader hrefs={[HOME]} />);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it("stops after unmount", () => {
    const { unmount } = render(<HomePreloader hrefs={[HOME]} />);
    unmount();
    vi.advanceTimersByTime(FIVE_MIN);
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it("prefetches every href in full", () => {
    render(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    expect(prefetch).toHaveBeenCalledTimes(2);
    expect(prefetch).toHaveBeenCalledWith(HOME, { kind: "full" });
    expect(prefetch).toHaveBeenCalledWith(TOMORROW, { kind: "full" });
  });

  it("skips only the href being shown", () => {
    pathname = TOMORROW;
    render(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(prefetch).toHaveBeenCalledWith(HOME, { kind: "full" });
  });

  it("does not prefetch either href when hidden, offline or saving data", () => {
    setVisibility("hidden");
    render(<HomePreloader hrefs={[HOME, TOMORROW]} />).unmount();
    setVisibility("visible");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<HomePreloader hrefs={[HOME, TOMORROW]} />).unmount();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    setConnection({ saveData: true });
    render(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("re-preloads each href every five minutes", () => {
    render(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    act(() => {
      vi.advanceTimersByTime(FIVE_MIN);
    });
    expect(prefetch.mock.calls.filter(([href]) => href === HOME)).toHaveLength(2);
    expect(prefetch.mock.calls.filter(([href]) => href === TOMORROW)).toHaveLength(2);
  });

  it("does not re-preload Tomorrow when leaving Home, or when the layout re-renders after an edit", () => {
    pathname = HOME;
    const { rerender } = render(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    expect(prefetch).toHaveBeenCalledTimes(1);
    pathname = "/trips/paris/plan";
    rerender(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    rerender(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    expect(prefetch.mock.calls.filter(([href]) => href === TOMORROW)).toHaveLength(1);
    expect(prefetch.mock.calls.filter(([href]) => href === HOME)).toHaveLength(1);
  });

  it("keeps the 30-second floor for each href", () => {
    render(<HomePreloader hrefs={[HOME, TOMORROW]} />);
    setVisibility("hidden");
    act(() => {
      vi.advanceTimersByTime(FIVE_MIN);
    });
    act(() => {
      vi.advanceTimersByTime(FIVE_MIN - 10_000);
    });
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(prefetch.mock.calls.filter(([href]) => href === HOME)).toHaveLength(2);
    expect(prefetch.mock.calls.filter(([href]) => href === TOMORROW)).toHaveLength(2);
  });
});
