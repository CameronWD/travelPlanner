import { describe, expect, it } from "vitest";
import { createMemoryOutboxStore } from "@/lib/outbox/store";
import type { OutboxItem } from "@/lib/outbox/types";

function verdict(overrides: Partial<OutboxItem> = {}): OutboxItem {
  return {
    kind: "verdict",
    id: "verdict-s1",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snackId: "s1",
    score: 7,
    comment: "",
    ...overrides,
  } as OutboxItem;
}

describe("memory outbox store", () => {
  it("listFor keys by user and trip", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict({ id: "a", userId: "u1", tripId: "t1" }));
    await store.put(verdict({ id: "b", userId: "u2", tripId: "t1" }));
    await store.put(verdict({ id: "c", userId: "u1", tripId: "t2" }));
    expect((await store.listFor("u1", "t1")).map((i) => i.id)).toEqual(["a"]);
  });

  it("lists in createdAt order", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict({ id: "late", createdAt: 30 }));
    await store.put(verdict({ id: "early", createdAt: 10 }));
    await store.put(verdict({ id: "mid", createdAt: 20 }));
    expect((await store.listFor("u1", "t1")).map((i) => i.id)).toEqual(["early", "mid", "late"]);
  });

  it("put replaces by id", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict({ id: "a", status: "waiting" }));
    await store.put(verdict({ id: "a", status: "failed", error: "nope" }));
    const items = await store.listFor("u1", "t1");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ status: "failed", error: "nope" });
  });

  it("remove drops the item", async () => {
    const store = createMemoryOutboxStore();
    await store.put(verdict({ id: "a" }));
    await store.remove("a");
    expect(await store.listFor("u1", "t1")).toEqual([]);
  });
});
