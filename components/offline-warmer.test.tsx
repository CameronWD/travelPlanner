import { it, expect, vi, beforeEach, afterEach, describe } from "vitest";
import { render, act } from "@testing-library/react";
import { OfflineWarmer } from "./offline-warmer";
import { currentBuildId, getStatus, getWarmMarks, requestWarm, resetOfflineStatus, subscribe } from "@/lib/offline-status";
import { WARM_REQUEST_HEADER } from "@/lib/offline";

const dialogs = vi.hoisted(() => ({ loaded: [] as string[], failItem: false }));

function mockDialogs() {
  vi.doMock("@/components/trip/item-form-dialog", () => {
    if (dialogs.failItem) throw new Error("chunk missing");
    dialogs.loaded.push("item-form-dialog");
    return { ItemFormDialog: () => null };
  });
  vi.doMock("@/components/trip/transport-form-dialog", () => { dialogs.loaded.push("transport-form-dialog"); return { TransportFormDialog: () => null }; });
  vi.doMock("@/components/trip/accommodation-form-dialog", () => { dialogs.loaded.push("accommodation-form-dialog"); return { AccommodationFormDialog: () => null }; });
}

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/trip/item-form-dialog", () => ({ ItemFormDialog: () => null }));
vi.mock("@/components/trip/transport-form-dialog", () => ({ TransportFormDialog: () => null }));
vi.mock("@/components/trip/accommodation-form-dialog", () => ({ AccommodationFormDialog: () => null }));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function stubNavigator({
  onLine,
  hasController,
}: {
  onLine: boolean;
  hasController: boolean;
}) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => onLine,
  });

  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      controller: hasController ? { postMessage } : null,
      addEventListener: (type: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (type: string, cb: () => void) => listeners.delete(cb),
    },
  });
}

const listeners = new Set<() => void>();
const postMessage = vi.fn();

function installController() {
  (navigator.serviceWorker as unknown as { controller: unknown }).controller = { postMessage };
  for (const cb of [...listeners]) cb();
}

// Stub requestIdleCallback to invoke the callback synchronously so we don't
// need timers — this makes the deferred-fetch tests deterministic without
// fake timer setup.
function stubIdleCallbackSync() {
  const win = window as unknown as Record<string, unknown>;
  const original = win.requestIdleCallback;
  win.requestIdleCallback = (cb: () => void) => {
    cb();
    return 0;
  };
  return () => {
    if (original === undefined) {
      delete win.requestIdleCallback;
    } else {
      win.requestIdleCallback = original;
    }
  };
}

/** A save recorded under this build (what finishWarm writes). */
function markSaved(tripId: string, at: number, build: string = currentBuildId()) {
  window.localStorage.setItem(`teepee.offline.savedAt.${tripId}`, String(at));
  window.localStorage.setItem(`teepee.offline.savedBuild.${tripId}`, build);
}

