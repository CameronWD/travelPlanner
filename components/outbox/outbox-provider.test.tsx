import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { createMemoryOutboxStore, type OutboxStore } from "@/lib/outbox/store";
import type { OutboxItem, SendResult } from "@/lib/outbox/types";
import { markAppStale, resetStaleAppForTests } from "@/lib/stale-app";
import { OutboxProvider, useOutbox } from "./outbox-provider";

const refresh = vi.fn();
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: () => refresh() }));

const send = vi.fn<(item: OutboxItem) => Promise<SendResult>>();
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: (item: OutboxItem) => send(item) }));

const warm = vi.fn();
vi.mock("@/lib/image-compress", () => ({ warmImageCompression: () => warm() }));

function verdict(id: string, overrides: Partial<OutboxItem> = {}): OutboxItem {
  return {
    kind: "verdict",
    id,
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snackId: id,
    score: 7,
    comment: "",
    ...overrides,
  } as OutboxItem;
}

let api: ReturnType<typeof useOutbox>;

function Probe() {
  const outbox = useOutbox();
  useEffect(() => {
    api = outbox;
  });
  return (
    <ul>
      {outbox.items.map((item) => (
        <li key={item.id}>
          {item.id}:{item.status}
        </li>
      ))}
    </ul>
  );
}

async function mount(store: OutboxStore) {
  await act(async () => {
    render(
      <OutboxProvider userId="u1" tripId="t1" store={store}>
        <Probe />
      </OutboxProvider>,
    );
  });
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function statusOf(store: OutboxStore, id: string) {
  return (await store.listFor("u1", "t1")).find((item) => item.id === id);
}

beforeEach(() => {
  resetStaleAppForTests();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(1_000_000);
  refresh.mockReset();
  send.mockReset();
  send.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("OutboxProvider", () => {
  it("shows only this user's items for this trip", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("mine", { status: "failed", error: "m" }));
    await store.put(verdict("theirs", { userId: "u2" }));
    await store.put(verdict("other-trip", { tripId: "t2" }));
    await mount(store);
    await settle();
    expect(screen.getByText("mine:failed")).toBeInTheDocument();
    expect(screen.queryByText(/theirs/)).toBeNull();
    expect(screen.queryByText(/other-trip/)).toBeNull();
    expect(send.mock.calls.map(([item]) => item.id)).not.toContain("theirs");
  });

  it("drains on mount and on online", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    send.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await mount(store);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(await statusOf(store, "a")).toMatchObject({ status: "waiting", attempts: 1 });

    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(2);
    expect(await statusOf(store, "a")).toMatchObject({ status: "sent" });
  });

  it("drains, waking a backing-off item, when the app comes back into view", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    send.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await mount(store);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);

    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(2);
    visibility.mockRestore();
  });

  it("sends a backing-off item straight away when the app opens", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a", { attempts: 3, nextAttemptAt: Date.now() + 300_000 }));
    await mount(store);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].id).toBe("a");
  });

  it("sendNow wakes a backing-off item and sends it", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    send.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await mount(store);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      api.sendNow();
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(2);
    expect(await statusOf(store, "a")).toMatchObject({ status: "sent" });
  });

  it("drains again when the backoff runs out", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    send.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await mount(store);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_999);
    });
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("runs one drain at a time and exactly one more after triggers during it", async () => {
    const store = createMemoryOutboxStore();
    let release!: () => void;
    send.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({ ok: true }))));
    await store.put(verdict("a"));
    await mount(store);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => {
      await api.enqueue(verdict("b", { createdAt: 2 }));
      await api.enqueue(verdict("c", { createdAt: 3 }));
      window.dispatchEvent(new Event("online"));
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => {
      release();
    });
    await settle();
    expect(send.mock.calls.map(([item]) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("refreshes after a send", async () => {
    const store = createMemoryOutboxStore();
    await mount(store);
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => {
      await api.enqueue(verdict("a"));
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps a sent item until pruneSeen sees it", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    await store.put(verdict("b", { createdAt: 2 }));
    await mount(store);
    await settle();
    expect(screen.getByText("a:sent")).toBeInTheDocument();
    expect(screen.getByText("b:sent")).toBeInTheDocument();

    await act(async () => {
      api.pruneSeen(["a", "unrelated"]);
    });
    await settle();
    expect(screen.queryByText(/^a:/)).toBeNull();
    expect(screen.getByText("b:sent")).toBeInTheDocument();
  });

  it("keeps a sent item the server hasn't shown yet, however long it takes", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    await mount(store);
    await settle();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    expect(screen.getByText("a:sent")).toBeInTheDocument();
  });

  it("retry puts a failed item back and sends it", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a", { status: "failed", error: "m", attempts: 3, nextAttemptAt: 2_000_000 }));
    await mount(store);
    await settle();
    expect(send).not.toHaveBeenCalled();
    await act(async () => {
      await api.retry("a");
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ id: "a", attempts: 0, error: null });
    expect(await statusOf(store, "a")).toMatchObject({ status: "sent" });
  });

  it("retry wakes a backing-off item ahead of it", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("head"));
    await store.put(verdict("b", { createdAt: 2, status: "failed", error: "m" }));
    send.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await mount(store);
    await settle();
    expect(send.mock.calls.map(([item]) => item.id)).toEqual(["head"]);
    await act(async () => {
      await api.retry("b");
    });
    await settle();
    expect(send.mock.calls.map(([item]) => item.id)).toEqual(["head", "head", "b"]);
  });

  it("enqueue rejects when the store cannot save", async () => {
    const store = createMemoryOutboxStore();
    await mount(store);
    await settle();
    vi.spyOn(store, "put").mockRejectedValueOnce(new DOMException("full", "QuotaExceededError"));
    await act(async () => {
      await expect(api.enqueue(verdict("a"))).rejects.toThrow("full");
    });
  });

  it("update refuses an item that is sending, and keeps edits to a waiting one", async () => {
    const store = createMemoryOutboxStore();
    let release!: () => void;
    send.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({ ok: true }))));
    await store.put(verdict("a"));
    await store.put(verdict("b", { createdAt: 2, score: 3 }));
    await mount(store);
    await settle();
    expect(screen.getByText("a:sending")).toBeInTheDocument();

    await act(async () => {
      await expect(api.update(verdict("a", { score: 1 }))).rejects.toThrow();
      await api.update(verdict("b", { createdAt: 2, score: 9 }));
    });
    await act(async () => {
      release();
    });
    await settle();
    expect(send.mock.calls[1][0]).toMatchObject({ id: "b", score: 9 });
    expect(await statusOf(store, "a")).toMatchObject({ score: 7, status: "sent" });
  });

  it("discarding an item that is being sent is refused and the item stays", async () => {
    const store = createMemoryOutboxStore();
    let release!: () => void;
    send.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({ ok: true }))));
    await store.put(verdict("a"));
    await mount(store);
    await settle();
    expect(screen.getByText("a:sending")).toBeInTheDocument();

    await act(async () => {
      await expect(api.discard("a")).rejects.toThrow();
    });
    expect(await statusOf(store, "a")).toMatchObject({ status: "sending" });
    await act(async () => {
      release();
    });
    await settle();
    expect(await statusOf(store, "a")).toMatchObject({ status: "sent" });
  });

  it("discard removes the item", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a", { status: "failed", error: "m" }));
    await mount(store);
    await settle();
    await act(async () => {
      await api.discard("a");
    });
    expect(screen.queryByText(/^a:/)).toBeNull();
    expect(await statusOf(store, "a")).toBeUndefined();
  });
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

