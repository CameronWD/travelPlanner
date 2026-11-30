import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

  it("at desktop width a bare panel spans the whole grid", () => {
    mockMatchMedia(true);
    render(<ChecklistsLayout panels={withBare} />);
    const cell = screen.getByRole("heading", { name: "Reminders" }).closest("section")!.parentElement!;
    expect(cell.className.split(/\s+/)).toContain("lg:col-span-2");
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
  it("segmented tabs are 44px tall on touch, and tighter on a phone so all four fit at 390", () => {
    expect(CHECKLISTS_TAB_CLASS).toContain("pointer-coarse:h-11");
    expect(CHECKLISTS_TAB_CLASS).toContain("max-sm:px-1.5");
    expect(CHECKLISTS_TAB_CLASS).toContain("max-sm:gap-1");
    expect(CHECKLISTS_TAB_CLASS).toContain("max-sm:text-[12px]");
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

describe("ChecklistsLayout tab strip on a narrow phone", () => {
  it("keeps the picked tab in view when the strip scrolls within itself", async () => {
    mockMatchMedia(false);
    const scroll = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    render(<ChecklistsLayout panels={panels} />);
    await userEvent.setup().click(screen.getByRole("tab", { name: "Reminders" }));
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" }));
    expect(scroll.mock.contexts.at(-1)).toBe(screen.getByRole("tab", { name: "Reminders" }));
    Element.prototype.scrollIntoView = original;
  });
});
