import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryOutboxStore, type OutboxStore } from "@/lib/outbox/store";
import { UNREADABLE_PHOTO, type OutboxItem, type SendResult } from "@/lib/outbox/types";
import { OutboxProvider } from "./outbox-provider";
import { markAppStale, resetStaleAppForTests } from "@/lib/stale-app";
import { OutboxSheet } from "./outbox-sheet";
import { formatDayLabel } from "@/lib/dates";

const updateApp = vi.fn();
vi.mock("@/lib/stale-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stale-app")>()),
  updateApp: () => updateApp(),
}));

const NOTICE = "This app is out of date, so nothing can send. Update it and they’ll go.";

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
  resetStaleAppForTests();
  updateApp.mockReset();
  send.mockReset();
  send.mockRejectedValue(new TypeError("Failed to fetch"));
});

describe("OutboxSheet", () => {
  it("a Skipped Verdict says so, never a score", async () => {
    await mount([
      { ...BASE, kind: "verdict", id: "v1", createdAt: 3, status: "waiting", snackId: "sn1", score: null, comment: "" },
      { ...BASE, kind: "verdict", id: "v2", createdAt: 4, status: "waiting", snackId: "sn2", score: 7, comment: "" },
    ]);
    const [missed, scored] = within(screen.getByRole("dialog")).getAllByRole("listitem");
    expect(missed).toHaveTextContent("Your Verdict: Skipped");
    expect(missed).not.toHaveTextContent("null");
    expect(scored).toHaveTextContent("Your Verdict: 7/10");
  });

  it("an Unplanned Item shows its title, and Unplanned with its day", async () => {
    await mount([
      {
        ...BASE,
        kind: "unplanned",
        id: "u1-item",
        createdAt: 3,
        status: "waiting",
        item: { date: "2026-12-07", title: "Street parade", stopId: null, place: null },
      },
    ]);
    const [row] = within(screen.getByRole("dialog")).getAllByRole("listitem");
    expect(row).toHaveTextContent("Street parade");
    expect(row).toHaveTextContent(`Unplanned · ${formatDayLabel("2026-12-07")}`);
  });

  it("lists items with Try again and Discard on failed ones", async () => {
    await mount();
    const sheet = screen.getByRole("dialog");
    const [waiting, failed] = within(sheet).getAllByRole("listitem");

    expect(waiting).toHaveTextContent("Lebkuchen");
    expect(waiting).toHaveTextContent("Trying again soon");
    expect(within(waiting).queryByRole("button", { name: "Try again" })).toBeNull();
    expect(within(waiting).getByRole("button", { name: "Discard" })).toBeInTheDocument();

    expect(failed).toHaveTextContent("Market at dusk");
    expect(failed).toHaveTextContent("Couldn't send");
    expect(failed).toHaveTextContent("You already have a photo for this day.");
    expect(within(failed).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(within(failed).getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });

  it("Try now sends what is waiting", async () => {
    await mount([items[0]]);
    send.mockClear();
    send.mockResolvedValue({ ok: true });
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Try now" }));
    await act(async () => {});
    expect(send.mock.calls.map(([item]) => item.id)).toEqual(["s1"]);
  });

  it("offers no Try now when nothing is waiting", async () => {
    send.mockReturnValue(new Promise(() => {}));
    await mount([items[1], { ...items[0], id: "s2", status: "sending" } as OutboxItem]);
    expect(screen.queryByRole("button", { name: "Try now" })).toBeNull();
  });

  it("offers no Try now offline", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    try {
      await mount([items[0]]);
      expect(await screen.findByText("Waiting for signal")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Try now" })).toBeNull();
    } finally {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
    }
  });

  it("offers no Try now when the app is out of date", async () => {
    await mount([items[0]]);
    expect(screen.getByRole("button", { name: "Try now" })).toBeInTheDocument();
    act(() => markAppStale());
    expect(screen.queryByRole("button", { name: "Try now" })).toBeNull();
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

  it("a waiting item can be discarded, after confirming", async () => {
    await mount([items[0]]);
    const waiting = within(screen.getByRole("dialog")).getAllByRole("listitem")[0];
    await userEvent.click(within(waiting).getByRole("button", { name: "Discard" }));
    await userEvent.click(await screen.findByRole("button", { name: "Discard it" }));
    await act(async () => {});
    expect(await store.listFor("u1", "t1")).toEqual([]);
  });

  it("confirming Discard on an item that started sending meanwhile leaves it", async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, "onLine");
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
      const waiting = items[0];
      await mount([waiting]);
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
      await userEvent.click(within(within(screen.getByRole("dialog")).getAllByRole("listitem")[0]).getByRole("button", { name: "Discard" }));
      const confirm = await screen.findByRole("button", { name: "Discard it" });
      await store.put({ ...waiting, status: "sending" } as OutboxItem);
      await userEvent.click(confirm);
      await act(async () => {});
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
      expect((await store.listFor("u1", "t1")).map((i) => i.id)).toEqual(["s1"]);
      expect(within(screen.getByRole("dialog")).getAllByRole("listitem")).toHaveLength(1);
    } finally {
      process.off("unhandledRejection", unhandled);
      if (original) Object.defineProperty(navigator, "onLine", original);
      else delete (navigator as { onLine?: boolean }).onLine;
    }
  });

  it("an item being sent offers no Discard", async () => {
    send.mockReturnValue(new Promise(() => {}));
    await mount([items[0]]);
    const sending = within(screen.getByRole("dialog")).getAllByRole("listitem")[0];
    expect(within(sending).queryByRole("button", { name: "Discard" })).toBeNull();
  });

  it("an item whose photo can't be read says how to fix it and offers no Try again", async () => {
    const photo = { id: "p1", file: new Blob([]), small: null, name: "a.jpg", type: "image/jpeg" };
    await mount([{ ...items[1], error: UNREADABLE_PHOTO, photo } as OutboxItem]);
    const failed = within(screen.getByRole("dialog")).getAllByRole("listitem")[0];
    expect(failed).toHaveTextContent("This phone can’t read the photo any more.");
    expect(failed).toHaveTextContent("Open it to pick the photo again, or discard it.");
    expect(within(failed).queryByRole("button", { name: "Try again" })).toBeNull();
    expect(within(failed).getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });

  it("Try again sends the failed item again", async () => {
    await mount();
    send.mockResolvedValue({ ok: true });
    const failed = within(screen.getByRole("dialog")).getAllByRole("listitem")[1];
    await userEvent.click(within(failed).getByRole("button", { name: "Try again" }));
    await act(async () => {});
    expect(send.mock.calls.map(([item]) => item.id)).toContain("j1");
  });

  it("when the app is out of date, says so and updates it from the Outbox", async () => {
    await mount([items[0]]);
    act(() => markAppStale());
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText(NOTICE)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "Update the app" }));
    expect(updateApp).toHaveBeenCalledTimes(1);
  });

  it("says nothing about an out-of-date app when it is current", async () => {
    await mount([items[0]]);
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).queryByText(NOTICE)).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Update the app" })).toBeNull();
  });

  it("when out of date, shows the notice and still offers Try again on a failed item", async () => {
    await mount();
    act(() => markAppStale());
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText(NOTICE)).toBeInTheDocument();
    const failed = within(sheet).getAllByRole("listitem")[1];
    expect(within(failed).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("a waiting item says why its last try failed", async () => {
    send.mockReturnValue(new Promise(() => {}));
    await mount([{ ...items[0], error: "Load failed", nextAttemptAt: Date.now() + 3_600_000 }]);
    expect(within(screen.getByRole("dialog")).getByText("Last try: Load failed")).toBeInTheDocument();
  });

  it("when the app is out of date, a waiting item shows no last try", async () => {
    send.mockReturnValue(new Promise(() => {}));
    await mount([{ ...items[0], error: "Load failed", nextAttemptAt: Date.now() + 3_600_000 }]);
    act(() => markAppStale());
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("Needs app update")).toBeInTheDocument();
    expect(within(sheet).queryByText(/Last try/)).toBeNull();
  });

  it("does not show the notice when only failed items are left", async () => {
    await mount([items[1]]);
    act(() => markAppStale());
    expect(within(screen.getByRole("dialog")).queryByText(NOTICE)).toBeNull();
  });
});
