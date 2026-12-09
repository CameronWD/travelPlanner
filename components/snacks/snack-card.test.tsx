import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { viewVerdicts, type RawVerdict, type SnackView } from "@/lib/snacks";
import type { OutboxItem } from "@/lib/outbox/types";

const outbox = vi.hoisted(() => ({
  userId: "u1",
  items: [] as OutboxItem[],
  enqueue: vi.fn(),
  update: vi.fn(),
  discard: vi.fn(),
  retry: vi.fn(),
  pruneSeen: vi.fn(),
}));

vi.mock("@/server/actions/snacks", () => ({
  createSnack: vi.fn(),
  updateSnack: vi.fn(),
  deleteSnack: vi.fn(),
  saveVerdict: vi.fn().mockResolvedValue({ success: true }),
  deleteVerdict: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: vi.fn() }));
vi.mock("@/lib/trip-refresh", () => ({ requestTripRefresh: vi.fn() }));
vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}));

import { deleteVerdict } from "@/server/actions/snacks";
import { OutboxContext } from "@/components/outbox/outbox-context";
import { OutboxProvider } from "@/components/outbox/outbox-provider";
import { createMemoryOutboxStore } from "@/lib/outbox/store";
import { SnackCard } from "./snack-card";

const ME = { id: "u1", name: "Cam", image: null };
const XANNI = { id: "u2", name: "Xanni", image: null };

function makeSnack(raw: RawVerdict[], overrides: Partial<SnackView> = {}): SnackView {
  return {
    id: "s1",
    date: "2026-12-05",
    name: "Glühwein",
    where: "",
    stop: null,
    stopOptions: [],
    photo: null,
    addedBy: ME,
    createdAt: "2026-12-05T10:00:00.000Z",
    ...viewVerdicts(raw, ME.id),
    ...overrides,
  };
}

const withOutbox = (snack: SnackView) => (
  <OutboxContext.Provider value={{ ...outbox }}>
    <SnackCard tripId="t1" snack={snack} dates={[snack.date]} stopOptionsByDate={{ [snack.date]: [] }} />
  </OutboxContext.Provider>
);

function renderCard(snack: SnackView) {
  return render(withOutbox(snack));
}

function waitingVerdictItem(score: number | null, overrides: Partial<Extract<OutboxItem, { kind: "verdict" }>> = {}): OutboxItem {
  return {
    kind: "verdict",
    id: "verdict-u1-s1",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snackId: "s1",
    score,
    comment: "",
    ...overrides,
  };
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { value, configurable: true });
}

