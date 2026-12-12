import { describe, expect, it, vi } from "vitest";
import { backoffMs, drainOutbox } from "@/lib/outbox/drain";
import { createMemoryOutboxStore } from "@/lib/outbox/store";
import type { OutboxItem, SendResult } from "@/lib/outbox/types";

type Send = (item: OutboxItem) => Promise<SendResult>;

const NOW = 1_000_000;

function verdict(id: string, createdAt: number, overrides: Partial<OutboxItem> = {}): OutboxItem {
  return {
    kind: "verdict",
    id,
    userId: "u1",
    tripId: "t1",
    createdAt,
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

async function setup(items: OutboxItem[]) {
  const store = createMemoryOutboxStore();
  for (const item of items) await store.put(item);
  return store;
}

async function byId(store: ReturnType<typeof createMemoryOutboxStore>) {
  return new Map((await store.listFor("u1", "t1")).map((i) => [i.id, i]));
}

describe("drainOutbox", () => {
  it("sends waiting items in order and marks them sent", async () => {
    const store = await setup([verdict("b", 2), verdict("a", 1), verdict("c", 3)]);
    const send = vi.fn<Send>(async () => ({ ok: true }));
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(send.mock.calls.map(([i]) => i.id)).toEqual(["a", "b", "c"]);
    expect(result).toEqual({ sent: ["a", "b", "c"], failed: [], blocked: false, stale: false });
    const items = await byId(store);
    for (const id of ["a", "b", "c"]) expect(items.get(id)).toMatchObject({ status: "sent", sentAt: NOW });
  });

  it("marks an item sending while its send is in flight", async () => {
    const store = await setup([verdict("a", 1)]);
    let seen: string | undefined;
    const send = vi.fn<Send>(async () => {
      seen = (await byId(store)).get("a")?.status;
      return { ok: true };
    });
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(seen).toBe("sending");
  });

  it("skips items whose nextAttemptAt is in the future", async () => {
    const store = await setup([verdict("a", 1, { attempts: 1, nextAttemptAt: NOW + 1 }), verdict("b", 2)]);
    const send = vi.fn<Send>(async () => ({ ok: true }));
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(send).not.toHaveBeenCalled();
    expect(result).toEqual({ sent: [], failed: [], blocked: true, stale: false });
    expect((await byId(store)).get("a")).toMatchObject({ status: "waiting", attempts: 1 });
  });

  it("sends an item once its nextAttemptAt has come", async () => {
    const store = await setup([verdict("a", 1, { attempts: 2, nextAttemptAt: NOW })]);
    const send = vi.fn<Send>(async () => ({ ok: true }));
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(result.sent).toEqual(["a"]);
  });

  it("stops at the first retryable failure", async () => {
    const store = await setup([verdict("a", 1), verdict("b", 2)]);
    const send = vi.fn<Send>(async () => {
      throw new TypeError("Failed to fetch");
    });
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: [], failed: [], blocked: true, stale: false });
    const items = await byId(store);
    expect(items.get("a")).toMatchObject({ status: "waiting", attempts: 1, nextAttemptAt: NOW + 5000 });
    expect(items.get("b")).toMatchObject({ status: "waiting", attempts: 0 });
  });

  it("backs off further on each retryable failure", async () => {
    const store = await setup([verdict("a", 1, { attempts: 1, nextAttemptAt: NOW })]);
    const send = vi.fn<Send>(async () => {
      throw new Error("offline");
    });
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect((await byId(store)).get("a")).toMatchObject({ attempts: 2, nextAttemptAt: NOW + 10_000 });
  });

  it("refusal marks failed and continues", async () => {
    const store = await setup([verdict("a", 1), verdict("b", 2)]);
    const send = vi.fn<Send>(
      async (item) =>
        item.id === "a" ? { ok: false, retry: false, message: "m" } : { ok: true },
    );
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(result).toEqual({ sent: ["b"], failed: ["a"], blocked: false, stale: false });
    const items = await byId(store);
    expect(items.get("a")).toMatchObject({ status: "failed", error: "m" });
    expect(items.get("b")?.status).toBe("sent");
  });

  it("never resends failed or sent items", async () => {
    const store = await setup([
      verdict("a", 1, { status: "failed", error: "m" }),
      verdict("b", 2, { status: "sent" }),
      verdict("c", 3),
    ]);
    const send = vi.fn<Send>(async () => ({ ok: true }));
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(send.mock.calls.map(([i]) => i.id)).toEqual(["c"]);
    expect(result).toEqual({ sent: ["c"], failed: [], blocked: false, stale: false });
    expect((await byId(store)).get("a")).toMatchObject({ status: "failed", error: "m" });
  });

  it("resumes an item left sending by an interrupted drain", async () => {
    const store = await setup([verdict("a", 1, { status: "sending" })]);
    const send = vi.fn<Send>(async () => ({ ok: true }));
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(result.sent).toEqual(["a"]);
  });

  it("drains only this user's items for this trip", async () => {
    const store = await setup([
      verdict("mine", 1),
      verdict("theirs", 2, { userId: "u2" }),
      verdict("other-trip", 3, { tripId: "t2" }),
    ]);
    const send = vi.fn<Send>(async () => ({ ok: true }));
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(send.mock.calls.map(([i]) => i.id)).toEqual(["mine"]);
  });

  it("sends the latest copy of an item edited while an earlier one was sending", async () => {
    const store = await setup([verdict("a", 1), verdict("b", 2, { score: 3 })]);
    const send = vi.fn<Send>(async (item) => {
      if (item.id === "a") await store.put(verdict("b", 2, { score: 9 }));
      return { ok: true };
    });
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(send.mock.calls[1][0]).toMatchObject({ id: "b", score: 9 });
    expect((await byId(store)).get("b")).toMatchObject({ status: "sent", score: 9 });
  });

  it("puts a stale item back as waiting with nothing counted, and sends nothing after it", async () => {
    const store = await setup([verdict("a", 1, { attempts: 2, nextAttemptAt: NOW - 1, error: "x" }), verdict("b", 2)]);
    const send = vi.fn<Send>(async () => ({ ok: false, stale: true }));
    const result = await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: [], failed: [], blocked: true, stale: true });
    const items = await byId(store);
    expect(items.get("a")).toMatchObject({ status: "waiting", attempts: 2, nextAttemptAt: NOW - 1, error: "x" });
    expect(items.get("b")).toMatchObject({ status: "waiting" });
  });

  it("keeps the reason a send threw on the waiting item", async () => {
    const store = await setup([verdict("a", 1)]);
    const send = vi.fn<Send>(async () => {
      throw new TypeError("Load failed");
    });
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect((await byId(store)).get("a")).toMatchObject({
      status: "waiting",
      attempts: 1,
      error: "Load failed",
      nextAttemptAt: NOW + backoffMs(1),
    });
  });

  it("clears the reason once the item is sent", async () => {
    const store = await setup([verdict("a", 1, { error: "Load failed" })]);
    const send = vi.fn<Send>(async () => ({ ok: true }));
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect((await byId(store)).get("a")).toMatchObject({ status: "sent", error: null });
  });

  it("a stale answer leaves the reason alone", async () => {
    const store = await setup([verdict("a", 1, { error: "Load failed" })]);
    const send = vi.fn<Send>(async () => ({ ok: false, stale: true }));
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect((await byId(store)).get("a")).toMatchObject({ error: "Load failed", attempts: 0 });
  });
});

describe("drainOutbox during a send", () => {
  it("does not bring back an item discarded while its send was failing", async () => {
    const store = await setup([verdict("a", 1)]);
    const send = vi.fn<Send>(async () => {
      await store.remove("a");
      throw new Error("offline");
    });
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect(await store.listFor("u1", "t1")).toEqual([]);
  });

  it("keeps an edit made while its send was failing", async () => {
    const store = await setup([verdict("a", 1, { score: 3 })]);
    const send = vi.fn<Send>(async () => {
      await store.put(verdict("a", 1, { score: 9 }));
      throw new Error("offline");
    });
    await drainOutbox({ store, userId: "u1", tripId: "t1", now: () => NOW, send });
    expect((await byId(store)).get("a")).toMatchObject({ score: 9, status: "waiting", attempts: 1 });
  });
});

describe("backoffMs", () => {
  it("doubles from 5 seconds up to 5 minutes", () => {
    expect(backoffMs(1)).toBe(5000);
    expect(backoffMs(2)).toBe(10_000);
    expect(backoffMs(7)).toBe(300_000);
    expect(backoffMs(20)).toBe(300_000);
  });
});
