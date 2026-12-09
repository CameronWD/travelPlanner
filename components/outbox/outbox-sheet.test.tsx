import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryOutboxStore, type OutboxStore } from "@/lib/outbox/store";
import type { OutboxItem, SendResult } from "@/lib/outbox/types";
import { OutboxProvider } from "./outbox-provider";
import { OutboxSheet } from "./outbox-sheet";

const send = vi.fn<(item: OutboxItem) => Promise<SendResult>>();
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: (item: OutboxItem) => send(item) }));

const BASE = { userId: "u1", tripId: "t1", error: null, attempts: 0, nextAttemptAt: 0 };

const items: OutboxItem[] = [
  {
    ...BASE,
    kind: "snack",
    id: "s1",
    createdAt: 1,
    status: "waiting",
    snack: { date: "2026-12-07", name: "Lebkuchen", where: "", stopId: null },
    photo: null,
    verdict: null,
  },
  {
    ...BASE,
    kind: "journal",
    id: "j1",
    createdAt: 2,
    status: "failed",
    error: "You already have a photo for this day.",
    date: "2026-12-07",
    caption: "Market at dusk",
    hiddenFromShares: false,
    photo: { id: "p1", file: new Blob(["x"], { type: "image/jpeg" }), small: null, name: "a.jpg", type: "image/jpeg" },
  },
];

let store: OutboxStore;

async function mount(list: OutboxItem[] = items) {
  store = createMemoryOutboxStore();
  for (const item of list) await store.put(item);
  await act(async () => {
    render(
      <OutboxProvider userId="u1" tripId="t1" store={store}>
        <OutboxSheet open onOpenChange={() => {}} />
      </OutboxProvider>,
    );
  });
  await act(async () => {});
}

beforeEach(() => {
  send.mockReset();
  send.mockRejectedValue(new TypeError("Failed to fetch"));
});

describe("OutboxSheet", () => {
  it("a Didn't have it Verdict says so, never a score", async () => {
    await mount([
      { ...BASE, kind: "verdict", id: "v1", createdAt: 3, status: "waiting", snackId: "sn1", score: null, comment: "" },
      { ...BASE, kind: "verdict", id: "v2", createdAt: 4, status: "waiting", snackId: "sn2", score: 7, comment: "" },
    ]);
    const [missed, scored] = within(screen.getByRole("dialog")).getAllByRole("listitem");
    expect(missed).toHaveTextContent("Your Verdict: Didn't have it");
    expect(missed).not.toHaveTextContent("null");
    expect(scored).toHaveTextContent("Your Verdict: 7/10");
  });

  it("lists items with Try again and Discard on failed ones", async () => {
    await mount();
    const sheet = screen.getByRole("dialog");
    const [waiting, failed] = within(sheet).getAllByRole("listitem");

    expect(waiting).toHaveTextContent("Lebkuchen");
    expect(waiting).toHaveTextContent("Waiting for signal");
    expect(within(waiting).queryByRole("button", { name: "Try again" })).toBeNull();
    expect(within(waiting).queryByRole("button", { name: "Discard" })).toBeNull();

    expect(failed).toHaveTextContent("Market at dusk");
    expect(failed).toHaveTextContent("Couldn't send");
    expect(failed).toHaveTextContent("You already have a photo for this day.");
    expect(within(failed).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(within(failed).getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });

  it("Discard confirms first", async () => {
    await mount();
    const failed = within(screen.getByRole("dialog")).getAllByRole("listitem")[1];
    await userEvent.click(within(failed).getByRole("button", { name: "Discard" }));
    expect((await store.listFor("u1", "t1")).map((i) => i.id)).toEqual(["s1", "j1"]);

    const confirm = await screen.findByRole("button", { name: "Discard it" });
    await userEvent.click(confirm);
    await act(async () => {});
    expect((await store.listFor("u1", "t1")).map((i) => i.id)).toEqual(["s1"]);
  });

  it("Try again sends the failed item again", async () => {
    await mount();
    send.mockResolvedValue({ ok: true });
    const failed = within(screen.getByRole("dialog")).getAllByRole("listitem")[1];
    await userEvent.click(within(failed).getByRole("button", { name: "Try again" }));
    await act(async () => {});
    expect(send.mock.calls.map(([item]) => item.id)).toContain("j1");
  });
});
