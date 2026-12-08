import type { Route } from "next";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CalendarDays } from "lucide-react";
import { NeedsDatesEmpty } from "./needs-dates-empty";

const fallback = <h3>No dates yet</h3>;

describe("NeedsDatesEmpty", () => {
  it("firmable: asks to give the stops dates and links to Plan", () => {
    render(<NeedsDatesEmpty firmable planHref={"/trips/t1/plan" as Route} icon={CalendarDays} tone="sun" fallback={fallback} />);
    expect(screen.getByRole("heading", { name: "Give your stops dates" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Firm up on Plan" })).toHaveAttribute("href", "/trips/t1/plan");
    expect(screen.queryByText("No dates yet")).toBeNull();
  });

  it("not firmable: the page's own No dates yet state, no Firm up link", () => {
    render(<NeedsDatesEmpty firmable={false} planHref={"/trips/t1/plan" as Route} icon={CalendarDays} tone="sun" fallback={fallback} />);
    expect(screen.getByRole("heading", { name: "No dates yet" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Firm up on Plan" })).toBeNull();
  });
});
