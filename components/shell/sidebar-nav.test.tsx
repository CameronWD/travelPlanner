import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const mockUsePathname = vi.fn(() => "/trips");
vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => new URLSearchParams(),
}));

import { COUNT_CLASS, SidebarNav } from "./sidebar-nav";
import { ShellUserProvider, type ShellUser } from "@/components/shell/shell-user";
import { EMPTY_ADMIN_QUEUE } from "@/lib/admin-queue";

const mainNav = () => screen.getByRole("navigation", { name: "Main" });
const tripsRow = () => within(mainNav()).getAllByRole("link").find((a) => a.getAttribute("href") === "/trips")!;

describe("SidebarNav", () => {
  it("shows the Trips row count", () => {
    render(<SidebarNav tripId={null} tripCount={4} />);
    expect(within(tripsRow()).getByText("4")).toBeInTheDocument();
  });

  it("hides the count at 0 trips", () => {
    render(<SidebarNav tripId={null} tripCount={0} />);
    expect(within(tripsRow()).queryByText("0")).toBeNull();
  });

  // Task 10 extra requirement (a): usePathname() returns the slug URL (ADR
  // 0064) once the shell's trip list knows one — the sidebar's rows must be
  // built from that same slug (useTripSlug) so aria-current still lands.
  it("lights Plan on the slug URL, not just the id one", () => {
    const shell: ShellUser = {
      user: { id: "u1", name: "Cam", email: "c@x", image: null },
      isAdmin: false,
      adminQueue: EMPTY_ADMIN_QUEUE,
      trips: [{ id: "t1", slug: "christmas-in-europe-2026", name: "Christmas in Europe", statusLine: "" }],
      lastTrip: null,
    };
    mockUsePathname.mockReturnValue("/trips/christmas-in-europe-2026/plan");
    render(
      <ShellUserProvider value={shell}>
        <SidebarNav tripId="t1" />
      </ShellUserProvider>,
    );
    const plan = screen.getByRole("link", { name: "Plan" });
    expect(plan).toHaveAttribute("href", "/trips/christmas-in-europe-2026/plan");
    expect(plan).toHaveAttribute("aria-current", "page");
    expect(plan.className.split(/\s+/)).toContain("text-on-accent");
    expect(screen.getByRole("link", { name: "Money" }).className.split(/\s+/)).not.toContain("text-on-accent");
  });

  it("shows the Money count beside Money", () => {
    mockUsePathname.mockReturnValue("/trips/t1/budget");
    render(<SidebarNav tripId="t1" counts={{ Money: 6 }} />);
    const money = screen.getByRole("link", { name: /Money/ });
    expect(money).toHaveTextContent("6");
    expect(within(money).getByText("6")).toHaveClass(COUNT_CLASS);
  });

  it("shows the Plan and Wishlist counts beside their rows, and no count at 0", () => {
    mockUsePathname.mockReturnValue("/trips/t1/plan");
    render(<SidebarNav tripId="t1" counts={{ Plan: 3, Wishlist: 0, Money: 0 }} />);
    expect(within(screen.getByRole("link", { name: /Plan/ })).getByText("3")).toHaveClass(COUNT_CLASS);
    expect(screen.getByRole("link", { name: /Wishlist/ })).toHaveTextContent(/^Wishlist$/);
    expect(screen.getByRole("link", { name: /Money/ })).toHaveTextContent(/^Money$/);
  });

  it("shows the Journal and Snacks counts beside their rows, and no count at 0", () => {
    mockUsePathname.mockReturnValue("/trips/t1/plan");
    const { rerender } = render(<SidebarNav tripId="t1" counts={{ Journal: 3, Snacks: 2 }} />);
    expect(within(screen.getByRole("link", { name: /Journal/ })).getByText("3")).toHaveClass(COUNT_CLASS);
    expect(within(screen.getByRole("link", { name: /Snacks/ })).getByText("2")).toHaveClass(COUNT_CLASS);
    rerender(<SidebarNav tripId="t1" counts={{ Journal: 0, Snacks: 0 }} />);
    expect(screen.getByRole("link", { name: /Journal/ })).toHaveTextContent(/^Journal$/);
    expect(screen.getByRole("link", { name: /Snacks/ })).toHaveTextContent(/^Snacks$/);
  });
});
