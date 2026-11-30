import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("./item-card", () => ({
  ItemCard: ({ item, bare, onEdit, onDelete, onSchedule }: {
    item: { id: string; title: string };
    bare?: boolean;
    onEdit(i: unknown): void;
    onDelete(id: string): void;
    onSchedule(i: unknown): void;
  }) => (
    <div data-testid="card" data-bare={String(!!bare)}>
      <button onClick={() => onSchedule(item)}>Schedule this</button>
      <button onClick={() => onEdit(item)}>Edit</button>
      <button onClick={() => onDelete(item.id)}>Delete</button>
    </div>
  ),
}));

import { WishlistIdeaSheet } from "./wishlist-idea-sheet";
import type { ItemCardItem } from "./item-card";

const IDEA: ItemCardItem = { id: "i1", title: "Louvre", category: "SIGHTSEEING", bookingStateSet: false, endAddress: null };

function setup(idea: ItemCardItem | null = IDEA) {
  const h = { onClose: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onSchedule: vi.fn() };
  render(<WishlistIdeaSheet tripId="t1" idea={idea} notes={[]} votes={[]} placed={false} forkId={null} {...h} />);
  return h;
}

describe("WishlistIdeaSheet", () => {
  it("renders nothing without an idea", () => {
    setup(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is a dialog named for the idea", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Louvre" })).toBeInTheDocument();
  });

  it("shows the idea's card bare, so its title is said once", () => {
    setup();
    expect(screen.getByTestId("card")).toHaveAttribute("data-bare", "true");
  });

  it("Schedule this, Edit and Delete close the sheet and hand the idea on", async () => {
    const user = userEvent.setup();
    const h = setup();
    await user.click(screen.getByRole("button", { name: "Schedule this" }));
    expect(h.onSchedule).toHaveBeenCalledWith(IDEA);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(h.onEdit).toHaveBeenCalledWith(IDEA);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(h.onDelete).toHaveBeenCalledWith("i1");
    expect(h.onClose).toHaveBeenCalledTimes(3);
  });
});
