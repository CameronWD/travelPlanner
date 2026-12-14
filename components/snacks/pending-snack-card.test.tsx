import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNREADABLE_PHOTO, type OutboxItem } from "@/lib/outbox/types";

vi.mock("@/server/actions/snacks", () => ({
  updateSnack: vi.fn(),
  deleteSnack: vi.fn(),
  deleteVerdict: vi.fn(),
}));
vi.mock("@/server/actions/attachments", () => ({ uploadAttachment: vi.fn(), deleteAttachment: vi.fn() }));

import { OutboxContext, type Outbox } from "@/components/outbox/outbox-context";
import { PendingSnackCard } from "./pending-snack-card";

type SnackItem = Extract<OutboxItem, { kind: "snack" }>;

const DATE = "2026-12-05";

const ITEM: SnackItem = {
  kind: "snack",
  id: "cwaiting00000000000000000",
  userId: "u1",
  tripId: "t1",
  createdAt: 1,
  status: "waiting",
  error: null,
  attempts: 0,
  nextAttemptAt: 0,
  snack: { date: DATE, name: "Strudel", where: "Café Central", stopId: "st2" },
  photo: { id: "cphoto0000000000000000000", file: new Blob(["big"]), small: new Blob(["small"]), name: "s.webp", type: "image/webp" },
  verdict: null,
};

let outbox: Outbox;

function renderCard(item: SnackItem = ITEM) {
  outbox = {
    userId: "u1",
    items: [item],
    enqueue: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
    discard: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn(),
    sendNow: vi.fn(),
    pruneSeen: vi.fn(),
  };
  return render(
    <OutboxContext.Provider value={outbox}>
      <PendingSnackCard
        item={item}
        tripId="t1"
        dates={[DATE]}
        stopOptionsByDate={{ [DATE]: [{ id: "st1", name: "Vienna" }, { id: "st2", name: "Salzburg" }] }}
      />
    </OutboxContext.Provider>,
  );
}

describe("PendingSnackCard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows name, photo preview and the chip", () => {
    const { container } = renderCard();
    expect(screen.getByRole("heading", { name: "Strudel" })).toBeInTheDocument();
    expect(screen.getByText("Café Central · Salzburg")).toBeInTheDocument();
    expect(screen.getByText("In queue")).toBeInTheDocument();
    expect(container.querySelector("img")?.getAttribute("src")).toMatch(/^blob:/);
  });

  it("shows no picture for a photo the phone can't read", () => {
    const { container } = renderCard({ ...ITEM, photo: { ...ITEM.photo!, file: new Blob([]), small: null } });
    expect(container.querySelector("img")).toBeNull();
  });

  it("says Couldn't send when the server refused it, with the reason", () => {
    renderCard({ ...ITEM, status: "failed", error: "You're no longer on this trip." });
    expect(screen.getByText("Couldn't send")).toBeInTheDocument();
    expect(screen.getByText("You're no longer on this trip.")).toBeInTheDocument();
  });

  it("tries a refused Snack again from beside its reason", async () => {
    const user = userEvent.setup();
    renderCard({ ...ITEM, status: "failed", error: "Snacks open on the day." });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(outbox.retry).toHaveBeenCalledWith(ITEM.id);
  });

  it("a Snack whose photo can't be read says how to fix it and offers no Try again", () => {
    renderCard({ ...ITEM, status: "failed", error: UNREADABLE_PHOTO, photo: { ...ITEM.photo!, file: new Blob([]), small: null } });
    expect(screen.getByText("Edit it to pick the photo again, or discard it.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });

  it("discards a refused Snack only once confirmed", async () => {
    const user = userEvent.setup();
    renderCard({ ...ITEM, status: "failed", error: "Snacks open on the day." });
    await user.click(screen.getByRole("button", { name: "Discard" }));
    const confirm = await screen.findByRole("dialog", { name: "Discard this snack?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(outbox.discard).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Discard" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Discard this snack?" })).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(outbox.discard).toHaveBeenCalledWith(ITEM.id));
  });

  it("says why the last try failed while it waits", () => {
    renderCard({ ...ITEM, error: "This phone can’t read the photo any more." });
    expect(screen.getByText("Last try: This phone can’t read the photo any more.")).toBeInTheDocument();
    expect(screen.getByText("Trying again soon")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says nothing about a last try that never failed", () => {
    renderCard();
    expect(screen.queryByText(/Last try/)).toBeNull();
  });

  it("a refused Snack shows its reason once", () => {
    renderCard({ ...ITEM, status: "failed", error: "Snacks open on the day." });
    expect(screen.getAllByText("Snacks open on the day.")).toHaveLength(1);
    expect(screen.queryByText(/Last try/)).toBeNull();
  });

  it("offers no Try again or Discard while it is only waiting", () => {
    renderCard();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
  });

  it("opens the form on the waiting copy", async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole("button", { name: "More for Strudel" }));
    await user.click(await screen.findByText("Edit"));
    const sheet = await screen.findByRole("dialog", { name: "Edit snack" });
    expect(within(sheet).getByRole("textbox", { name: "Name" })).toHaveValue("Strudel");
    expect(within(sheet).getByRole("radio", { name: "Salzburg" })).toBeChecked();
    await user.click(within(sheet).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(outbox.update).toHaveBeenCalledWith(ITEM));
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it("gives a verdict into the waiting Snack itself", async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole("radio", { name: "8" }));
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    await waitFor(() => expect(outbox.update).toHaveBeenCalledWith({ ...ITEM, verdict: { score: 8, comment: "" } }));
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it("shows the waiting Snack's own verdict without a second chip", () => {
    renderCard({ ...ITEM, verdict: { score: 7, comment: "flaky" } });
    expect(screen.getByLabelText("Score 7")).toBeInTheDocument();
    expect(screen.getByText("flaky")).toBeInTheDocument();
    expect(screen.getAllByText("In queue")).toHaveLength(1);
  });
});
