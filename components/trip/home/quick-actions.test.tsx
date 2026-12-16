import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/link", () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a>,
}));

vi.mock("@/components/unplanned/unplanned-sheet", () => ({
  UnplannedSheet: (p: { open: boolean; date: string; stopId: string | null; rankNear?: { lat: number; lng: number } }) =>
    p.open ? <div data-testid="unplanned-sheet">{p.date}|{p.stopId}|{p.rankNear ? `${p.rankNear.lat},${p.rankNear.lng}` : "none"}</div> : null,
}));

import { QuickActions } from "./quick-actions";

describe("QuickActions (spec 2026-10-06 §F)", () => {
  it("'Add a cost' opens the cost form on Money while Travelling", () => {
    render(<QuickActions tripId="t1" phase="travelling" />);
    expect(screen.getByRole("link", { name: "Add a cost" })).toHaveAttribute("href", "/trips/t1/budget?add=cost");
  });
  it("while Travelling the actions are Add a cost, Journal, Files, Checklists, in that order", () => {
    render(<QuickActions tripId="t1" phase="travelling" />);
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Add a cost", "/trips/t1/budget?add=cost"],
      ["Journal", "/trips/t1/journal"],
      ["Files", "/trips/t1/files"],
      ["Checklists", "/trips/t1/checklists"],
    ]);
  });
  it("…and while Planning", () => {
    render(<QuickActions tripId="t1" phase="planning" />);
    expect(screen.getByRole("link", { name: "Add a cost" })).toHaveAttribute("href", "/trips/t1/budget?add=cost");
  });
  it("'Add a place' opens the add-Stop form on the Plan", () => {
    render(<QuickActions tripId="t1" phase="sketching" />);
    expect(screen.getByRole("link", { name: "Add a place" })).toHaveAttribute("href", "/trips/t1/plan?add=stop");
  });
  describe("Something unplanned", () => {
    const unplanned = { date: "2026-12-05", stopId: "st1", rankNear: { lat: 48.8, lng: 2.3 } };

    it("follows Add a cost while Travelling, and the other actions stay links", () => {
      render(<QuickActions tripId="t1" phase="travelling" unplanned={unplanned} />);
      const labels = Array.from(screen.getByRole("link", { name: "Add a cost" }).parentElement!.children).map((el) => el.textContent);
      expect(labels).toEqual(["Add a cost", "Something unplanned", "Journal", "Files", "Checklists"]);
      expect(screen.getByRole("button", { name: "Something unplanned" })).toBeInTheDocument();
      expect(screen.getAllByRole("link")).toHaveLength(4);
    });

    it("opens its sheet in place for the given day, Stop and point", async () => {
      render(<QuickActions tripId="t1" phase="travelling" unplanned={unplanned} />);
      expect(screen.queryByTestId("unplanned-sheet")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Something unplanned" }));
      expect(screen.getByTestId("unplanned-sheet")).toHaveTextContent("2026-12-05|st1|48.8,2.3");
    });

    it("is not offered without the day to add to", () => {
      render(<QuickActions tripId="t1" phase="travelling" />);
      expect(screen.queryByRole("button", { name: "Something unplanned" })).toBeNull();
    });

    it("is not offered outside Travelling", () => {
      render(<QuickActions tripId="t1" phase="planning" unplanned={unplanned} />);
      expect(screen.queryByRole("button", { name: "Something unplanned" })).toBeNull();
    });
  });
});
