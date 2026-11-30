import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Route } from "next";
import { TravellersSheet } from "./travellers-sheet";

const MEMBERS = [
  {
    id: "u1",
    name: "Alice Ng",
    image: null,
    travellerDetails: { mobile: "0400 111 222", emergencyName: "Mum", emergencyPhone: "0400 333 444", bankDetails: "BSB 000-000" } as never,
  },
  { id: "u2", name: "Bob Ray", image: null, travellerDetails: null },
];

describe("TravellersSheet", () => {
  it("opens from the avatars button and lists each Traveller's contacts", async () => {
    render(
      <TravellersSheet members={MEMBERS} settingsHref={"/trips/t/settings#travellers" as Route} label="Travellers (2)">
        <span>avatars</span>
      </TravellersSheet>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Travellers (2)" }));
    const dialog = screen.getByRole("dialog", { name: "Travellers" });
    expect(within(dialog).getByText("Alice Ng")).toBeInTheDocument();
    expect(within(dialog).getByText("0400 111 222")).toBeInTheDocument();
    expect(within(dialog).getByText("Emergency: Mum 0400 333 444")).toBeInTheDocument();
    expect(within(dialog).getByText("Bob Ray")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Not added yet")).toHaveLength(1);
    expect(within(dialog).getByText("Emergency: Not added yet")).toBeInTheDocument();
    expect(dialog.textContent).not.toContain("BSB");
    expect(within(dialog).queryByRole("link", { name: /^0400/ })).toBeNull();
    expect(within(dialog).getByRole("link", { name: "Manage in Settings" })).toHaveAttribute("href", "/trips/t/settings#travellers");
  });
});