function heldSend() {
  const held = deferred();
  send.mockImplementationOnce(async () => {
    await held.promise;
    return { ok: true };
  });
  return held;
}

describe("OutboxProvider while a drain is reading", () => {
  it("sends the edit, never the copy the drain read before the edit landed", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    await store.put(verdict("b", { createdAt: 2, score: 3 }));
    const sendA = heldSend();
    await mount(store);
    await settle();

    const editLanding = deferred();
    const put = store.put.bind(store);
    vi.spyOn(store, "put").mockImplementation(async (item) => {
      if (item.id === "b" && item.kind === "verdict" && item.score === 9) await editLanding.promise;
      return put(item);
    });
    let edited!: Promise<void>;
    await act(async () => {
      edited = api.update(verdict("b", { createdAt: 2, score: 9 }));
    });
    sendA.resolve();
    await settle();
    editLanding.resolve();
    await act(async () => {
      await edited;
    });
    await settle();

    const sentB = send.mock.calls.map(([item]) => item).filter((item) => item.id === "b");
    expect(sentB.map((item) => (item.kind === "verdict" ? item.score : null))).toEqual([9]);
    expect(await statusOf(store, "b")).toMatchObject({ score: 9, status: "sent" });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("never brings back an item discarded while the drain was reading it", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    await store.put(verdict("b", { createdAt: 2 }));
    const sendA = heldSend();
    await mount(store);
    await settle();

    const removal = deferred();
    const remove = store.remove.bind(store);
    vi.spyOn(store, "remove").mockImplementation(async (id) => {
      if (id === "b") await removal.promise;
      return remove(id);
    });
    let discarded!: Promise<void>;
    await act(async () => {
      discarded = api.discard("b");
    });
    sendA.resolve();
    await settle();
    removal.resolve();
    await act(async () => {
      await discarded;
    });
    await settle();

    expect(send.mock.calls.map(([item]) => item.id)).toEqual(["a"]);
    expect(await statusOf(store, "b")).toBeUndefined();
  });
});