function stubConnection(connection: { saveData?: boolean; effectiveType?: string } | undefined) {
  Object.defineProperty(navigator, "connection", { configurable: true, value: connection });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("OfflineWarmer", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let restoreIdleCb: () => void;

  beforeEach(() => {
    fetchMock = vi.fn().mockImplementation(async () => new Response("", { status: 200 }));
    listeners.clear();
    postMessage.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    restoreIdleCb = stubIdleCallbackSync();
    resetOfflineStatus();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    restoreIdleCb();
    stubConnection(undefined);
  });

  it("renders nothing (null)", () => {
    stubNavigator({ onLine: true, hasController: true });
    const { container } = render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("calls fetch once per path when online with an active SW controller", async () => {
    stubNavigator({ onLine: true, hasController: true });
    render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);

    // requestIdleCallback was stubbed synchronous, but the warm() fn is async
    // (it awaits each fetch). Wait for all microtasks to drain.
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(fetchMock).toHaveBeenCalledWith("/a", { cache: "no-store" });
    expect(fetchMock).toHaveBeenCalledWith("/b", { cache: "no-store" });
  });

  it("asks a Day page for its warm copy and every other page as it is", async () => {
    stubNavigator({ onLine: true, hasController: true });
    render(<OfflineWarmer tripId="t1" paths={["/trips/t1/day/2026-12-12", "/trips/t1/plan"]} changeStamp={null} />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenCalledWith("/trips/t1/day/2026-12-12", { cache: "no-store", headers: { [WARM_REQUEST_HEADER]: "1" } });
    expect(fetchMock).toHaveBeenCalledWith("/trips/t1/plan", { cache: "no-store" });
  });

  it("does NOT fetch when navigator.onLine is false", async () => {
    stubNavigator({ onLine: false, hasController: true });
    render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);

    // Allow any pending microtasks to drain, then assert no calls.
    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does NOT fetch when there is no SW controller", async () => {
    stubNavigator({ onLine: true, hasController: false });
    render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);

    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports saving while the fetches run and saved with a timestamp when they finish", async () => {
    stubNavigator({ onLine: true, hasController: true });
    let release!: () => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => { release = () => r(new Response(null, { status: 200 })); }));

    render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);

    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saving"));
    release();
    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
    expect(getStatus("t1").savedAt).toEqual(expect.any(Number));
    expect(window.localStorage.getItem("teepee.offline.savedAt.t1")).not.toBeNull();
  });

  it("leaves the status idle when there is no SW controller (dev): Not saved yet", async () => {
    stubNavigator({ onLine: true, hasController: false });
    render(<OfflineWarmer tripId="t1" paths={["/a"]} changeStamp={null} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(getStatus("t1")).toMatchObject({ state: "idle", savedAt: null });
  });

  it("re-runs every fetch when requestWarm() is called for its trip (Save again)", async () => {
    stubNavigator({ onLine: true, hasController: true });
    render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    act(() => requestWarm("t1"));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
  });

  it("does not restart the warm when re-rendered with a new array of the same paths", async () => {
    stubNavigator({ onLine: true, hasController: true });
    const { rerender } = render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Watch every status change across the re-render: a restarted warm would
    // flip back through "saving" (the begin/cancel-or-finish pair this guards
    // against), even if it settled back on "saved" before we got to assert.
    const observedStates: string[] = [];
    const unsubscribe = subscribe(() => observedStates.push(getStatus("t1").state));

    // A fresh array instance, same contents — e.g. a server layout re-render.
    rerender(<OfflineWarmer tripId="t1" paths={["/a", "/b"].slice()} changeStamp={null} />);
    await new Promise((r) => setTimeout(r, 0));
    unsubscribe();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(observedStates).not.toContain("saving");
  });

  it("a new path list inside the 6 hours fetches only the new file, not the pages", async () => {
    stubNavigator({ onLine: true, hasController: true });
    // The pages are really cached (the fresh save is verified against the cache).
    vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p === "/a" ? new Response("") : undefined)) });
    const { rerender } = render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    rerender(<OfflineWarmer tripId="t1" paths={["/a", "/api/attachments/new"]} changeStamp={null} />);

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/attachments/new?offline=1", { cache: "no-store" });
  });

  it("skips an already-cached Attachment route but still fetches a fresh path", async () => {
    stubNavigator({ onLine: true, hasController: true });
    const matchMock = vi.fn(async (p: string) =>
      p === "/api/attachments/abc" ? new Response("") : undefined,
    );
    vi.stubGlobal("caches", { match: matchMock });

    render(<OfflineWarmer tripId="t1" paths={["/api/attachments/abc", "/fresh"]} changeStamp={null} />);

    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/fresh", { cache: "no-store" });
  });

  it("still re-fetches a cached PAGE path (e.g. Summary) — only attachments/cover skip on cache hit", async () => {
    stubNavigator({ onLine: true, hasController: true });
    // Every path answers as already cached — if the warmer only guarded
    // attachment/cover routes, a page path like /trips/t1/summary must still
    // be fetched so "Save again" actually refreshes it.
    const matchMock = vi.fn(async () => new Response(""));
    vi.stubGlobal("caches", { match: matchMock });

    render(<OfflineWarmer tripId="t1" paths={["/trips/t1/summary", "/api/attachments/abc"]} changeStamp={null} />);

    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/trips/t1/summary", { cache: "no-store" });
  });

  it("fetches Attachments and the cover with the offline=1 flag, and pages without it", async () => {
    stubNavigator({ onLine: true, hasController: true });
    vi.stubGlobal("caches", { match: vi.fn(async () => undefined) });

    render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/api/attachments/a1", "/api/trips/t1/cover?v=k"]} changeStamp={null} />);

    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"), { timeout: 5_000 });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/trips/t1",
      "/api/attachments/a1?offline=1",
      "/api/trips/t1/cover?v=k&offline=1",
    ]);
  });

  it("skips a file the cache already answers under its plain path", async () => {
    stubNavigator({ onLine: true, hasController: true });
    const matchMock = vi.fn(async (p: string) => (p === "/api/trips/t1/cover?v=k" ? new Response("") : undefined));
    vi.stubGlobal("caches", { match: matchMock });

    render(<OfflineWarmer tripId="t1" paths={["/api/trips/t1/cover?v=k", "/api/attachments/a1"]} changeStamp={null} />);

    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"), { timeout: 5_000 });
    expect(matchMock).toHaveBeenCalledWith("/api/trips/t1/cover?v=k");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/attachments/a1?offline=1"]);
  });

  it("a warm cut short by unmount does not leave the status stuck on saving", async () => {
    stubNavigator({ onLine: true, hasController: true });
    fetchMock.mockImplementation(() => new Promise<Response>(() => {})); // never resolves
    const { unmount } = render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
    await vi.waitFor(() => expect(getStatus("t1").state).toBe("saving"));

    unmount();

    expect(getStatus("t1").state).toBe("idle");
  });

  describe("counting what was saved", () => {
    it("a rejected page and a 500 page are two page failures, and no save is stamped", async () => {
      stubNavigator({ onLine: true, hasController: true });
      fetchMock
        .mockImplementationOnce(async () => new Response("", { status: 200 }))
        .mockImplementationOnce(async () => {
          throw new TypeError("offline");
        })
        .mockImplementationOnce(async () => new Response("", { status: 500 }));

      render(<OfflineWarmer tripId="t1" paths={["/a", "/b", "/c"]} changeStamp={null} />);

      await vi.waitFor(() => expect(getStatus("t1").total).toBe(3));
      expect(getStatus("t1")).toMatchObject({ state: "saved", total: 3, saved: 1, savedAt: null });
      expect(window.localStorage.getItem("teepee.offline.savedAt.t1")).toBeNull();
    });

    it("a Trip with no Attachments has a total equal to its page count", async () => {
      stubNavigator({ onLine: true, hasController: true });
      render(<OfflineWarmer tripId="t1" paths={["/a", "/b", "/c"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 3, saved: 3 }));
      expect(getStatus("t1").savedAt).toEqual(expect.any(Number));
    });

    it("an already-cached file counts as saved", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p === "/api/attachments/a1" ? new Response("") : undefined)) });
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/api/attachments/a1"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 2 }));
    });

    it("a file answered with a redirect, or over the serve limit, is not saved", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => undefined) });
      const redirected = new Response("", { status: 200 });
      Object.defineProperty(redirected, "redirected", { value: true });
      fetchMock
        .mockImplementationOnce(async () => redirected)
        .mockImplementationOnce(async () => new Response("", { status: 413 }));
      render(<OfflineWarmer tripId="t1" paths={["/api/attachments/a1", "/api/attachments/a2"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 0 }));
    });

    it("a cached file that is a redirected response counts as missing and is fetched again", async () => {
      stubNavigator({ onLine: true, hasController: true });
      const stale = new Response("");
      Object.defineProperty(stale, "redirected", { value: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => (fetchMock.mock.calls.length ? new Response("") : stale)) });
      render(<OfflineWarmer tripId="t1" paths={["/api/attachments/a1"]} changeStamp={null} />);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/attachments/a1?offline=1", { cache: "no-store" }));
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 1, saved: 1 }));
    });

    it("a save that lost only a file is not warmed again inside the 6 hours", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p.startsWith("/trips/") ? new Response("") : undefined)) });
      fetchMock.mockImplementation(async (url: string) => new Response("", { status: url.includes("/api/attachments/") ? 413 : 200 }));
      markSaved("t1", Date.now() - 60 * 60_000);
      window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: 2, saved: 1, at: Date.now() - 60_000, pagesFailed: false }));
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/api/attachments/big"]} changeStamp={null} />);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/attachments/big?offline=1", { cache: "no-store" }));
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchMock).not.toHaveBeenCalledWith("/trips/t1", expect.anything());
    });

    it("a first run whose only loss is a file is stamped and counted short", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => undefined) });
      fetchMock.mockImplementation(async (url: string) => new Response("", { status: url.includes("/api/attachments/") ? 413 : 200 }));
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/api/attachments/big"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 1, pagesFailed: false }));
      expect(getStatus("t1").savedAt).toEqual(expect.any(Number));
    });

    it("a save that lost a page is warmed again on the next open, even inside the 6 hours", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
      markSaved("t1", Date.now() - 60_000);
      window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: 4, saved: 3, at: Date.now() - 60_000, pagesFailed: true }));
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1"]} changeStamp={null} />);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/trips/t1", { cache: "no-store" }));
    });
  });

  describe("a file counts only once its bytes are in the cache", () => {
    const FILE = "/api/attachments/a1";

    function brokenDownload() {
      let sent = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent) return controller.error(new TypeError("connection lost"));
          sent = true;
          controller.enqueue(new TextEncoder().encode("half"));
        },
      });
      return new Response(body, { status: 200 });
    }

    it("a file whose download drops part way is not saved", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => undefined) });
      fetchMock.mockImplementation(async (url: string) => (url.includes("/api/attachments/") ? brokenDownload() : new Response("")));
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", FILE]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 1, pagesFailed: false }));
    });

    it("a file the cache never receives is not saved, after one more look", async () => {
      stubNavigator({ onLine: true, hasController: true });
      const matchMock = vi.fn(async () => undefined);
      vi.stubGlobal("caches", { match: matchMock });
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", FILE]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 1 }), { timeout: 5_000 });
      expect(matchMock.mock.calls.filter((c) => (c as unknown[])[0] === FILE)).toHaveLength(4);
    }, 10_000);

    it("a file the cache holds only on the third look is saved", async () => {
      stubNavigator({ onLine: true, hasController: true });
      let looks = 0;
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p === FILE && ++looks === 4 ? new Response("") : undefined)) });
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", FILE]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 2 }), { timeout: 5_000 });
    }, 10_000);

    it("a file the cache holds on the second look is saved", async () => {
      stubNavigator({ onLine: true, hasController: true });
      let looks = 0;
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p === FILE && ++looks === 3 ? new Response("") : undefined)) });
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", FILE]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 2 }));
    });

    it("looks under the plain path, with the flag stripped", async () => {
      stubNavigator({ onLine: true, hasController: true });
      const matchMock = vi.fn(async () => (fetchMock.mock.calls.length ? new Response("") : undefined));
      vi.stubGlobal("caches", { match: matchMock });
      render(<OfflineWarmer tripId="t1" paths={["/api/trips/t1/cover?v=k"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 1, saved: 1 }));
      expect(matchMock.mock.calls.map((c) => (c as unknown[])[0])).toEqual(["/api/trips/t1/cover?v=k", "/api/trips/t1/cover?v=k"]);
    });
  });

  describe("an older copy is held, but is not a fresh save", () => {
    const olderCopy = () => new Response("<html>", { status: 200, headers: { "X-Teepee-Saved-Copy": "1" } });

    it("a page the worker answered from the cache counts as held and as a page failure, and no save is stamped", async () => {
      stubNavigator({ onLine: true, hasController: true });
      fetchMock.mockImplementation(async (url: string) => (url === "/b" ? olderCopy() : new Response("")));
      render(<OfflineWarmer tripId="t1" paths={["/a", "/b", "/c"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1").total).toBe(3));
      expect(getStatus("t1")).toMatchObject({ state: "saved", total: 3, saved: 3, pagesFailed: true, savedAt: null, savedBuild: null });
      expect(window.localStorage.getItem("teepee.offline.savedAt.t1")).toBeNull();
    });

    it("Save again on a dead connection keeps the count whole and the earlier save time", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
      const earlier = Date.now() - 60 * 60_000;
      markSaved("t1", earlier);
      fetchMock.mockImplementation(async () => olderCopy());
      render(<OfflineWarmer tripId="t1" paths={["/a", "/b", "/api/attachments/a1"]} changeStamp={null} />);
      act(() => requestWarm("t1"));
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 3, saved: 3, pagesFailed: true }));
      expect(getStatus("t1").savedAt).toBe(earlier);
      expect(JSON.parse(window.localStorage.getItem("teepee.offline.counts.t1")!)).toMatchObject({ total: 3, saved: 3, pagesFailed: true });
    });

    it("a page with no copy at all is still missing beside the held ones", async () => {
      stubNavigator({ onLine: true, hasController: true });
      const earlier = Date.now() - 7 * 60 * 60_000;
      markSaved("t1", earlier);
      fetchMock.mockImplementation(async (url: string) => (url === "/b" ? new Response("Offline", { status: 503 }) : olderCopy()));
      render(<OfflineWarmer tripId="t1" paths={["/a", "/b", "/c"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 3, saved: 2, pagesFailed: true }));
      expect(getStatus("t1").savedAt).toBe(earlier);
    });

    it("the next automatic open inside the 6 hours fetches the pages again", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
      markSaved("t1", Date.now() - 60 * 60_000);
      fetchMock.mockImplementation(async () => olderCopy());
      const first = render(<OfflineWarmer tripId="t1" paths={["/trips/t1"]} changeStamp={null} />);
      requestWarm("t1");
      await vi.waitFor(() => expect(getStatus("t1").pagesFailed).toBe(true));
      first.unmount();
      resetOfflineStatus();
      fetchMock.mockClear();
      fetchMock.mockImplementation(async () => new Response(""));

      render(<OfflineWarmer tripId="t1" paths={["/trips/t1"]} changeStamp={null} />);

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/trips/t1", { cache: "no-store" }));
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 1, saved: 1, pagesFailed: false }));
      expect(getStatus("t1").savedAt).toBeGreaterThan(Date.now() - 5_000);
    });

    it("a first run that fails entirely saves nothing", async () => {
      stubNavigator({ onLine: true, hasController: true });
      fetchMock.mockImplementation(async () => new Response("Offline", { status: 503 }));
      render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 2, saved: 0, pagesFailed: true, savedAt: null }));
    });
  });

  describe("a run inside the 6 hours that fetches only files", () => {
    const pagesCached = () =>
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p.startsWith("/trips/") ? new Response("") : undefined)) });

    it("records a file it lost, without a new save time", async () => {
      stubNavigator({ onLine: true, hasController: true });
      pagesCached();
      const savedAt = Date.now() - 60 * 60_000;
      markSaved("t1", savedAt);
      window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: 12, saved: 12, at: savedAt, pagesFailed: false }));
      fetchMock.mockImplementation(async () => new Response("", { status: 413 }));
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/api/attachments/new"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ state: "saved", total: 12, saved: 11, pagesFailed: false }));
      expect(getStatus("t1").savedAt).toBe(savedAt);
      expect(fetchMock).not.toHaveBeenCalledWith("/trips/t1", expect.anything());
      expect(JSON.parse(window.localStorage.getItem("teepee.offline.counts.t1")!)).toMatchObject({ total: 12, saved: 11, pagesFailed: false });
    });

    it("clears the shortfall once the file is stored", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", {
        match: vi.fn(async (p: string) => (p.startsWith("/trips/") || fetchMock.mock.calls.length ? new Response("") : undefined)),
      });
      const savedAt = Date.now() - 60 * 60_000;
      markSaved("t1", savedAt);
      window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: 12, saved: 11, at: savedAt, pagesFailed: false }));
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/api/attachments/big"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 12, saved: 12 }));
      expect(getStatus("t1").savedAt).toBe(savedAt);
    });

    it("leaves the counts alone when nothing changed", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
      const savedAt = Date.now() - 60 * 60_000;
      markSaved("t1", savedAt);
      window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: 12, saved: 12, at: savedAt, pagesFailed: false }));
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/api/attachments/a1"]} changeStamp={null} />);
      await vi.waitFor(() => expect(postMessage).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(getStatus("t1").ranAt).toBe(savedAt);
    });
  });

  describe("a browser with no service worker support", () => {
    it("mounts, does nothing and throws nothing", async () => {
      stubNavigator({ onLine: true, hasController: false });
      delete (navigator as unknown as Record<string, unknown>).serviceWorker;
      const { container } = render(<OfflineWarmer tripId="t1" paths={["/a"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 0));
      expect(container.firstChild).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(getStatus("t1").state).toBe("idle");
    });
  });

  describe("a freshly installed app", () => {
    it("warms once when the worker takes control after mount", async () => {
      stubNavigator({ onLine: true, hasController: false });
      render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchMock).not.toHaveBeenCalled();

      act(() => installController());

      await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does not warm twice when a controller is already present at mount", async () => {
      stubNavigator({ onLine: true, hasController: true });
      render(<OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
      act(() => installController());
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe("telling the worker which Trip was opened", () => {
    it("posts the Trip's Home path on a run that fetches pages", async () => {
      stubNavigator({ onLine: true, hasController: true });
      render(<OfflineWarmer tripId="t1" paths={["/trips/rome", "/trips/rome/plan", "/api/attachments/a1"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
      expect(postMessage).toHaveBeenCalledWith({ type: "LAST_TRIP", path: "/trips/rome" });
    });

    it("posts it on a run that skips the pages too", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
      markSaved("t1", Date.now() - 60_000);
      render(<OfflineWarmer tripId="t1" paths={["/trips/rome", "/trips/rome/plan"]} changeStamp={null} />);
      await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: "LAST_TRIP", path: "/trips/rome" }));
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("page scripts and styles (spec 2026-11-17 §B2)", () => {
    const page = '<link rel="stylesheet" href="/_next/static/chunks/a.css"/><script src="/_next/static/chunks/one.js" async=""></script><script src="https://cdn.example.com/_next/static/x.js"></script>';
    const serve = (pages: Record<string, string>) =>
      fetchMock.mockImplementation(async (url: string) => new Response(url in pages ? pages[url] : "", { status: 200 }));

    it("fetches the assets of a warmed page once, and counts them", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => undefined) });
      serve({ "/trips/t1": page, "/trips/t1/plan": page });

      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/trips/t1/plan"]} changeStamp={null} />);

      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 4, saved: 4 }));
      expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
        "/trips/t1",
        "/_next/static/chunks/a.css",
        "/_next/static/chunks/one.js",
        "/trips/t1/plan",
      ]);
    });

    it("does not fetch an asset the cache already holds, but counts it", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p.endsWith(".css") ? new Response("") : undefined)) });
      serve({ "/trips/t1": page });

      render(<OfflineWarmer tripId="t1" paths={["/trips/t1"]} changeStamp={null} />);

      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 3, saved: 3 }));
      expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/trips/t1", "/_next/static/chunks/one.js"]);
    });

    it("a failed asset is a page failure: counted, and no save is stamped", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => undefined) });
      fetchMock.mockImplementation(async (url: string) =>
        url === "/_next/static/chunks/one.js" ? new Response("", { status: 404 }) : new Response(url === "/trips/t1" ? page : "", { status: 200 }),
      );

      render(<OfflineWarmer tripId="t1" paths={["/trips/t1"]} changeStamp={null} />);

      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 3, saved: 2, savedAt: null }));
    });

    it("fetches no assets for a file", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => (fetchMock.mock.calls.length ? new Response("") : undefined)) });
      serve({ "/api/attachments/a1?offline=1": page });
      render(<OfflineWarmer tripId="t1" paths={["/api/attachments/a1"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1")).toMatchObject({ total: 1, saved: 1 }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("once per few hours (spec 2026-10-06 §A)", () => {
    const HOUR = 60 * 60 * 1000;

    it("skips the pages when the last full save is under 6 hours old, but still fetches an uncached file", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p === "/trips/t1/plan" ? new Response("") : undefined)) });
      const savedAt = Date.now() - HOUR;
      markSaved("t1", savedAt);

      render(<OfflineWarmer tripId="t1" paths={["/trips/t1/plan", "/api/attachments/new"]} changeStamp={null} />);

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/attachments/new?offline=1", { cache: "no-store" }));
      expect(fetchMock).not.toHaveBeenCalledWith("/trips/t1/plan", expect.anything());
      expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt });
    });

    it("fetches the pages gone from the cache when the save is fresh, without moving the save time (spec 2026-10-06 §T)", async () => {
      // A new worker's activate, sign-out's CLEAR_CACHE or browser eviction
      // can empty the cache while localStorage still says "saved an hour ago".
      stubNavigator({ onLine: true, hasController: true });
      const matchMock = vi.fn(async () => undefined);
      vi.stubGlobal("caches", { match: matchMock });
      const savedAt = Date.now() - HOUR;
      markSaved("t1", savedAt);

      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/trips/t1/plan"]} changeStamp={null} />);

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/trips/t1/plan", { cache: "no-store" }));
      await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
      expect(matchMock).toHaveBeenCalledWith("/trips/t1");
      expect(fetchMock).toHaveBeenCalledWith("/trips/t1", { cache: "no-store" });
      expect(getStatus("t1").savedAt).toBe(savedAt);
    });

    it("fetches only the one page missing from the cache when nothing changed", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p === "/trips/t1/summary" ? undefined : new Response(""))) });
      markSaved("t1", Date.now() - HOUR);
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/trips/t1/plan", "/trips/t1/summary"]} changeStamp={null} />);
      await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
      await vi.waitFor(() => expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/trips/t1/summary"]));
    });

    it("does not fetch the pages when the save is fresh and every page is cached", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async (p: string) => (p.startsWith("/trips/t1") ? new Response("") : undefined)) });
      const savedAt = Date.now() - HOUR;
      markSaved("t1", savedAt);

      render(<OfflineWarmer tripId="t1" paths={["/trips/t1", "/trips/t1/plan"]} changeStamp={null} />);

      await vi.waitFor(() => expect(getStatus("t1").state).toBe("saved"));
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(getStatus("t1").savedAt).toBe(savedAt);
    });

    it("warms the pages anyway when the save is fresh but there is no Cache API to check", async () => {
      stubNavigator({ onLine: true, hasController: true });
      const savedAt = Date.now() - HOUR;
      markSaved("t1", savedAt);
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1/plan"]} changeStamp={null} />);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/trips/t1/plan", { cache: "no-store" }));
    });

    describe("a change to the Trip (spec 2026-12-11 batch 4)", () => {
      const TODAY = "2026-12-12";
      const NOW_SET = ["/trips/t1", "/trips/t1/day/2026-12-12", "/trips/t1/day/2026-12-13", "/trips/t1/plan"];
      const PAGES = [...NOW_SET, "/trips/t1/summary", "/trips/t1/day/2026-12-14"];
      const fetched = () => fetchMock.mock.calls.map((c) => c[0]);
      const fullSave = (ago: number, stamp: string | null) => {
        const at = Date.now() - ago;
        markSaved("t1", at);
        window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: PAGES.length, saved: PAGES.length, at, pagesFailed: false }));
        window.localStorage.setItem("teepee.offline.stamps.t1", JSON.stringify({ savedStamp: stamp, nowStamp: stamp, nowDay: TODAY }));
        return at;
      };
      const freshSave = () => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        return fullSave(HOUR, "a");
      };
      const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

      beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
      afterEach(() => vi.useRealTimers());

      it("re-saves Home, Plan, today and tomorrow 30 seconds after it, not before, and leaves the save time", async () => {
        const savedAt = freshSave();
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(0);
        expect(fetchMock).not.toHaveBeenCalled();

        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(29_999);
        expect(fetchMock).not.toHaveBeenCalled();
        await advance(1);
        expect(fetched()).toEqual(NOW_SET);
        expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt, total: PAGES.length, saved: PAGES.length, pagesFailed: false });
        expect(getWarmMarks("t1")).toEqual({ savedStamp: "a", nowStamp: "b", nowDay: TODAY, nowBuild: currentBuildId() });
      });

      it("a second run with the same change fetches nothing", async () => {
        freshSave();
        const first = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(NOW_SET);
        await advance(60_000);
        first.unmount();
        resetOfflineStatus();
        fetchMock.mockClear();

        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(60_000);
        expect(postMessage).toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("opening the Trip after a change since the last full save fetches the now set at once", async () => {
        const savedAt = freshSave();
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(NOW_SET);
        expect(getStatus("t1").savedAt).toBe(savedAt);
      });

      it("a second change 20 seconds later moves the re-save to 30 seconds after it, once", async () => {
        freshSave();
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(20_000);
        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="c" today={TODAY} />);
        await advance(29_999);
        expect(fetchMock).not.toHaveBeenCalled();
        await advance(1);
        expect(fetched()).toEqual(NOW_SET);
        await advance(60_000);
        expect(fetched()).toEqual(NOW_SET);
      });

      it("a change that also adds a path saves the now set once, not again 30 seconds later", async () => {
        freshSave();
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        rerender(<OfflineWarmer tripId="t1" paths={[...PAGES, "/api/attachments/new"]} changeStamp="b" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(NOW_SET);
        await advance(60_000);
        expect(fetched()).toEqual(NOW_SET);
        expect(postMessage).toHaveBeenCalledTimes(2);
        expect(getWarmMarks("t1").nowStamp).toBe("b");
      });

      it("a change that lands while a run is going is picked up by the next run", async () => {
        freshSave();
        let release!: () => void;
        fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => { release = () => r(new Response("", { status: 200 })); }));
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(0);
        expect(getStatus("t1").state).toBe("saving");
        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="c" today={TODAY} />);
        release();
        await advance(0);
        expect(getStatus("t1").state).toBe("saved");
        expect(getWarmMarks("t1").nowStamp).toBe("b");
        resetOfflineStatus();
        expect(getWarmMarks("t1").nowStamp).toBe("b");
        fetchMock.mockClear();

        await advance(30_000);
        expect(fetched()).toEqual(NOW_SET);
        expect(getWarmMarks("t1").nowStamp).toBe("c");
      });

      it("a Save again restarted by a pending change's timer still saves every page", async () => {
        const savedAt = freshSave();
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(0);
        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(0);
        let release!: () => void;
        fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => { release = () => r(new Response("", { status: 200 })); }));

        act(() => requestWarm("t1"));
        await advance(0);
        expect(getStatus("t1").state).toBe("saving");
        await advance(30_000);
        release();
        await advance(0);

        expect(new Set(fetched())).toEqual(new Set(PAGES));
        expect(getStatus("t1")).toMatchObject({ state: "saved", pagesFailed: false });
        expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt);
        expect(getWarmMarks("t1").savedStamp).toBe("b");
      });

      it("a Save again restarted by the Trip's day rolling over still saves every page", async () => {
        const savedAt = freshSave();
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(0);
        let release!: () => void;
        fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => { release = () => r(new Response("", { status: 200 })); }));

        act(() => requestWarm("t1"));
        await advance(0);
        expect(getStatus("t1").state).toBe("saving");
        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today="2026-12-13" />);
        release();
        await advance(0);

        expect(new Set(fetched())).toEqual(new Set(PAGES));
        expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt);
        expect(getWarmMarks("t1").nowDay).toBe("2026-12-13");
      });

      it("the Trip's day rolling over on an open Trip saves the new today and tomorrow, not the save time", async () => {
        const savedAt = freshSave();
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(0);
        expect(fetchMock).not.toHaveBeenCalled();

        const rolled = ["/trips/t1", "/trips/t1/day/2026-12-13", "/trips/t1/day/2026-12-14", "/trips/t1/plan", "/trips/t1/summary", "/trips/t1/day/2026-12-12"];
        rerender(<OfflineWarmer tripId="t1" paths={rolled} changeStamp="a" today="2026-12-13" />);
        await advance(0);

        expect(fetched()).toEqual(["/trips/t1", "/trips/t1/day/2026-12-13", "/trips/t1/day/2026-12-14", "/trips/t1/plan"]);
        expect(getStatus("t1").savedAt).toBe(savedAt);
        expect(getWarmMarks("t1").nowDay).toBe("2026-12-13");
      });

      it("a page lost by a partial run is retried by the next run, and the save time stays", async () => {
        const savedAt = freshSave();
        fetchMock.mockImplementation(async (url: string) => new Response("", { status: url === "/trips/t1/plan" ? 500 : 200 }));
        const first = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(NOW_SET);
        expect(getStatus("t1")).toMatchObject({ state: "saved", savedAt, pagesFailed: true, total: PAGES.length, saved: PAGES.length - 1 });
        expect(getWarmMarks("t1").nowStamp).toBe("a");
        first.unmount();
        resetOfflineStatus();
        fetchMock.mockClear();
        fetchMock.mockImplementation(async () => new Response(""));

        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(PAGES);
        expect(getStatus("t1")).toMatchObject({ pagesFailed: false, saved: PAGES.length });
        expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt);
      });

      it("the Trip's day rolling over fetches the new today and tomorrow", async () => {
        freshSave();
        const paths = ["/trips/t1", "/trips/t1/day/2026-12-13", "/trips/t1/day/2026-12-14", "/trips/t1/plan", "/trips/t1/summary", "/trips/t1/day/2026-12-12"];
        render(<OfflineWarmer tripId="t1" paths={paths} changeStamp="a" today="2026-12-13" />);
        await advance(0);
        expect(fetched()).toEqual(["/trips/t1", "/trips/t1/day/2026-12-13", "/trips/t1/day/2026-12-14", "/trips/t1/plan"]);
        expect(getWarmMarks("t1").nowDay).toBe("2026-12-13");
      });

      it("a status stored by the previous build reads as a change never picked up", async () => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        const savedAt = Date.now() - HOUR;
        markSaved("t1", savedAt);
        window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: 6, saved: 6, at: savedAt, pagesFailed: false, pagesStale: true }));
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(NOW_SET);
        expect(getStatus("t1").savedAt).toBe(savedAt);
      });

      it("a Trip switch on the same warmer is not a change", async () => {
        freshSave();
        window.localStorage.setItem("teepee.offline.savedAt.t2", String(Date.now() - HOUR));
        window.localStorage.setItem("teepee.offline.savedBuild.t2", currentBuildId());
        window.localStorage.setItem("teepee.offline.stamps.t2", JSON.stringify({ savedStamp: "b", nowStamp: "b", nowDay: null }));
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" />);
        await advance(0);
        rerender(<OfflineWarmer tripId="t2" paths={PAGES} changeStamp="b" />);
        await advance(0);
        expect(postMessage).toHaveBeenCalledTimes(2);
        await advance(60_000);
        expect(postMessage).toHaveBeenCalledTimes(2);
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("is not a Save again: a connection that asks to save data still skips it", async () => {
        freshSave();
        stubConnection({ saveData: true });
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(30_000);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(getWarmMarks("t1").nowStamp).toBe("a");
      });

      it("a re-render with the same stamp changes nothing", async () => {
        freshSave();
        const { rerender } = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        rerender(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(60_000);
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("more than 6 hours after the last full save, a change since it re-saves every page and moves the save time", async () => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        const savedAt = fullSave(7 * HOUR, "a");
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="b" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(PAGES);
        expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt);
        expect(getWarmMarks("t1")).toEqual({ savedStamp: "b", nowStamp: "b", nowDay: TODAY, nowBuild: currentBuildId() });
      });

      it("more than 6 hours after the last full save with nothing changed fetches nothing", async () => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        const savedAt = fullSave(7 * HOUR, "a");
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(0);
        expect(postMessage).toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
        expect(getStatus("t1").savedAt).toBe(savedAt);
      });

      it("more than 24 hours after the last full save re-saves every page, changed or not", async () => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        const savedAt = fullSave(25 * HOUR, "a");
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await advance(0);
        expect(fetched()).toEqual(PAGES);
        expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt);
      });

      it.each([
        ["nothing changed, saved an hour ago", HOUR, "a"],
        ["a change already picked up", HOUR, "b"],
        ["a change not yet picked up", HOUR, "c"],
        ["nothing changed, saved 7 hours ago", 7 * HOUR, "a"],
        ["a change, saved 7 hours ago", 7 * HOUR, "c"],
        ["saved 25 hours ago", 25 * HOUR, "a"],
      ])("Save now re-saves every page: %s", async (_state, ago, changeStamp) => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        const savedAt = fullSave(ago, "a");
        window.localStorage.setItem("teepee.offline.stamps.t1", JSON.stringify({ savedStamp: "a", nowStamp: changeStamp === "b" ? "b" : "a", nowDay: TODAY }));
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp={changeStamp} today={TODAY} />);
        await advance(0);
        fetchMock.mockClear();

        act(() => requestWarm("t1"));
        await advance(0);
        expect(fetched()).toEqual(PAGES);
        expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt);
      });
    });

    it("Save again warms the pages even inside the 6 hours", async () => {
      stubNavigator({ onLine: true, hasController: true });
      vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
      const savedAt = Date.now() - HOUR;
      markSaved("t1", savedAt);
      render(<OfflineWarmer tripId="t1" paths={["/trips/t1/plan"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchMock).not.toHaveBeenCalled();

      act(() => requestWarm("t1"));

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/trips/t1/plan", { cache: "no-store" }));
      await vi.waitFor(() => expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt));
    });

    describe("a new build (spec 2026-12-12 §A)", () => {
      const TODAY = "2026-12-12";
      const NOW_SET = ["/trips/t1", "/trips/t1/day/2026-12-12", "/trips/t1/day/2026-12-13", "/trips/t1/plan"];
      const PAGES = [...NOW_SET, "/trips/t1/summary", "/trips/t1/day/2026-12-14"];
      const fetched = () => fetchMock.mock.calls.map((c) => c[0]);
      const oldBuildSave = (ago: number) => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubEnv("NEXT_PUBLIC_BUILD_ID", "b2");
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        const at = Date.now() - ago;
        markSaved("t1", at, "b1");
        window.localStorage.setItem("teepee.offline.counts.t1", JSON.stringify({ total: PAGES.length, saved: PAGES.length, at, pagesFailed: false }));
        window.localStorage.setItem("teepee.offline.stamps.t1", JSON.stringify({ savedStamp: "a", nowStamp: "a", nowDay: TODAY, nowBuild: "b1" }));
        return at;
      };

      it("a save under another build made 1 hour ago fetches Home, Plan, today and tomorrow, and opening again fetches nothing", async () => {
        const savedAt = oldBuildSave(HOUR);
        const first = render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await vi.waitFor(() => expect(getWarmMarks("t1").nowBuild).toBe("b2"));
        expect(fetched()).toEqual(NOW_SET);
        expect(getStatus("t1")).toMatchObject({ savedAt, savedBuild: "b1" });

        first.unmount();
        resetOfflineStatus();
        fetchMock.mockClear();
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await vi.waitFor(() => expect(postMessage).toHaveBeenCalled());
        await new Promise((r) => setTimeout(r, 0));
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("a save under another build made 7 hours ago fetches every page", async () => {
        const savedAt = oldBuildSave(7 * HOUR);
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await vi.waitFor(() => expect(getStatus("t1").savedAt).toBeGreaterThan(savedAt));
        expect(fetched()).toEqual(PAGES);
        expect(getStatus("t1").savedBuild).toBe("b2");
        expect(window.localStorage.getItem("teepee.offline.savedBuild.t1")).toBe("b2");
      });

      it("an old save with no recorded build, made 1 hour ago, saves the now set only", async () => {
        stubNavigator({ onLine: true, hasController: true });
        vi.stubGlobal("caches", { match: vi.fn(async () => new Response("")) });
        const savedAt = Date.now() - HOUR;
        window.localStorage.setItem("teepee.offline.savedAt.t1", String(savedAt));
        window.localStorage.setItem("teepee.offline.stamps.t1", JSON.stringify({ savedStamp: "a", nowStamp: "a", nowDay: TODAY }));
        render(<OfflineWarmer tripId="t1" paths={PAGES} changeStamp="a" today={TODAY} />);
        await vi.waitFor(() => expect(getWarmMarks("t1").nowBuild).toBe(currentBuildId()));
        expect(fetched()).toEqual(NOW_SET);
        expect(getStatus("t1").savedAt).toBe(savedAt);
      });
    });

    it("skips the automatic warm on a Save-Data connection", async () => {
      stubNavigator({ onLine: true, hasController: true });
      stubConnection({ saveData: true });
      render(<OfflineWarmer tripId="t1" paths={["/a", "/api/attachments/x"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(getStatus("t1").state).toBe("idle");
    });

    it("skips the automatic warm on 2G", async () => {
      stubNavigator({ onLine: true, hasController: true });
      stubConnection({ effectiveType: "2g" });
      render(<OfflineWarmer tripId="t1" paths={["/a"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 0));
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("still runs Save again on a constrained connection (an explicit request)", async () => {
      stubNavigator({ onLine: true, hasController: true });
      stubConnection({ saveData: true });
      render(<OfflineWarmer tripId="t1" paths={["/a"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 0));
      act(() => requestWarm("t1"));
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/a", { cache: "no-store" }));
    });
  });

  describe("the edit dialogs, which no page's HTML lists", () => {
    const ALL = ["accommodation-form-dialog", "item-form-dialog", "transport-form-dialog"];
    let warmer: typeof import("./offline-warmer");
    let status: typeof import("@/lib/offline-status");

    beforeEach(async () => {
      vi.resetModules();
      dialogs.loaded.length = 0;
      dialogs.failItem = false;
      mockDialogs();
      warmer = await import("./offline-warmer");
      status = await import("@/lib/offline-status");
    });

    it("are fetched after a warm that saved the pages", async () => {
      stubNavigator({ onLine: true, hasController: true });
      render(<warmer.OfflineWarmer tripId="t1" paths={["/trips/t1", "/trips/t1/plan"]} changeStamp={null} />);
      await vi.waitFor(() => expect(status.getStatus("t1").savedAt).toEqual(expect.any(Number)));
      await vi.waitFor(() => expect([...dialogs.loaded].sort()).toEqual(ALL));
    });

    it("are not fetched by a warm that lost a page", async () => {
      stubNavigator({ onLine: true, hasController: true });
      fetchMock.mockImplementation(async (url: string) => new Response("", { status: url === "/b" ? 500 : 200 }));
      render(<warmer.OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
      await vi.waitFor(() => expect(status.getStatus("t1")).toMatchObject({ total: 2, pagesFailed: true }));
      await new Promise((r) => setTimeout(r, 20));
      expect(dialogs.loaded).toEqual([]);
    });

    it("are fetched by Save again on a Save-Data connection", async () => {
      stubNavigator({ onLine: true, hasController: true });
      stubConnection({ saveData: true });
      render(<warmer.OfflineWarmer tripId="t1" paths={["/a"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 0));
      act(() => status.requestWarm("t1"));
      await vi.waitFor(() => expect([...dialogs.loaded].sort()).toEqual(ALL));
    });

    it("are not fetched, and nothing else is, by the automatic warm on a Save-Data connection", async () => {
      stubNavigator({ onLine: true, hasController: true });
      stubConnection({ saveData: true });
      render(<warmer.OfflineWarmer tripId="t1" paths={["/a"]} changeStamp={null} />);
      await new Promise((r) => setTimeout(r, 20));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(dialogs.loaded).toEqual([]);
    });

    it("a dialog that fails to load leaves the warm a successful save", async () => {
      stubNavigator({ onLine: true, hasController: true });
      dialogs.failItem = true;
      render(<warmer.OfflineWarmer tripId="t1" paths={["/a", "/b"]} changeStamp={null} />);
      await vi.waitFor(() => expect([...dialogs.loaded].sort()).toEqual(["accommodation-form-dialog", "transport-form-dialog"]));
      await new Promise((r) => setTimeout(r, 20));
      expect(status.getStatus("t1")).toMatchObject({ state: "saved", total: 2, saved: 2, pagesFailed: false, savedAt: expect.any(Number) });
      expect(window.localStorage.getItem("teepee.offline.savedAt.t1")).not.toBeNull();
    });
  });
});
