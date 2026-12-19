import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMatchMedia } from "@/test/setup";

vi.mock("./item-form-dialog", () => ({
  ItemFormDialog: ({ open, defaultUnscheduled }: { open: boolean; defaultUnscheduled?: boolean }) =>
    open ? <div role="dialog" aria-label="Idea form" data-unscheduled={String(defaultUnscheduled)} /> : null,
}));
vi.mock("./add-from-globe-dialog", () => ({
  AddFromGlobeDialog: ({ open, filterToIds, onShowAll }: { open: boolean; filterToIds?: string[]; onShowAll?: () => void }) =>
    open ? (
      <div role="dialog" aria-label="Add from Globe" data-filter={filterToIds?.join(",")}>
        <button type="button" onClick={onShowAll}>Show all</button>
      </div>
    ) : null,
}));

import { WishlistAddMenu } from "./wishlist-add-menu";

const baseProps = {
  tripId: "t1",
  stops: [
    { id: "s1", name: "Paris" },
    { id: "s2", name: "Lyon" },
  ],
  tripStartDate: "2026-07-01",
  homeCurrency: "USD",
  hasGlobe: true,
  globeMarkers: [],
  addedMarkerIds: [],
};

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Add an idea" }));
}

describe("WishlistAddMenu", () => {
  beforeEach(() => setMatchMedia(true));

  it('the trigger is one button named "Add an idea"', async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await openMenu(user);
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Type it in", "From your Globe"]);
  });

  it("the Globe choice says how many places are on this route and opens the Globe filtered to them", async () => {
    const user = userEvent.setup();
    const m = (id: string) => ({ id, title: id, category: "SIGHTSEEING", note: null, link: null, timing: null, lat: 1, lng: 1, city: null, country: null, countryCode: null });
    render(<WishlistAddMenu {...baseProps} suggestedMarkers={[m("m1"), m("m2")]} />);
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "From your Globe · 2 on this route" }));
    const dialog = screen.getByRole("dialog", { name: "Add from Globe" });
    expect(dialog).toHaveAttribute("data-filter", "m1,m2");
    await user.click(within(dialog).getByRole("button", { name: "Show all" }));
    expect(screen.getByRole("dialog", { name: "Add from Globe" })).not.toHaveAttribute("data-filter");
  });

  it("with no suggestions the Globe choice is plain and unfiltered", async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} suggestedMarkers={[]} />);
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "From your Globe" }));
    expect(screen.getByRole("dialog", { name: "Add from Globe" })).not.toHaveAttribute("data-filter");
  });

  it("no Globe entry without a Globe", async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} hasGlobe={false} />);
    await openMenu(user);
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Type it in"]);
  });

  it("Type it in opens the idea form", async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} />);
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Type it in" }));
    expect(screen.getByRole("dialog", { name: "Idea form" })).toHaveAttribute("data-unscheduled", "true");
  });

  it("From your Globe opens the Globe picker", async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} />);
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "From your Globe" }));
    expect(screen.getByRole("dialog", { name: "Add from Globe" })).toBeInTheDocument();
  });
});

describe("WishlistAddMenu on a phone", () => {
  beforeEach(() => setMatchMedia(false));

  it("the round trigger is named Add an idea and opens a bottom sheet with the same choices", async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} variant="round" />);
    await user.click(screen.getByRole("button", { name: "Add an idea" }));
    const group = await screen.findByRole("group", { name: "How to add it" });
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
    expect(Array.from(group.querySelectorAll("button")).map((b) => b.textContent)).toEqual([
      "Type it in",
      "From your Globe",
    ]);
  });

  it("choosing Type it in closes the sheet and opens the idea form", async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} variant="round" />);
    await user.click(screen.getByRole("button", { name: "Add an idea" }));
    await user.click(await screen.findByRole("button", { name: "Type it in" }));
    expect(screen.getByRole("dialog", { name: "Idea form" })).toHaveAttribute("data-unscheduled", "true");
    expect(screen.queryByRole("group", { name: "How to add it" })).not.toBeInTheDocument();
  });

  it("on a phone the Globe row carries the route count too", async () => {
    const user = userEvent.setup();
    const m = { id: "m1", title: "m1", category: "SIGHTSEEING", note: null, link: null, timing: null, lat: 1, lng: 1, city: null, country: null, countryCode: null };
    render(<WishlistAddMenu {...baseProps} variant="round" suggestedMarkers={[m]} />);
    await user.click(screen.getByRole("button", { name: "Add an idea" }));
    await user.click(await screen.findByRole("button", { name: "From your Globe · 1 on this route" }));
    expect(screen.getByRole("dialog", { name: "Add from Globe" })).toHaveAttribute("data-filter", "m1");
  });

  it("leaves out the Globe choice without a Globe", async () => {
    const user = userEvent.setup();
    render(<WishlistAddMenu {...baseProps} variant="round" hasGlobe={false} />);
    await user.click(screen.getByRole("button", { name: "Add an idea" }));
    await screen.findByRole("group", { name: "How to add it" });
    expect(screen.queryByRole("button", { name: "From your Globe" })).not.toBeInTheDocument();
  });
});