describe("SnackCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    outbox.items = [];
    outbox.enqueue.mockResolvedValue(undefined);
    outbox.update.mockResolvedValue(undefined);
    outbox.discard.mockResolvedValue(undefined);
  });
  afterEach(() => setOnline(true));

  it("gives a verdict offline and shows it waiting", async () => {
    const user = userEvent.setup();
    const snack = makeSnack([{ author: XANNI, score: 9, comment: "Best" }]);
    const view = renderCard(snack);
    await user.click(screen.getByRole("radio", { name: "8" }));
    await user.type(screen.getByRole("textbox", { name: "Comment (optional)" }), "good");
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalledTimes(1));
    const item = outbox.enqueue.mock.calls[0][0];
    expect(item).toMatchObject({ kind: "verdict", id: "verdict-u1-s1", userId: "u1", tripId: "t1", snackId: "s1", score: 8, comment: "good", status: "waiting" });
    expect(screen.queryByText(/offline/)).not.toBeInTheDocument();

    outbox.items = [item];
    view.rerender(withOutbox(snack));
    expect(screen.getByLabelText("Score 8")).toBeInTheDocument();
    expect(screen.getByText("Waiting for signal")).toBeInTheDocument();
    expect(screen.getByText("Xanni has scored this")).toBeInTheDocument();
    expect(screen.queryByLabelText("Score 9")).not.toBeInTheDocument();
  });

  it("changes a waiting verdict in place rather than adding another", async () => {
    outbox.items = [waitingVerdictItem(5)];
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(screen.getByRole("radio", { name: "9" }));
    await user.click(screen.getByRole("button", { name: "Update verdict" }));
    await waitFor(() => expect(outbox.update).toHaveBeenCalledWith({ ...waitingVerdictItem(5), score: 9 }));
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it("puts a changed verdict on a Snack the server has into the Outbox", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    setOnline(false);
    await user.click(screen.getByRole("radio", { name: "7" }));
    await user.click(screen.getByRole("button", { name: "Update verdict" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalledWith(expect.objectContaining({ id: "verdict-u1-s1", score: 7, comment: "fine" })));
  });

  it("keeps showing a sent change until the server has the new score", () => {
    outbox.items = [waitingVerdictItem(9, { status: "sent" })];
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    expect(screen.getByLabelText("Score 9")).toBeInTheDocument();
    expect(screen.queryByLabelText("Score 6")).not.toBeInTheDocument();
  });

  it("can't change a verdict while it is sending", () => {
    outbox.items = [waitingVerdictItem(5, { status: "sending" })];
    renderCard(makeSnack([]));
    expect(screen.getByText("Sending…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change" })).not.toBeInTheDocument();
  });

  it("says so when the phone can't keep the verdict", async () => {
    outbox.enqueue.mockRejectedValueOnce(new Error("quota"));
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("radio", { name: "8" }));
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    expect(await screen.findByText("Couldn't save this on your phone. Try again.")).toBeInTheDocument();
  });

  it("removing a verdict offline still refuses", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Remove my verdict" }));
    expect(await screen.findByText("You're offline. Remove your verdict when you're connected.")).toBeInTheDocument();
    expect(deleteVerdict).not.toHaveBeenCalled();
    expect(outbox.discard).not.toHaveBeenCalled();
  });

  it("removing a verdict also drops its waiting change", async () => {
    outbox.items = [waitingVerdictItem(9)];
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(screen.getByRole("button", { name: "Remove my verdict" }));
    await waitFor(() => expect(outbox.discard).toHaveBeenCalledWith("verdict-u1-s1"));
    expect(deleteVerdict).toHaveBeenCalledWith("t1", "s1");
  });

  it("sends a corrected verdict again after the server refused it", async () => {
    outbox.items = [waitingVerdictItem(5, { status: "failed", error: "That snack is gone." })];
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    expect(screen.getByText("Couldn't send")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(screen.getByRole("radio", { name: "9" }));
    await user.click(screen.getByRole("button", { name: "Update verdict" }));
    await waitFor(() => expect(outbox.retry).toHaveBeenCalledWith("verdict-u1-s1"));
    expect(outbox.update.mock.invocationCallOrder[0]).toBeLessThan(outbox.retry.mock.invocationCallOrder[0]);
  });

  it("does not retry a verdict that was only waiting", async () => {
    outbox.items = [waitingVerdictItem(5)];
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(screen.getByRole("radio", { name: "9" }));
    await user.click(screen.getByRole("button", { name: "Update verdict" }));
    await waitFor(() => expect(outbox.update).toHaveBeenCalled());
    expect(outbox.retry).not.toHaveBeenCalled();
  });

  it("drops the waiting change before deleting on the server", async () => {
    outbox.items = [waitingVerdictItem(9)];
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(screen.getByRole("button", { name: "Remove my verdict" }));
    await waitFor(() => expect(deleteVerdict).toHaveBeenCalled());
    expect(outbox.discard.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(deleteVerdict).mock.invocationCallOrder[0]);
  });

  it("keeps two Travellers' waiting verdicts on the same Snack on one phone", async () => {
    const store = createMemoryOutboxStore();
    const user = userEvent.setup();
    setOnline(false);
    for (const [userId, score] of [["u1", "8"], ["u2", "3"]] as const) {
      const view = render(
        <OutboxProvider userId={userId} tripId="t1" store={store}>
          <SnackCard tripId="t1" snack={makeSnack([])} dates={["2026-12-05"]} stopOptionsByDate={{ "2026-12-05": [] }} />
        </OutboxProvider>,
      );
      await user.click(screen.getByRole("radio", { name: score }));
      await user.click(screen.getByRole("button", { name: "Give verdict" }));
      await screen.findByText("Waiting for signal");
      view.unmount();
    }
    expect(await store.listFor("u1", "t1")).toEqual([expect.objectContaining({ id: "verdict-u1-s1", score: 8 })]);
    expect(await store.listFor("u2", "t1")).toEqual([expect.objectContaining({ id: "verdict-u2-s1", score: 3 })]);
  });

  it("removing a verdict that only waits needs no connection", async () => {
    outbox.items = [waitingVerdictItem(9)];
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Remove my verdict" }));
    await waitFor(() => expect(outbox.discard).toHaveBeenCalledWith("verdict-u1-s1"));
    expect(deleteVerdict).not.toHaveBeenCalled();
  });

  it("says the other Traveller has scored without showing their score", () => {
    renderCard(makeSnack([{ author: XANNI, score: 9, comment: "Best of the trip" }]));
    expect(screen.getByText("Xanni has scored this")).toBeInTheDocument();
    expect(screen.queryByLabelText("Score 9")).not.toBeInTheDocument();
    expect(screen.queryByText("Best of the trip")).not.toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Score out of 10" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give verdict" })).toBeDisabled();
  });

  it("shows both Verdicts and the combined score once the viewer has scored", () => {
    renderCard(
      makeSnack([
        { author: ME, score: 8, comment: "good" },
        { author: XANNI, score: 9, comment: "Best of the trip" },
      ]),
    );
    expect(screen.getByLabelText("Score 8")).toBeInTheDocument();
    expect(screen.getByLabelText("Score 9")).toBeInTheDocument();
    expect(screen.getByLabelText("Score 8.5")).toBeInTheDocument();
    expect(screen.getByText("good")).toBeInTheDocument();
    expect(screen.getByText("Best of the trip")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Change" })).toHaveLength(1);
  });

  it("removes the viewer's Verdict", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("radio", { name: "6" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("textbox", { name: "Comment (optional)" })).toHaveValue("fine");
    await user.click(screen.getByRole("button", { name: "Remove my verdict" }));
    await waitFor(() => expect(deleteVerdict).toHaveBeenCalledWith("t1", "s1"));
  });

  it("labels the button Update verdict when changing one, and puts the chip and Change under the name", async () => {
    const user = userEvent.setup();
    renderCard(
      makeSnack([
        { author: ME, score: 6, comment: "fine" },
        { author: XANNI, score: 7, comment: "" },
      ]),
    );
    const name = screen.getByText("Xanni");
    expect(name).toHaveClass("min-w-0", "truncate");
    expect(name).not.toHaveClass("flex-1");
    const nameLine = name.parentElement!;
    expect(nameLine.children).toHaveLength(2);
    expect(within(nameLine).queryByText("7")).not.toBeInTheDocument();
    const chipLine = nameLine.nextElementSibling as HTMLElement;
    expect(chipLine).toHaveClass("flex", "items-center", "pl-8");
    expect(chipLine).not.toHaveClass("flex-wrap");
    expect(within(chipLine).getByText("7")).toBeInTheDocument();
    expect(within(chipLine).queryByRole("button", { name: "Change" })).not.toBeInTheDocument();
    const myChipLine = screen.getByRole("button", { name: "Change" }).parentElement!;
    expect(myChipLine).toHaveClass("flex", "items-center", "pl-8");
    expect(within(myChipLine).getByText("6")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("button", { name: "Update verdict" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Give verdict" })).not.toBeInTheDocument();
  });

  it("gives Skipped in place of a score", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    expect(screen.getByRole("button", { name: "Give verdict" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Skipped" }));
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalledTimes(1));
    expect(outbox.enqueue.mock.calls[0][0]).toMatchObject({ kind: "verdict", id: "verdict-u1-s1", snackId: "s1", score: null, comment: "" });
  });

  it("shows a Traveller's Skipped beside the other's score", () => {
    renderCard(
      makeSnack([
        { author: ME, score: 8, comment: "" },
        { author: XANNI, score: null, comment: "" },
      ]),
    );
    const list = screen.getByRole("list", { name: "Verdicts" });
    expect(within(list).getByLabelText("Score 8")).toBeInTheDocument();
    const xanni = within(list).getByText("Xanni").closest("li")!;
    expect(within(xanni).getByText("Skipped")).toBeInTheDocument();
  });

  it("shows the other's score beside my Skipped", () => {
    renderCard(
      makeSnack([
        { author: ME, score: null, comment: "" },
        { author: XANNI, score: 9, comment: "" },
      ]),
    );
    const list = screen.getByRole("list", { name: "Verdicts" });
    expect(within(list).getByText("Skipped")).toBeInTheDocument();
    expect(within(list).getByLabelText("Score 9")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  it("shows a waiting Skipped", () => {
    outbox.items = [waitingVerdictItem(null)];
    renderCard(makeSnack([]));
    expect(within(screen.getByRole("list", { name: "Verdicts" })).getByText("Skipped")).toBeInTheDocument();
    expect(screen.getByText("Waiting for signal")).toBeInTheDocument();
  });

  it("changes Skipped to a score", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: null, comment: "" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("button", { name: "Skipped" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("radio", { name: "6" }));
    expect(screen.getByRole("button", { name: "Skipped" })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "Update verdict" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalledWith(expect.objectContaining({ id: "verdict-u1-s1", score: 6 })));
  });

  it("changes a score to Skipped", async () => {
    outbox.items = [waitingVerdictItem(5)];
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.click(screen.getByRole("button", { name: "Skipped" }));
    await user.click(screen.getByRole("button", { name: "Update verdict" }));
    await waitFor(() => expect(outbox.update).toHaveBeenCalledWith({ ...waitingVerdictItem(5), score: null }));
  });

  it("shows where and Stop together, and neither when both are missing", () => {
    const first = renderCard(makeSnack([], { where: "Naschmarkt", stop: { id: "st1", name: "Vienna" } }));
    expect(screen.getByText("Naschmarkt · Vienna")).toBeInTheDocument();
    first.unmount();

    const second = renderCard(makeSnack([], { where: "", stop: { id: "st1", name: "Vienna" } }));
    expect(screen.getByText("Vienna")).toBeInTheDocument();
    expect(screen.queryByText(/·/)).not.toBeInTheDocument();
    second.unmount();

    const { container } = renderCard(makeSnack([], { where: "", stop: null }));
    expect(container.querySelector("[data-snack-meta]")).toBeNull();
  });

  it("renders a 60-character unbroken name without a horizontal scrollbar class", () => {
    const name = "G".repeat(60);
    const { container } = renderCard(makeSnack([], { name }));
    const heading = screen.getByRole("heading", { name });
    expect(heading).toHaveClass("break-words");
    expect(heading).toHaveClass("min-w-0");
    let el: HTMLElement | null = heading;
    while (el && el.parentElement && el.parentElement !== container) {
      const parent: HTMLElement = el.parentElement;
      expect(parent.className).not.toMatch(/overflow-x-(auto|scroll)/);
      const rowFlex = /(^|\s)flex(\s|$)/.test(parent.className) && !/(^|\s)flex-col(\s|$)/.test(parent.className);
      if (rowFlex) expect(el).toHaveClass("min-w-0");
      el = parent;
    }
  });

  it("opens the edit sheet from the card's menu", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("button", { name: "More for Glühwein" }));
    await user.click(await screen.findByText("Edit"));
    const sheet = await screen.findByRole("dialog", { name: "Edit snack" });
    expect(within(sheet).getByRole("textbox", { name: "Name" })).toHaveValue("Glühwein");
  });

  it("opens the full-size photo from the thumbnail", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([], { photo: { id: "a1", url: "/api/attachments/a1", smallUrl: "/api/attachments/a1?size=sm" } }));
    const thumb = screen.getByRole("button", { name: "View Glühwein photo" });
    expect(thumb.querySelector("img")).toHaveAttribute("src", "/api/attachments/a1?size=sm");
    await user.click(thumb);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector("img")).toHaveAttribute("src", "/api/attachments/a1");
  });
});