describe("OutboxProvider on mount", () => {
  afterEach(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
  });

  it("turns an item a closed tab left sending back to waiting", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    const store = createMemoryOutboxStore();
    await store.put(verdict("a", { status: "sending" }));
    await store.put(verdict("theirs", { userId: "u2", status: "sending" }));
    await mount(store);
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText("a:waiting")).toBeInTheDocument();
    expect((await store.listFor("u2", "t1"))[0].status).toBe("sending");
  });

  it("fetches the photo compressor once the page is idle, so it is cached for offline", async () => {
    warm.mockClear();
    await mount(createMemoryOutboxStore());
    await vi.waitFor(() => expect(warm).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });

  it("arms no retry timer once unmounted", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    const failing = deferred();
    send.mockImplementationOnce(async () => {
      await failing.promise;
      throw new TypeError("Failed to fetch");
    });
    let unmount!: () => void;
    await act(async () => {
      ({ unmount } = render(
        <OutboxProvider userId="u1" tripId="t1" store={store}>
          <Probe />
        </OutboxProvider>,
      ));
    });
    await settle();
    unmount();
    failing.resolve();
    await settle();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("OutboxProvider with a stale app", () => {
  function sendStale() {
    send.mockImplementation(async () => {
      markAppStale();
      return { ok: false, stale: true };
    });
  }

  it("leaves the item waiting and sends nothing more, whatever wakes it", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    sendStale();
    await mount(store);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(screen.getByText("a:waiting")).toBeInTheDocument();
    expect(await statusOf(store, "a")).toMatchObject({ status: "waiting", attempts: 0 });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("online"));
    });
    await settle();
    await act(async () => {
      await api.enqueue(verdict("b", { createdAt: 2 }));
    });
    await settle();
    visibility.mockRestore();
    expect(send).toHaveBeenCalledTimes(1);
    expect(await statusOf(store, "b")).toMatchObject({ status: "waiting" });
  });

  it("still lets the waiting item be edited and discarded", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    sendStale();
    await mount(store);
    await settle();

    await act(async () => {
      await api.update({ ...verdict("a"), score: 3 } as OutboxItem);
    });
    expect(await statusOf(store, "a")).toMatchObject({ status: "waiting", score: 3 });
    await act(async () => {
      await api.discard("a");
    });
    expect(await statusOf(store, "a")).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("OutboxProvider once unmounted", () => {
  it("sends nothing more after the send in flight", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    await store.put(verdict("b", { createdAt: 2 }));
    const first = deferred();
    send.mockImplementationOnce(async () => {
      await first.promise;
      return { ok: true };
    });
    let unmount!: () => void;
    await act(async () => {
      ({ unmount } = render(
        <OutboxProvider userId="u1" tripId="t1" store={store}>
          <Probe />
        </OutboxProvider>,
      ));
    });
    await settle();
    unmount();
    first.resolve();
    await settle();
    expect(send.mock.calls.map(([item]) => item.id)).toEqual(["a"]);
    expect(await statusOf(store, "b")).toMatchObject({ status: "waiting" });
  });
});

describe("OutboxProvider sent items across a reload", () => {
  it("keeps a recently sent item through a remount, until pruneSeen sees it", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a", { status: "sent", sentAt: 1_000_000 - 60_000 }));
    await mount(store);
    await settle();
    expect(screen.getByText("a:sent")).toBeInTheDocument();
    await act(async () => {
      api.pruneSeen(["a"]);
    });
    await settle();
    expect(await statusOf(store, "a")).toBeUndefined();
  });

  it("drops, at mount, a sent item the server data never showed within a day", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("old", { status: "sent", sentAt: 1_000_000 - 86_400_000 }));
    await store.put(verdict("b", { createdAt: 2, status: "failed", error: "m" }));
    await store.put(verdict("theirs", { userId: "u2", status: "sent", sentAt: 0 }));
    await mount(store);
    await settle();
    expect(await statusOf(store, "old")).toBeUndefined();
    expect(screen.getByText("b:failed")).toBeInTheDocument();
    expect(await store.listFor("u2", "t1")).toHaveLength(1);
  });
});
