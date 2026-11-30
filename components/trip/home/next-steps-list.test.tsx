import type { Route } from "next";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { updateReminder } = vi.hoisted(() => ({ updateReminder: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock("@/server/actions/reminders", () => ({ updateReminder }));
vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));
import { toast } from "@/components/ui/use-toast";
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
import { recordUsageAction } from "@/lib/usage/client";

import { NextStepsList } from "./next-steps-list";
import type { HomeNextSteps, HomeStepRow } from "@/lib/home-next-steps";

const row = (id: string, extra: Partial<HomeStepRow> = {}): HomeStepRow => ({
  id,
  kind: "flag",
  title: `Step ${id}`,
  href: `/trips/t/plan#${id}` as Route,
  tone: "sun",
  icon: "circle-alert",
  ...extra,
});
const reminder = (id: string): HomeStepRow =>
  row(`reminder-${id}`, { kind: "reminder", title: `Remind ${id}`, subtitle: "Due Tue 1 Dec", reminderId: id, tone: "coral", icon: "bell" });

const steps = (rows: HomeStepRow[], all: HomeStepRow[] = rows): HomeNextSteps => ({ rows, all, total: all.length });

const named = (n: number) => new RegExp(`^Next steps\\s*, ${n}$`);
const heading = () => screen.getByRole("heading", { level: 2, name: /^Next steps/ });

describe("NextStepsList", () => {
  it("heads the list Next steps with a badge of the total", () => {
    const all = ["a", "b", "c", "d", "e", "f", "g"].map((id) => row(id));
    render(<NextStepsList tripId="t-badge" steps={steps(all.slice(0, 5), all)} />);
    expect(heading()).toHaveAccessibleName(named(7));
    expect(screen.getByTestId("next-steps")).toHaveTextContent("7");
  });

  it("shows five rows at most, each a link", () => {
    const all = ["a", "b", "c", "d", "e", "f", "g"].map((id) => row(id));
    render(<NextStepsList tripId="t-five" steps={steps(all, all)} />);
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(within(list).getByRole("link", { name: /Step a/ })).toHaveAttribute("href", "/trips/t/plan#a");
  });

  it("a grouped row opens a Dialog of its members, titled with the row's title", async () => {
    const members = ["x", "y", "z"].map((id) => row(`book-${id}`, { kind: "book-overdue", title: `Book ${id}` }));
    const group = row("group-book-x", { kind: "book-overdue", title: "Book 3 things", href: null, members });
    render(<NextStepsList tripId="t-group" steps={steps([group], members)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Book 3 things/ }));
    const dialog = screen.getByRole("dialog", { name: "Book 3 things" });
    expect(within(dialog).getAllByRole("link").map((l) => l.textContent)).toEqual(["Book x", "Book y", "Book z"]);
  });

  it("See all opens a Dialog titled Next steps listing everything", async () => {
    const all = ["a", "b", "c", "d", "e", "f", "g"].map((id) => row(id));
    render(<NextStepsList tripId="t-all" steps={steps(all.slice(0, 5), all)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "See all" }));
    const dialog = screen.getByRole("dialog", { name: "Next steps" });
    expect(within(dialog).getAllByRole("link")).toHaveLength(7);
  });

  it("has no See all when every step is already a row", () => {
    render(<NextStepsList tripId="t-noall" steps={steps([row("a"), row("b")])} />);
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
    const members = [reminder("g1"), reminder("g2"), reminder("g3")];
    const group = row("group-reminder-g1", { kind: "reminder", title: "3 Reminders", href: null, tone: "coral", icon: "bell", members });
    render(<NextStepsList tripId="t-rgroup" steps={steps([group], members)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /3 Reminders/ }));
    const dialog = screen.getByRole("dialog", { name: "3 Reminders" });
    expect(within(dialog).getAllByRole("button", { name: /^Got it/ })).toHaveLength(3);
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

  it("with nothing to do but a Review line, shows the line with no rows and no count", () => {
    render(<NextStepsList tripId="t-review-only" steps={steps([])} reviewLine={<a href="/r">Review running</a>} />);
    expect(screen.getByRole("link", { name: "Review running" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
    expect(heading()).toHaveAccessibleName("Next steps");
  });

  it("folds a Reminder's notes under its row, outside the link", async () => {
    render(<NextStepsList tripId="t-notes" steps={steps([{ ...reminder("n1"), notes: "Door code 4411" }])} />);
    expect(screen.getByText("Door code 4411")).not.toBeVisible();
    expect(screen.getByRole("link", { name: /Remind n1/ })).not.toContainElement(screen.getByText("Notes"));
  });
});
