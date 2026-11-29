import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  ChecklistsLayout,
  CHECKLISTS_TAB_CLASS,
  CHECKLISTS_TABS_LIST_CLASS,
} from "./checklists-layout";

function mockMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

const panels = [
  { value: "pretrip" as const, label: "Pre-trip", content: <div>Pre-trip content</div> },
  { value: "packing" as const, label: "Packing", content: <div>Packing content</div> },
  { value: "shopping" as const, label: "Shopping", content: <div>Shopping content</div> },
  { value: "reminders" as const, label: "Reminders", content: <div>Reminders content</div> },
];

describe("ChecklistsLayout (LA-017)", () => {
  it("shows tabs on phones and a card grid on desktop", () => {
    mockMatchMedia(false);
    const { rerender } = render(<ChecklistsLayout panels={panels} />);
    expect(screen.getByRole("tablist")).toBeInTheDocument();

    mockMatchMedia(true);
    rerender(<ChecklistsLayout panels={panels} />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
  });

  it("renders every panel's content in the desktop grid", () => {
    mockMatchMedia(true);
    render(<ChecklistsLayout panels={panels} />);
    expect(screen.getByText("Pre-trip content")).toBeInTheDocument();
    expect(screen.getByText("Packing content")).toBeInTheDocument();
  });

  // The grid stays two columns at lg (the Booking parser tab moved to Plan), so the desktop
  // grid no longer needs a third column at 2xl.
  it("desktop grid is two columns at lg, with no 2xl:grid-cols-3", () => {
    mockMatchMedia(true);
    const { container } = render(<ChecklistsLayout panels={panels} />);
    const grid = container.firstElementChild as HTMLElement;
    expect(grid.className).toContain("lg:grid-cols-2");
    expect(grid.className).not.toContain("2xl:grid-cols-3");
    expect(grid.className).toContain("[&>*:last-child:nth-child(odd)]:lg:col-span-2");
  });
});

describe("ChecklistsLayout bare panel", () => {
  const withBare = [
    ...panels.slice(0, 3),
    { value: "reminders" as const, label: "Reminders", bare: true, content: <section><h2>Reminders</h2></section> },
  ];

  it("at desktop width a bare panel is not wrapped in a Card, so Reminders is named once", () => {
    mockMatchMedia(true);
    render(<ChecklistsLayout panels={withBare} />);
    expect(screen.getAllByRole("heading", { name: "Reminders" })).toHaveLength(1);
  });
});

describe("ChecklistsLayout tabs", () => {
  it("has four tabs in order, Pre-trip first and selected", () => {
    mockMatchMedia(false);
    render(<ChecklistsLayout panels={panels} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Pre-trip", "Packing", "Shopping", "Reminders"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  });
});

describe("Checklists tab classes (LA-052)", () => {
  it("segmented tabs are 44px tall on touch and the third label fits at 360", () => {
    expect(CHECKLISTS_TAB_CLASS).toContain("pointer-coarse:h-11");
    expect(CHECKLISTS_TAB_CLASS).toContain("max-sm:px-2");
    expect(CHECKLISTS_TAB_CLASS).not.toContain("max-sm:px-2.5");
  });

  // LA-052 residual: at exactly 360px the tab strip's rounded right border
  // still clipped the last "r" of "Booking parser" with only ~5px of
  // clearance — one more padding step below the general max-sm cut buys
  // that back.
  it("takes one more padding step below 375px so 'Booking parser' clears the border (LA-052)", () => {
    expect(CHECKLISTS_TAB_CLASS).toContain("max-[375px]:px-1.5");
    // The two ranges must abut (not overlap another max-width rule at the
    // same breakpoint) or Tailwind's generated stylesheet order — not the
    // breakpoint size — decides which one silently wins.
    expect(CHECKLISTS_TAB_CLASS).toContain("min-[375px]:max-sm:px-2");
  });

  it("tab list grows enough to hold the 44px hit area without clipping", () => {
    expect(CHECKLISTS_TABS_LIST_CLASS).toContain("pointer-coarse:h-[3.25rem]");
    expect(CHECKLISTS_TABS_LIST_CLASS).not.toMatch(/overflow-(visible|hidden)/);
  });

  it("tabs are the kit teal Segmented", () => {
    expect(CHECKLISTS_TAB_CLASS).toContain("data-[state=active]:bg-teal");
    expect(CHECKLISTS_TAB_CLASS).toContain("data-[state=active]:text-on-accent");
    expect(CHECKLISTS_TAB_CLASS).toContain("shrink-0");
  });
});
