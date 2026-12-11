import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const { useMediaQueryMock } = vi.hoisted(() => ({ useMediaQueryMock: vi.fn<(q: string) => boolean | null>() }));
vi.mock("@/components/ui/use-media-query", () => ({ useMediaQuery: useMediaQueryMock }));

import { useNavCounts } from "./use-nav-counts";

const fetchMock = vi.fn();

function respond(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));
}

function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  useMediaQueryMock.mockReturnValue(true);
  fetchMock.mockImplementation(() => respond({ Plan: 3, Wishlist: 7, Money: 6 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("useNavCounts", () => {
  it("asks for the sidebar width", () => {
    renderHook(() => useNavCounts("t1", 1));
    expect(useMediaQueryMock).toHaveBeenCalledWith("(min-width: 1280px)");
  });

  it("fetches nothing below 1280px", async () => {
    useMediaQueryMock.mockReturnValue(false);
    const { result } = renderHook(() => useNavCounts("t1", 1));
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current).toEqual({});
  });

  it("fetches nothing while the width is unknown (server render and hydration)", async () => {
    useMediaQueryMock.mockReturnValue(null);
    renderHook(() => useNavCounts("t1", 1));
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches nothing without a Trip", async () => {
    const { result } = renderHook(() => useNavCounts(null, null));
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current).toEqual({});
  });

  it("fetches the Trip's counts at 1280px and wider", async () => {
    const { result } = renderHook(() => useNavCounts("t1", 1));
    await waitFor(() => expect(result.current).toEqual({ Plan: 3, Wishlist: 7, Money: 6 }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/trips/t1/nav-counts");
  });

  it("fetches once the window grows to 1280px", async () => {
    useMediaQueryMock.mockReturnValue(false);
    const { result, rerender } = renderHook(() => useNavCounts("t1", 1));
    await act(async () => {});
    useMediaQueryMock.mockReturnValue(true);
    rerender();
    await waitFor(() => expect(result.current).toEqual({ Plan: 3, Wishlist: 7, Money: 6 }));
  });

  it("refetches when the stamp changes, keeping the last numbers until the new ones land", async () => {
    const { result, rerender } = renderHook(({ stamp }) => useNavCounts("t1", stamp), { initialProps: { stamp: 1 } });
    await waitFor(() => expect(result.current).toEqual({ Plan: 3, Wishlist: 7, Money: 6 }));

    const next = deferred();
    fetchMock.mockImplementation(() => next.promise);
    rerender({ stamp: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current).toEqual({ Plan: 3, Wishlist: 7, Money: 6 });

    await act(async () => next.resolve(new Response(JSON.stringify({ Plan: 1, Wishlist: 7, Money: 0 }))));
    await waitFor(() => expect(result.current).toEqual({ Plan: 1, Wishlist: 7, Money: 0 }));
  });

  it("does not refetch on a re-render with the same Trip and stamp", async () => {
    const { result, rerender } = renderHook(() => useNavCounts("t1", 1));
    await waitFor(() => expect(result.current.Plan).toBe(3));
    rerender();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("clears the numbers when the Trip changes", async () => {
    const { result, rerender } = renderHook(({ trip }) => useNavCounts(trip, 1), { initialProps: { trip: "t1" as string | null } });
    await waitFor(() => expect(result.current.Plan).toBe(3));

    const next = deferred();
    fetchMock.mockImplementation(() => next.promise);
    rerender({ trip: "t2" });
    expect(result.current).toEqual({});
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/trips/t2/nav-counts");

    rerender({ trip: null });
    expect(result.current).toEqual({});
  });

  it("never shows Trip A's numbers under Trip B when A's response lands after the switch", async () => {
    const a = deferred();
    const b = deferred();
    fetchMock.mockImplementation((url: string) => (url.includes("/tA/") ? a.promise : b.promise));
    const seen: { trip: string; counts: object }[] = [];
    const { result, rerender } = renderHook(
      ({ trip }) => {
        const counts = useNavCounts(trip, 1);
        seen.push({ trip, counts });
        return counts;
      },
      { initialProps: { trip: "tA" } },
    );
    rerender({ trip: "tB" });
    await act(async () => b.resolve(new Response(JSON.stringify({ Plan: 2, Wishlist: 2, Money: 2 }))));
    await waitFor(() => expect(result.current).toEqual({ Plan: 2, Wishlist: 2, Money: 2 }));
    await act(async () => a.resolve(new Response(JSON.stringify({ Plan: 9, Wishlist: 9, Money: 9 }))));
    await act(async () => {});
    expect(seen.filter((r) => r.trip === "tB").some((r) => (r.counts as { Plan?: number }).Plan === 9)).toBe(false);
    expect(result.current).not.toEqual({ Plan: 9, Wishlist: 9, Money: 9 });
  });

  it("keeps the last numbers, quietly, when a refetch fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, rerender } = renderHook(({ stamp }) => useNavCounts("t1", stamp), { initialProps: { stamp: 1 } });
    await waitFor(() => expect(result.current.Plan).toBe(3));

    fetchMock.mockImplementation(() => Promise.reject(new TypeError("Failed to fetch")));
    rerender({ stamp: 2 });
    await act(async () => {});
    fetchMock.mockImplementation(() => Promise.resolve(new Response("<html>offline</html>", { status: 200 })));
    rerender({ stamp: 3 });
    await act(async () => {});
    fetchMock.mockImplementation(() => Promise.resolve(new Response("nope", { status: 404 })));
    rerender({ stamp: 4 });
    await act(async () => {});

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(result.current).toEqual({ Plan: 3, Wishlist: 7, Money: 6 });
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
