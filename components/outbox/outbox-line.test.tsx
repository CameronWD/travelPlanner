import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryOutboxStore } from "@/lib/outbox/store";
import type { OutboxItem, SendResult } from "@/lib/outbox/types";
import { OutboxProvider } from "./outbox-provider";
import { markAppStale, resetStaleAppForTests } from "@/lib/stale-app";
import { OutboxLine } from "./outbox-line";

const updateApp = vi.fn();
vi.mock("@/lib/stale-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stale-app")>()),
  updateApp: () => updateApp(),
}));

const send = vi.fn<(item: OutboxItem) => Promise<SendResult>>();
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: (item: OutboxItem) => send(item) }));

function snack(id: string, createdAt: number, overrides: Partial<OutboxItem> = {}): OutboxItem {
  return {
    kind: "snack",
    id,
    userId: "u1",
    tripId: "t1",
    createdAt,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snack: { date: "2026-12-07", name: `Snack ${id}`, where: "", stopId: null },
    photo: null,
    verdict: null,
    ...overrides,
  } as OutboxItem;
}

async function mount(items: OutboxItem[]) {
  const store = createMemoryOutboxStore();
  for (const item of items) await store.put(item);
  await act(async () => {
    render(
      <OutboxProvider userId="u1" tripId="t1" store={store}>
        <OutboxLine />
      </OutboxProvider>,
    );
  });
  await act(async () => {});
}

beforeEach(() => {
  resetStaleAppForTests();
  updateApp.mockReset();
  send.mockReset();
  send.mockRejectedValue(new TypeError("Failed to fetch"));
});

describe("OutboxLine", () => {
  it("says 2 waiting to send", async () => {
    await mount([snack("a", 1), snack("b", 2)]);
    expect(screen.getByRole("button", { name: "2 waiting to send" })).toBeInTheDocument();
  });

  it("says 1 waiting to send", async () => {
    await mount([snack("a", 1)]);
    expect(screen.getByRole("button", { name: "1 waiting to send" })).toBeInTheDocument();
  });

  it("says 1 couldn't send", async () => {
    await mount([snack("a", 1), snack("b", 2, { status: "failed", error: "No." })]);
    expect(screen.getByRole("button", { name: "1 couldn't send" })).toBeInTheDocument();
    expect(screen.queryByText(/waiting to send/)).toBeNull();
  });

  it("is absent when empty", async () => {
    await mount([]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not count sent items", async () => {
    await mount([snack("a", 1, { status: "sent" })]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("opens the Outbox sheet", async () => {
    await mount([snack("a", 1), snack("b", 2)]);
    await userEvent.click(screen.getByRole("button", { name: "2 waiting to send" }));
    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveTextContent("Snack a");
    expect(sheet).toHaveTextContent("Snack b");
  });

  it("offers to update the app when the app is out of date and nothing failed", async () => {
    await mount([snack("a", 1), snack("b", 2), snack("c", 3)]);
    act(() => markAppStale());
    await userEvent.click(screen.getByRole("button", { name: "3 waiting. Tap to update the app." }));
    expect(updateApp).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("still opens the Outbox for a failed item when the app is out of date", async () => {
    await mount([snack("a", 1, { status: "failed", error: "No." }), snack("b", 2), snack("c", 3)]);
    act(() => markAppStale());
    await userEvent.click(screen.getByRole("button", { name: "1 couldn't send" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(updateApp).not.toHaveBeenCalled();
  });
});
