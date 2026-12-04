import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ShareRouteList, type RouteListStop } from "./share-route-list";
import { ShareTally } from "./share-tally";

const stops: RouteListStop[] = [
  { id: "a", name: "London", country: "England", sortOrder: 0, arriveDate: "2026-12-05", departDate: "2026-12-10", nights: 5, status: "past" },
  { id: "b", name: "Paris", country: "France", sortOrder: 1, arriveDate: "2026-12-10", departDate: "2026-12-15", nights: 5, status: "current" },
  { id: "c", name: "Rome", country: "Italy", sortOrder: 2, arriveDate: "2026-12-15", departDate: "2026-12-22", nights: 7, status: "future" },
];
const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

describe("ShareRouteList (SHARE.md §5)", () => {
  it("before: compact dates, no count", () => {
    render(<ShareRouteList stage="before" stops={stops.map((s) => ({ ...s, status: "future" }))} />);
    expect(screen.getByRole("heading", { name: "The route" })).toBeInTheDocument();
    expect(within(row("Rome")).getByText("15–22 Dec")).toBeInTheDocument();
    expect(screen.queryByText(/done/)).not.toBeInTheDocument();
  });
  it("during: Been, Here now (highlighted), dates, and a done count", () => {
    render(<ShareRouteList stage="during" stops={stops} />);
    expect(screen.getByText("1 of 3 done")).toBeInTheDocument();
    expect(within(row("London")).getByText("Been")).toBeInTheDocument();
    expect(within(row("Paris")).getByText("Here now")).toBeInTheDocument();
    expect(row("Paris").className).toMatch(/bg-coral\/20/);
    expect(within(row("Paris")).getByText("France · 5 nights")).toBeInTheDocument();
  });
  it("during: a rough Stop isn't counted in the done denominator", () => {
    render(
      <ShareRouteList
        stage="during"
        stops={[
          { id: "a", name: "London", country: "England", sortOrder: 0, arriveDate: "2026-12-05", departDate: "2026-12-10", nights: 5, status: "past" },
          { id: "b", name: "Paris", country: "France", sortOrder: 1, arriveDate: "2026-12-10", departDate: "2026-12-15", nights: 5, status: "future" },
          { id: "r", name: "Bali", country: "Indonesia", sortOrder: 2, arriveDate: null, departDate: null, nights: 4, status: "future" },
        ]}
      />,
    );
    expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
  });
  it("after: nights tags and All N", () => {
    render(<ShareRouteList stage="after" stops={stops.map((s) => ({ ...s, status: "past" }))} />);
    expect(screen.getByText("All 3")).toBeInTheDocument();
    expect(within(row("Rome")).getByText("7 nights")).toBeInTheDocument();
  });
  it("a Stop's name wraps on a phone", () => {
    const long = "B".repeat(40);
    render(<ShareRouteList stage="before" stops={[{ ...stops[0], name: long }]} />);
    expect(screen.getByText(long).classList.contains("truncate")).toBe(false);
    expect(screen.getByText(long).className).toMatch(/break-words/);
  });
  it("no longer lists transport or accommodation", () => {
    const { container } = render(<ShareRouteList stage="during" stops={stops} />);
    expect(container.textContent).not.toMatch(/Flight|Hotel|→/);
  });
  it("shows the empty state with no stops", () => {
    render(<ShareRouteList stage="before" stops={[]} />);
    expect(screen.getByRole("heading", { name: "No stops yet" })).toBeInTheDocument();
  });
  it("a rough Stop lists with its nights and no dates", () => {
    render(<ShareRouteList stage="before" stops={[
      { id: "d", name: "Cairns", country: "Australia", sortOrder: 0, arriveDate: "2026-11-04", departDate: "2026-11-05", nights: 1, status: "future" },
      { id: "r", name: "Bali", country: "Indonesia", sortOrder: 1, arriveDate: null, departDate: null, nights: 4, status: "future" },
    ]} />);
    expect(screen.getByText("Bali")).toBeInTheDocument();
    expect(screen.getByText(/4 nights/)).toBeInTheDocument();
    expect(screen.getByText(/Dates to come/)).toBeInTheDocument();
  });
});

describe("ShareTally (SHARE.md §6)", () => {
  it("three cells — nights, stops, countries — and never money", () => {
    const { container } = render(<ShareTally nights={35} stops={6} countries={4} />);
    for (const [n, l] of [["35", "nights"], ["6", "stops"], ["4", "countries"]]) {
      expect(screen.getByText(n)).toBeInTheDocument();
      expect(screen.getByText(l)).toBeInTheDocument();
    }
    expect(container.textContent).not.toMatch(/[$€£]|km|spent/);
  });

  it("is one row of three at every width by default", () => {
    const { container } = render(<ShareTally nights={35} stops={6} countries={4} />);
    const tally = container.querySelector("[data-slot='share-tally']")!;
    expect(tally.className).toContain("grid-cols-3");
    expect(tally.className).not.toMatch(/lg:grid-cols-1|lg:h-full/);
  });

  it("stacked: a row of three on a phone, one column filling its row on desktop (spec 2026-12-04 R5)", () => {
    const { container } = render(<ShareTally nights={35} stops={6} countries={4} stacked />);
    const tally = container.querySelector("[data-slot='share-tally']")!;
    expect(tally.className.split(/\s+/)).toEqual(expect.arrayContaining(["grid-cols-3", "lg:grid-cols-1", "lg:h-full"]));
  });

  it("applies a passed className to its section", () => {
    const { container } = render(<ShareRouteList stage="before" stops={stops} className="lg:h-full" />);
    expect(container.querySelector("[data-slot='share-route']")!.className).toContain("lg:h-full");
  });
});
