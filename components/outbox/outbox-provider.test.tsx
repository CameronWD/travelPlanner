import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { createMemoryOutboxStore, type OutboxStore } from "@/lib/outbox/store";
import type { OutboxItem, SendResult } from "@/lib/outbox/types";
import { OutboxProvider, useOutbox } from "./outbox-provider";

const refresh = vi.fn();
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: () => refresh() }));

const send = vi.fn<(item: OutboxItem) => Promise<SendResult>>();
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: (item: OutboxItem) => send(item) }));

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

  it("drops a sent item the server never shows after 2 minutes", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict("a"));
    await mount(store);
    await settle();
    expect(screen.getByText("a:sent")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(119_000);
    });
    expect(screen.getByText("a:sent")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.queryByText(/^a:/)).toBeNull();
    expect(await statusOf(store, "a")).toBeUndefined();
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
    await store.put(verdict("head", { attempts: 6, nextAttemptAt: 1_000_000 + 300_000 }));
    await store.put(verdict("b", { createdAt: 2, status: "failed", error: "m" }));
    await mount(store);
    await settle();
    expect(send).not.toHaveBeenCalled();
    await act(async () => {
      await api.retry("b");
    });
    await settle();
    expect(send.mock.calls.map(([item]) => item.id)).toEqual(["head", "b"]);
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
