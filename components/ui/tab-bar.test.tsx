import type { Route } from "next";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

const mockUsePathname = vi.fn(() => "/trips/t1");
vi.mock("next/navigation", () => ({ usePathname: () => mockUsePathname(), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    href,
    children,
    onNavigate,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- stripped so it never reaches the DOM
    transitionTypes: _t,
    prefetch,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    prefetch?: boolean | "auto" | null;
    children?: React.ReactNode;
    onNavigate?: (e: { preventDefault: () => void }) => void;
    transitionTypes?: unknown;
  }) => (
    <a href={href} data-prefetch={prefetch === undefined ? undefined : String(prefetch)} onClick={(e) => { e.preventDefault(); onNavigate?.({ preventDefault() {} }); }} {...rest}>{children}</a>
  ),
}));

import { TabBar, type TabItem } from "./tab-bar";
import { NavigationPendingProvider } from "@/components/navigation/navigation-pending";

const items = [
  { href: "/trips/t1" as Route, label: "Home", match: (p: string) => p === "/trips/t1" },
  { href: "/trips/t1/plan" as Route, label: "Plan" },
];

function FakeIcon({ className, "aria-hidden": ariaHidden }: { className?: string; "aria-hidden"?: boolean | "true" }) {
  return <svg data-testid="fake-icon" className={className} aria-hidden={ariaHidden} />;
}

describe("TabBar", () => {
  it("lights the tapped tab before the URL changes (ADR 0063)", () => {
    render(<NavigationPendingProvider><TabBar items={items} /></NavigationPendingProvider>);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("link", { name: "Plan" }));
    const plan = screen.getByRole("link", { name: "Plan" });
    const home = screen.getByRole("link", { name: "Home" });
    // Lit and marked pending at once; aria-current stays on the page actually
    // shown until the new one has loaded.
    expect(plan).toHaveAttribute("data-pending", "true");
    expect(plan.className).toContain("font-extrabold");
    expect(plan).not.toHaveAttribute("aria-current");
    expect(home).toHaveAttribute("aria-current", "page");
    expect(home).not.toHaveAttribute("data-pending");
    expect(home.className).not.toContain("font-extrabold");
  });

  // Task 12 fix round 1: TabItem.icon is optional — the trip bar never passes
  // one (components/trip/mobile-tab-bar.test.tsx covers that it stays
  // icon-less), the app-level bar always does.
  it("renders an item's icon above its label when given one, and no svg when not", () => {
    const withIcon: TabItem[] = [
      { href: "/trips/t1" as Route, label: "Home", match: (p: string) => p === "/trips/t1", icon: FakeIcon },
      { href: "/trips/t1/plan" as Route, label: "Plan" },
    ];
    render(<TabBar items={withIcon} />);
    const home = screen.getByRole("link", { name: "Home" });
    const plan = screen.getByRole("link", { name: "Plan" });
    const icon = home.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(plan.querySelector("svg")).toBeNull();
  });

  // Spec 2026-10-02 §B: the You tab carries the Admin queue dot. The mark
  // belongs to the icon's box, and the name may say more than the label.
  it("renders an item's indicator beside its icon and uses its aria-label as the name", () => {
    const items: TabItem[] = [
      {
        href: "/account",
        label: "You",
        match: (p: string) => p === "/account",
        icon: FakeIcon,
        indicator: <span data-testid="dot" />,
        "aria-label": "You, 2 waiting in Admin",
      },
    ];
    render(<TabBar items={items} />);
    const you = screen.getByRole("link", { name: "You, 2 waiting in Admin" });
    expect(within(you).getByTestId("dot")).toBeInTheDocument();
    expect(you.querySelector("svg")).not.toBeNull();
    expect(you.textContent).toContain("You");
  });

  it("carries its own view-transition-name class so a section crossfade paints beneath it (spec 2026-09-28 D3)", () => {
    render(<NavigationPendingProvider><TabBar items={items} /></NavigationPendingProvider>);
    expect(screen.getByRole("navigation", { name: "Main" }).className.split(/\s+/)).toContain("tp-vt-tab-bar");
  });

  it("renders two tabs that share a page without a duplicate-key warning", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const same = [{ href: "/trips/t1/plan" as Route, label: "Plan" }, { href: "/trips/t1/plan" as Route, label: "Days" }];
    render(<NavigationPendingProvider><TabBar items={same} /></NavigationPendingProvider>);
    expect(screen.getByRole("link", { name: "Plan" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Days" })).toBeTruthy();
    expect(spy.mock.calls.flat().join(" ")).not.toContain("same key");
    spy.mockRestore();
  });

  it("does not prefetch its tabs unless told to", () => {
    render(<TabBar items={items} />);
    for (const name of ["Home", "Plan"]) expect(screen.getByRole("link", { name })).toHaveAttribute("data-prefetch", "false");
  });

  it("passes an explicit prefetch to every tab", () => {
    render(<TabBar items={items} prefetch="auto" />);
    for (const name of ["Home", "Plan"]) expect(screen.getByRole("link", { name })).toHaveAttribute("data-prefetch", "auto");
  });
});
