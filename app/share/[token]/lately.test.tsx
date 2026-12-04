import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Lately } from "./lately";
import type { ShareRowModel } from "./share-rows";

const plan = (id: string, title: string): ShareRowModel => ({ key: `item-${id}`, time: "19:00", title, sub: null, kind: "item", category: "FOOD", mode: null });

const YESTERDAY = { dateISO: "2026-12-15", stopName: "Paris", title: "Montmartre", plans: [plan("a", "Dinner"), plan("b", "Sacré-Cœur"), plan("c", "Moulin Rouge")], more: 2 };
const LEG = { mode: "TRAIN", label: "Train Frankfurt to Paris", when: "arrived Tue 15 Dec 10:37" };

describe("Lately (spec R2)", () => {
  it("heads the strip Lately and shows yesterday's day, title and plans, and the last leg", () => {
    render(<Lately lately={{ yesterday: YESTERDAY, lastLeg: LEG }} dayLinks />);
    expect(screen.getByRole("heading", { name: "Lately" })).toBeInTheDocument();
    expect(screen.getByText("Yesterday · Tue 15 Dec · Paris")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Montmartre" })).toHaveAttribute("href", "#share-day-2026-12-15");
    for (const t of ["Dinner", "Sacré-Cœur", "Moulin Rouge"]) expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All of yesterday" })).toHaveAttribute("href", "#share-day-2026-12-15");
    expect(screen.getByText("Train Frankfurt to Paris")).toBeInTheDocument();
    expect(screen.getByText("arrived Tue 15 Dec 10:37")).toBeInTheDocument();
  });

  it("links nowhere when the route does not list the days", () => {
    render(<Lately lately={{ yesterday: YESTERDAY, lastLeg: null }} dayLinks={false} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Montmartre")).toBeInTheDocument();
  });

  it("says nothing more about yesterday when all its plans are shown", () => {
    render(<Lately lately={{ yesterday: { ...YESTERDAY, more: 0 }, lastLeg: null }} dayLinks />);
    expect(screen.queryByRole("link", { name: "All of yesterday" })).toBeNull();
  });

  it("shows only the leg when there is no yesterday, and only yesterday when there is no leg", () => {
    const { container, rerender } = render(<Lately lately={{ yesterday: null, lastLeg: LEG }} dayLinks />);
    expect(container.querySelector("[data-slot='lately-yesterday']")).toBeNull();
    expect(container.querySelector("[data-slot='lately-leg']")).not.toBeNull();
    rerender(<Lately lately={{ yesterday: YESTERDAY, lastLeg: null }} dayLinks />);
    expect(container.querySelector("[data-slot='lately-yesterday']")).not.toBeNull();
    expect(container.querySelector("[data-slot='lately-leg']")).toBeNull();
  });
});
