import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { OutboxItem, UnplannedOutboxItem } from "@/lib/outbox/types";

const outbox = vi.hoisted(() => ({
  userId: "u1",
  items: [] as OutboxItem[],
  enqueue: vi.fn(),
  update: vi.fn(),
  discard: vi.fn(),
  retry: vi.fn(),
  sendNow: vi.fn(),
  pruneSeen: vi.fn(),
}));
vi.mock("@/components/outbox/outbox-context", () => ({ useOutbox: () => ({ ...outbox }) }));

import { WaitingUnplanned } from "./waiting-unplanned";

const DATE = "2026-12-05";

function unplanned(over: Partial<UnplannedOutboxItem> & { id: string }): UnplannedOutboxItem {
  return {
    kind: "unplanned",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    item: { date: DATE, title: "Cool church thing", stopId: null, place: null },
    ...over,
  };
}

describe("WaitingUnplanned", () => {
  beforeEach(() => {
    outbox.items = [];
    outbox.discard.mockReset().mockResolvedValue(undefined);
    outbox.retry.mockReset().mockResolvedValue(undefined);
    outbox.pruneSeen.mockReset();
  });

  it("a sent item not yet in the server data keeps its title and badge but offers neither Discard nor Try again", () => {
    outbox.items = [unplanned({ id: "s", status: "sent" }), unplanned({ id: "w", item: { date: DATE, title: "Still waiting", stopId: null, place: null } })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    const sent = screen.getByText("Cool church thing").closest("li")!;
    expect(within(sent).getByText("Unplanned")).toBeInTheDocument();
    expect(within(sent).queryByRole("button", { name: "Discard" })).toBeNull();
    expect(within(sent).queryByRole("button", { name: "Try again" })).toBeNull();
    const waiting = screen.getByText("Still waiting").closest("li")!;
    expect(within(waiting).getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });

  it("renders nothing when no item waits for the day", () => {
    outbox.items = [unplanned({ id: "a", item: { date: "2026-12-06", title: "Elsewhere", stopId: null, place: null } })];
    const { container } = render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a waiting item with its title, an Unplanned badge and the Outbox mark, and no link or edit control", () => {
    outbox.items = [unplanned({ id: "a" })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    const row = screen.getByText("Cool church thing").closest("li")!;
    expect(within(row).getByText("Unplanned")).toBeInTheDocument();
    expect(within(row).getByText("In queue")).toBeInTheDocument();
    expect(within(row).queryByRole("link")).toBeNull();
    expect(within(row).getAllByRole("button").map((b) => b.textContent)).toEqual(["Discard"]);
  });

  it("shows when the last try failed", () => {
    outbox.items = [unplanned({ id: "a", error: "No signal", attempts: 1 })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    expect(screen.getByText("Last try: No signal")).toBeInTheDocument();
  });

  it("discards after a confirm", async () => {
    outbox.items = [unplanned({ id: "a" })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(outbox.discard).not.toHaveBeenCalled();
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(outbox.discard).toHaveBeenCalledWith("a"));
  });

  it("does not discard when the confirm is cancelled", async () => {
    outbox.items = [unplanned({ id: "a" })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /cancel|keep/i }));
    expect(outbox.discard).not.toHaveBeenCalled();
  });

  it("a failed item shows its error and Try again", async () => {
    outbox.items = [unplanned({ id: "a", status: "failed", error: "That day isn’t part of this Trip." })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    expect(screen.getByText("That day isn’t part of this Trip.")).toBeInTheDocument();
    expect(screen.getByText("Couldn't send")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(outbox.retry).toHaveBeenCalledWith("a");
  });

  it("a sent item the server has not shown yet still appears", () => {
    outbox.items = [unplanned({ id: "a", status: "sent" })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    expect(screen.getByText("Cool church thing")).toBeInTheDocument();
  });

  it("hides an item the server shows, and tells the Outbox which ids it has seen", () => {
    outbox.items = [unplanned({ id: "a", status: "sent" }), unplanned({ id: "b", item: { date: DATE, title: "Still waiting", stopId: null, place: null } })];
    render(<WaitingUnplanned date={DATE} serverItemIds={["a", "x"]} />);
    expect(screen.queryByText("Cool church thing")).toBeNull();
    expect(screen.getByText("Still waiting")).toBeInTheDocument();
    expect(outbox.pruneSeen).toHaveBeenCalledWith(["a", "x"]);
  });

  it("draws the row as a plan row, not a box, with a semibold title", () => {
    outbox.items = [unplanned({ id: "a" })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    const row = screen.getByText("Cool church thing").closest("li")!;
    expect(row).toHaveAttribute("data-waiting-unplanned");
    for (const cls of ["border-2", "bg-card", "rounded-md"]) expect(row).not.toHaveClass(cls);
    const title = screen.getByText("Cool church thing");
    expect(title).toHaveClass("text-body", "font-semibold", "break-words");
    expect(title).not.toHaveClass("font-display");
  });

  it("holds the badge, Outbox mark and Discard on one line, with Try again and the reason beneath a failure", () => {
    outbox.items = [unplanned({ id: "a", status: "failed", error: "Nope" })];
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    const line = screen.getByText("Unplanned").parentElement!;
    expect(within(line).getByText("Couldn't send")).toBeInTheDocument();
    expect(within(line).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(within(line).getByRole("button", { name: "Discard" })).toBeInTheDocument();
    expect(within(line).queryByText("Nope")).toBeNull();
    expect(screen.getByText("Nope")).toBeInTheDocument();
  });

  it("labels the list Any time only when asked and something waits", () => {
    outbox.items = [unplanned({ id: "a" })];
    const { unmount } = render(<WaitingUnplanned date={DATE} serverItemIds={[]} anyTimeLabel />);
    expect(screen.getByText("Any time")).toBeInTheDocument();
    unmount();
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    expect(screen.queryByText("Any time")).toBeNull();
  });

  it("shows no Any time label when nothing waits", () => {
    const { container } = render(<WaitingUnplanned date={DATE} serverItemIds={[]} anyTimeLabel />);
    expect(container).toBeEmptyDOMElement();
  });

  it("every waiting row carries the plan's top rule and the first one has none when under the Any time label", () => {
    outbox.items = [unplanned({ id: "a" }), unplanned({ id: "b", item: { date: DATE, title: "Second", stopId: null, place: null } })];
    const { unmount } = render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    for (const row of document.querySelectorAll("[data-waiting-unplanned]")) expect(row).toHaveClass("border-t-2", "border-dotted", "border-border-soft", "py-2.5");
    unmount();
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} anyTimeLabel />);
    const wrapper = screen.getByText("Any time").parentElement!;
    expect(wrapper).toHaveClass("border-t-2", "border-dotted", "border-border-soft", "pt-2.5");
    const [first, second] = [...document.querySelectorAll("[data-waiting-unplanned]")];
    expect(first).toHaveClass("border-t-0");
    expect(second).not.toHaveClass("border-t-0");
  });

  it("puts the title in the column right of the time gutter and the empty icon slot, as the Timeline does", () => {
    outbox.items = [unplanned({ id: "a" })];
    const { unmount } = render(<WaitingUnplanned date={DATE} serverItemIds={[]} />);
    let row = document.querySelector("[data-waiting-unplanned]")!;
    expect(row.children[0]).toHaveClass("w-11");
    expect(row.children[1]).toHaveClass("size-7");
    expect(row.children[2]).toContainElement(screen.getByText("Cool church thing"));
    unmount();
    render(<WaitingUnplanned date={DATE} serverItemIds={[]} large anyTimeLabel />);
    row = document.querySelector("[data-waiting-unplanned]")!;
    expect(row.children[0]).toHaveClass("w-[46px]");
    expect(row.children[1]).toHaveClass("size-10");
    expect(row).toHaveClass("py-3");
    expect(screen.getByText("Any time").parentElement).not.toHaveClass("border-dotted");
  });
});
