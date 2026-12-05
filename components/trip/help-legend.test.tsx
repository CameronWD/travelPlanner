import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { HelpLegend, LEGEND_ENTRIES } from "./help-legend";

describe("HelpLegend", () => {
  it("renders a row for every documented control", () => {
    render(<HelpLegend />);
    for (const entry of LEGEND_ENTRIES) {
      expect(
        screen.getByText(entry.meaning),
        `missing legend row: ${entry.meaning}`,
      ).toBeTruthy();
    }
  });

  it("marks every specimen aria-hidden so the key is not read as controls", () => {
    // The icons are illustrations, not buttons the reader can press. Screen
    // readers should hear the description, never a stack of unlabelled buttons.
    const { container } = render(<HelpLegend />);
    const specimens = container.querySelectorAll("[data-testid='legend-specimen']");
    expect(specimens.length).toBeGreaterThanOrEqual(LEGEND_ENTRIES.length);
    specimens.forEach((s) => {
      expect(s.getAttribute("aria-hidden")).toBe("true");
    });
  });

  it("keeps every specimen out of the tab order", () => {
    // aria-hidden alone is not enough: an aria-hidden subtree containing a
    // focusable button is an aria-hidden-focus violation. The Button specimens
    // carry tabIndex={-1} for exactly this reason.
    const { container } = render(<HelpLegend />);
    const focusable = container.querySelectorAll(
      "[data-testid='legend-specimen'] button, [data-testid='legend-specimen'] a",
    );
    expect(focusable.length).toBeGreaterThan(0);
    focusable.forEach((el) => {
      expect(el.getAttribute("tabindex")).toBe("-1");
    });
  });

  it("pairs each specimen with its own meaning, not by position", () => {
    // The specimen used to be written out in the component and matched to
    // LEGEND_ENTRIES[n] by index, so swapping two meanings mis-captioned two
    // icons with a green suite. Rendering comes from the entries themselves now.
    const { container } = render(<HelpLegend />);
    const rows = Array.from(container.querySelectorAll("li")).filter((li) =>
      li.querySelector("[data-testid='legend-specimen']"),
    );
    expect(rows.length).toBeGreaterThanOrEqual(LEGEND_ENTRIES.length);
    LEGEND_ENTRIES.forEach((entry, i) => {
      expect(rows[i].textContent).toContain(entry.meaning);
    });
  });

  it("lays every block of the key out as rows with a specimen", () => {
    const { container } = render(<HelpLegend />);
    const blocks = container.querySelectorAll("[data-slot='help-legend'] > div");
    expect(blocks).toHaveLength(5);
    for (const block of Array.from(blocks)) {
      const items = block.querySelectorAll("li");
      expect(items.length).toBeGreaterThan(0);
      for (const li of Array.from(items)) {
        expect(li.querySelector("[data-testid='legend-specimen']")).not.toBeNull();
      }
    }
  });

  it("documents the five mobile tab bar destinations", () => {
    render(<HelpLegend />);
    for (const label of ["Home", "Plan", "Days", "Money", "More"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it("documents all fifteen desktop sidebar sections, in three groups", () => {
    render(<HelpLegend />);
    expect(screen.getByText("The list down the side (on a bigger screen)")).toBeInTheDocument();
    expect(screen.getByText("Plan it", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Keep", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Across trips", { exact: false })).toBeInTheDocument();
    for (const label of [
      "Home", "Plan", "Days", "Calendar", "Money", "Wishlist",
      "Journal", "Snacks", "Checklists", "Files", "Summary", "Reviews", "Activity",
      "Settings", "Help",
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it("shows a category pill and a chapter chip as live examples", () => {
    const { container } = render(<HelpLegend />);
    expect(screen.getByText("Food & Drink")).toBeTruthy();
    expect(container.querySelector("[data-testid='chapter-chip-dot']")).toBeTruthy();
  });
});

describe("HelpLegend — Playground kit shape", () => {
  it("titles each block with an h3 by default and an h4 when asked", () => {
    const { container, unmount } = render(<HelpLegend />);
    expect(container.querySelectorAll("h3")).toHaveLength(5);
    unmount();
    const second = render(<HelpLegend headingLevel={4} />);
    expect(second.container.querySelectorAll("h3")).toHaveLength(0);
    expect(second.container.querySelectorAll("h4")).toHaveLength(5);
  });

  it("sizes the specimen column to fit the widest specimen, so Add never overlaps its caption", () => {
    // It used to be a fixed w-11: the "+ Add" button is wider than 44px and
    // spilled over "Add something new".
    const { container } = render(<HelpLegend />);
    for (const s of Array.from(container.querySelectorAll("[data-testid='legend-specimen']"))) {
      expect(s.className).not.toMatch(/(^|\s)w-11(\s|$)/);
      expect(s.className).toMatch(/\bw-32\b/);
    }
  });
});
