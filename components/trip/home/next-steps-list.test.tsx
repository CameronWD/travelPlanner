import type { Route } from "next";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { updateReminder } = vi.hoisted(() => ({ updateReminder: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock("@/server/actions/reminders", () => ({ updateReminder }));
const { markFlagFine } = vi.hoisted(() => ({ markFlagFine: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock("@/server/actions/flag-dismissals", () => ({ markFlagFine, unmarkFlagFine: vi.fn() }));
vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));
import { toast } from "@/components/ui/use-toast";
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
import { recordUsageAction } from "@/lib/usage/client";

import { NextStepsList } from "./next-steps-list";
import { groupHomeSteps, type HomeNextSteps, type HomeStepRow } from "@/lib/home-next-steps";

// A distinct rank per row unless a test shares one, so nothing groups by accident.
let nextRank = 100;
const row = (id: string, extra: Partial<HomeStepRow> = {}): HomeStepRow => ({
  id,
  kind: "flag",
  title: `Step ${id}`,
  href: `/trips/t/plan#${id}` as Route,
  tone: "sun",
  icon: "circle-alert",
  rank: nextRank++,
  ...extra,
});
const reminder = (id: string, rank?: number): HomeStepRow =>
  row(`reminder-${id}`, { kind: "reminder", title: `Remind ${id}`, subtitle: "Due Tue 1 Dec", reminderId: id, tone: "coral", icon: "bell", ...(rank != null ? { rank } : {}) });

const steps = (all: HomeStepRow[], more: HomeStepRow[] = []): HomeNextSteps => ({ rows: groupHomeSteps(all), all, total: all.length, more });

const named = (n: number) => new RegExp(`^Next steps\\s*, ${n}$`);
const heading = () => screen.getByRole("heading", { level: 2, name: /^Next steps/ });

describe("NextStepsList", () => {
  it("heads the list Next steps with a badge of the total", () => {
    const all = ["a", "b", "c", "d", "e", "f", "g"].map((id) => row(id));
    render(<NextStepsList tripId="t-badge" steps={steps(all)} />);
    expect(heading()).toHaveAccessibleName(named(7));
    expect(screen.getByTestId("next-steps")).toHaveTextContent("7");
  });

  it("shows five rows at most, each a link", () => {
    const all = ["a", "b", "c", "d", "e", "f", "g"].map((id) => row(id));
    render(<NextStepsList tripId="t-five" steps={steps(all)} />);
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(within(list).getByRole("link", { name: /Step a/ })).toHaveAttribute("href", "/trips/t/plan#a");
  });

  it("a grouped row opens a Dialog of its members, titled with the row's title", async () => {
    const members = ["x", "y", "z"].map((id) => row(`book-${id}`, { kind: "book-overdue", title: `Book ${id}`, rank: 1 }));
    render(<NextStepsList tripId="t-group" steps={steps(members)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Book 3 overdue things/ }));
    const dialog = screen.getByRole("dialog", { name: "Book 3 overdue things" });
    expect(within(dialog).getAllByRole("link").map((l) => l.textContent)).toEqual(["Book x", "Book y", "Book z"]);
  });

  it("a things to tidy up row's Dialog offers This is fine on a row that can be Marked fine, and on no other", async () => {
    const fine = { flagId: "short-stay-s1", fingerprint: "nights:1", message: "Only 1 night in Lisbon." };
    const members = [
      row("short-stay-s1", { title: "Only 1 night in Lisbon.", tone: "stone", rank: 5.9, fine }),
      row("backtrack-s2", { title: "Porto looks like a detour back.", tone: "stone", rank: 5.9 }),
      row("nudge-packing", { kind: "nudge", title: "Start a packing list", rank: 5.5 }),
    ];
    render(<NextStepsList tripId="t-tidy" steps={steps(members)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /3 things to tidy up/ }));
    const dialog = screen.getByRole("dialog", { name: "3 things to tidy up" });
    expect(within(dialog).getAllByRole("button", { name: /^This is fine/ })).toHaveLength(1);
    await userEvent.setup().click(within(dialog).getByRole("button", { name: "This is fine: Only 1 night in Lisbon." }));
    expect(markFlagFine).toHaveBeenCalledWith("t-tidy", "short-stay-s1", "nights:1");
  });

  it("See all opens a Dialog titled Next steps listing everything", async () => {
    const all = ["a", "b", "c", "d", "e", "f", "g"].map((id) => row(id));
    render(<NextStepsList tripId="t-all" steps={steps(all)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "See all" }));
    const dialog = screen.getByRole("dialog", { name: "Next steps" });
    expect(within(dialog).getAllByRole("link")).toHaveLength(7);
  });

  it("offers See all when the only Flags are behind it", async () => {
    const info = row("missing-connection-a-b", { title: "No way to get from A to B", tone: "stone" });
    render(<NextStepsList tripId="t-more-only" steps={{ rows: [], all: [], total: 0, more: [info] }} />);
    expect(screen.getByTestId("next-steps")).toBeInTheDocument();
    expect(screen.getByText("Nothing to sort out right now.")).toBeInTheDocument();
    expect(screen.getByTestId("next-steps")).not.toHaveTextContent(/\d/);
    await userEvent.setup().click(screen.getByRole("button", { name: "See all" }));
    const dialog = screen.getByRole("dialog", { name: "Next steps" });
    expect(within(dialog).getByRole("heading", { level: 3, name: "Also flagged" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /No way to get from A to B/ })).toBeInTheDocument();
  });

  it("lists the road rows first, then Also flagged", async () => {
    render(<NextStepsList tripId="t-more-order" steps={steps([row("a", { title: "Road row" })], [row("m", { title: "Behind row", tone: "stone" })])} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "See all" }));
    const dialog = screen.getByRole("dialog", { name: "Next steps" });
    expect(within(dialog).getAllByRole("link").map((l) => l.textContent)).toEqual([expect.stringContaining("Road row"), expect.stringContaining("Behind row")]);
    const heading3 = within(dialog).getByRole("heading", { level: 3, name: "Also flagged" });
    expect(within(dialog).getByRole("link", { name: /Road row/ }).compareDocumentPosition(heading3) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows This is fine on a Flag behind See all", async () => {
    const fine = { flagId: "short-stay-s1", fingerprint: "nights:1", message: "Only 1 night in Lisbon." };
    render(<NextStepsList tripId="t-more-fine" steps={steps([], [row("short-stay-s1", { title: "Only 1 night in Lisbon.", tone: "stone", fine })])} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "See all" }));
    await userEvent.setup().click(within(screen.getByRole("dialog")).getByRole("button", { name: "This is fine: Only 1 night in Lisbon." }));
    expect(markFlagFine).toHaveBeenCalledWith("t-more-fine", "short-stay-s1", "nights:1");
  });

  it("treats a saved copy with no more field as nothing behind See all", () => {
    const saved = { rows: [row("a")], all: [row("a")], total: 1 } as unknown as HomeNextSteps;
    render(<NextStepsList tripId="t-saved" steps={saved} />);
    expect(screen.getByTestId("next-steps")).toHaveTextContent("Step a");
    expect(screen.queryByRole("button", { name: "See all" })).toBeNull();
  });

  it("keeps the review line under the card when only Flags behind See all are there", () => {
    render(<NextStepsList tripId="t-more-review" steps={steps([], [row("m")])} reviewLine={<p>Review line</p>} />);
    expect(screen.getByTestId("next-steps")).toHaveTextContent("Review line");
  });

  it("has no See all when every step is already a row", () => {
    render(<NextStepsList tripId="t-noall" steps={steps([row("a"), row("b")])} />);
    expect(screen.queryByRole("button", { name: "See all" })).toBeNull();
  });

  it("has no See all when everything is reachable through a group's Dialog", () => {
    const members = ["x", "y", "z"].map((id) => row(`book-${id}`, { kind: "book", rank: 4 }));
    render(<NextStepsList tripId="t-noall-group" steps={steps([row("a"), ...members])} />);
    expect(screen.getByRole("button", { name: /Book 3 things/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "See all" })).toBeNull();
  });

  it("Got it on a Reminder lowers the badge, and Undo puts it back", async () => {
    vi.mocked(recordUsageAction).mockClear();
    const all = [reminder("r1"), row("a")];
    render(<NextStepsList tripId="t-gotit" steps={steps(all)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /^Got it/ }));
    expect(updateReminder).toHaveBeenCalledWith("r1", { dismissed: true });
    expect(recordUsageAction).toHaveBeenCalledWith("reminder-got-it");
    expect(screen.queryByRole("link", { name: /Remind r1/ })).toBeNull();
    expect(heading()).toHaveAccessibleName(named(1));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Dismissed", description: "Remind r1" })));
    const undo = (vi.mocked(toast).mock.calls.at(-1)![0].action as React.ReactElement<{ onClick: () => void }>).props.onClick;
    undo();
    await waitFor(() => expect(updateReminder).toHaveBeenCalledWith("r1", { dismissed: false }));
    expect(await screen.findByRole("link", { name: /Remind r1/ })).toBeInTheDocument();
    expect(heading()).toHaveAccessibleName(named(2));
  });

  it("does not count a dismissed Reminder twice once the server's list has dropped it", async () => {
    const all = [reminder("r2"), row("a")];
    const { rerender } = render(<NextStepsList tripId="t-refresh" steps={steps(all)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /^Got it/ }));
    rerender(<NextStepsList tripId="t-refresh" steps={steps([row("a")])} />);
    expect(heading()).toHaveAccessibleName(named(1));
  });

  it("keeps two mounted copies for one trip in step (the phone and desktop trees)", async () => {
    const all = [reminder("r3"), row("a")];
    render(
      <>
        <div data-testid="phone"><NextStepsList tripId="t-two" steps={steps(all)} /></div>
        <div data-testid="desktop"><NextStepsList tripId="t-two" steps={steps(all)} /></div>
      </>,
    );
    const phone = screen.getByTestId("phone");
    const desktop = screen.getByTestId("desktop");
    expect(within(phone).getByRole("heading", { level: 2 }).id).not.toBe(within(desktop).getByRole("heading", { level: 2 }).id);
    await userEvent.setup().click(within(phone).getByRole("button", { name: /^Got it/ }));
    expect(within(phone).getByRole("heading", { level: 2 })).toHaveAccessibleName(named(1));
    expect(within(desktop).getByRole("heading", { level: 2 })).toHaveAccessibleName(named(1));
    expect(within(desktop).queryByRole("link", { name: /Remind r3/ })).toBeNull();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Remind r3" })));
    const undo = (vi.mocked(toast).mock.calls.at(-1)![0].action as React.ReactElement<{ onClick: () => void }>).props.onClick;
    undo();
    expect(await within(desktop).findByRole("link", { name: /Remind r3/ })).toBeInTheDocument();
    expect(within(phone).getByRole("heading", { level: 2 })).toHaveAccessibleName(named(2));
    expect(within(desktop).getByRole("heading", { level: 2 })).toHaveAccessibleName(named(2));
  });

  it("offers Got it on a Reminder inside a group of Reminders", async () => {
    const members = [reminder("g1", 3), reminder("g2", 3), reminder("g3", 3)];
    render(<NextStepsList tripId="t-rgroup" steps={steps(members)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /3 Reminders/ }));
    const dialog = screen.getByRole("dialog", { name: "3 Reminders" });
    expect(within(dialog).getAllByRole("button", { name: /^Got it/ })).toHaveLength(3);
  });

  it("recounts a group once a member is dismissed, and refills the rows from the rest", async () => {
    updateReminder.mockReturnValueOnce(new Promise(() => {}));
    const members = ["h1", "h2", "h3", "h4"].map((id) => reminder(id, 3));
    const rest = ["a", "b", "c", "d", "e"].map((id) => row(id));
    render(<NextStepsList tripId="t-recount" steps={steps([...members, ...rest])} />);
    expect(screen.queryByRole("link", { name: /Step e/ })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /4 Reminders/ }));
    await user.click(within(screen.getByRole("dialog", { name: "4 Reminders" })).getAllByRole("button", { name: /^Got it/ })[0]);
    const recounted = screen.getByRole("dialog", { name: "3 Reminders" });
    expect(within(recounted).getAllByRole("button", { name: /^Got it/ })).toHaveLength(3);
    await user.click(within(recounted).getAllByRole("button", { name: /^Got it/ })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: /Reminders/ })).toBeNull();
    const list = screen.getAllByRole("list")[0];
    expect(within(list).getByRole("link", { name: /Remind h3/ })).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: /Remind h4/ })).toBeInTheDocument();
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  });

  it("forgets a dismissal once the server has caught up, so a Reminder brought back elsewhere shows again", async () => {
    const all = [reminder("p1"), row("a")];
    const { rerender } = render(<NextStepsList tripId="t-prune" steps={steps(all)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /^Got it/ }));
    expect(screen.queryByRole("link", { name: /Remind p1/ })).toBeNull();
    rerender(<NextStepsList tripId="t-prune" steps={steps([all[1]])} />);
    expect(heading()).toHaveAccessibleName(named(1));
    rerender(<NextStepsList tripId="t-prune" steps={steps(all)} />);
    expect(screen.getByRole("link", { name: /Remind p1/ })).toBeInTheDocument();
    expect(heading()).toHaveAccessibleName(named(2));
  });

  it("says there is nothing to sort out once the last thing is dismissed, rather than leaving an empty cell", async () => {
    updateReminder.mockReturnValueOnce(new Promise(() => {}));
    render(<NextStepsList tripId="t-last" steps={steps([reminder("l1")])} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /^Got it/ }));
    const card = screen.getByTestId("next-steps");
    expect(card).toHaveTextContent("Nothing to sort out right now.");
    expect(within(card).queryByRole("list")).toBeNull();
    expect(heading()).toHaveAccessibleName("Next steps");
  });

  it("renders nothing when there is nothing to do", () => {
    const { container } = render(<NextStepsList tripId="t-empty" steps={steps([])} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the Review line under the rows, outside the count", () => {
    render(<NextStepsList tripId="t-review" steps={steps([row("a")])} reviewLine={<a href="/r">2 open from the 18 Oct review</a>} />);
    const review = screen.getByRole("link", { name: "2 open from the 18 Oct review" });
    expect(screen.getByRole("list").compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("list").contains(review)).toBe(false);
    expect(heading()).toHaveAccessibleName(named(1));
  });

  it("with nothing to do but a Review line, renders the line bare, with no heading", () => {
    const { container } = render(<NextStepsList tripId="t-review-only" steps={steps([])} reviewLine={<a href="/r">Review running</a>} />);
    expect(container.firstElementChild).toBe(screen.getByRole("link", { name: "Review running" }));
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("folds a Reminder's notes under its row, outside the link", async () => {
    render(<NextStepsList tripId="t-notes" steps={steps([{ ...reminder("n1"), notes: "Door code 4411" }])} />);
    expect(screen.getByText("Door code 4411")).not.toBeVisible();
    expect(screen.getByRole("link", { name: /Remind n1/ })).not.toContainElement(screen.getByText("Notes"));
  });
});

describe("NextStepsList: a row to a day (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    render(<NextStepsList tripId="t-day" steps={steps([row("d", { href: "/trips/t/day/2026-12-08" as Route })])} />);
    const link = screen.getByRole("link", { name: /Step d/ });
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});
