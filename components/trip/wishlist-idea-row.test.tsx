import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/votes", () => ({
  setVote: vi.fn().mockResolvedValue({ success: true }),
  clearVote: vi.fn().mockResolvedValue({ success: true }),
}));

import { WishlistIdeaRow } from "./wishlist-idea-row";
import type { ItemCardItem } from "./item-card";

const IDEA: ItemCardItem = { id: "i1", title: "Louvre", category: "SIGHTSEEING", bookingStateSet: false, endAddress: null };

describe("WishlistIdeaRow", () => {
  it("shows the title, what it is near and the vote", () => {
    render(<WishlistIdeaRow tripId="t1" idea={IDEA} nearLabel="Near Paris" votes={[]} currentUserId="u1" onOpen={() => {}} />);
    expect(screen.getByText("Louvre")).toBeInTheDocument();
    expect(screen.getByText("Near Paris")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /keen/i })).toBeInTheDocument();
  });

  it("leaves out the near line when there is none", () => {
    render(<WishlistIdeaRow tripId="t1" idea={IDEA} nearLabel={null} votes={[]} currentUserId="u1" onOpen={() => {}} />);
    expect(screen.queryByText(/Near/)).not.toBeInTheDocument();
  });

  it("tapping the row opens the idea; tapping the vote does not", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<WishlistIdeaRow tripId="t1" idea={IDEA} nearLabel={null} votes={[]} currentUserId="u1" onOpen={onOpen} />);
    await user.click(screen.getByRole("radio", { name: /keen/i }));
    expect(onOpen).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Open Louvre" }));
    expect(onOpen).toHaveBeenCalledWith(IDEA);
  });
});
