import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ComingUp } from "./coming-up";
import type { ComingUpDay } from "@/lib/coming-up";

const day = (o: Partial<ComingUpDay> = {}): ComingUpDay => ({
  date: "2026-12-17", label: "Tomorrow", title: null, stops: [], first: null, count: 0, surprise: null, ...o,
});

describe("ComingUp", () => {
  it("renders nothing without days", () => {
    const { container } = render(<ComingUp days={[]} slug="xmas" />);
    expect(container.innerHTML).toBe("");
  });

  it("is an eyebrow, not a heading, over one link per day", () => {
    render(<ComingUp days={[day(), day({ date: "2026-12-18", label: "Fri 18 Dec" })]} slug="xmas" />);
    expect(screen.getByText("Coming up")).toBeTruthy();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/trips/xmas/day/2026-12-17", "/trips/xmas/day/2026-12-18"]);
  });

  it("shows the title, the Stops, the first timed thing and the count", () => {
    render(
      <ComingUp
        days={[day({ title: "Museum day", stops: ["Paris", "Lyon"], first: { time: "10:00", title: "Louvre" }, count: 3 })]}
        slug="xmas"
      />,
    );
    for (const text of ["Tomorrow", "Museum day", "Paris → Lyon", "10:00 · Louvre", "3 things"]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("says Nothing planned yet for an empty day", () => {
    render(<ComingUp days={[day()]} slug="xmas" />);
    expect(screen.getByText("Nothing planned yet")).toBeTruthy();
  });

  it("shows a Surprise day as the label and who planned it, nothing else", () => {
    render(<ComingUp days={[day({ surprise: { plannedByName: "Pat" } })]} slug="xmas" />);
    expect(screen.getByRole("link").textContent).toBe("TomorrowA surprise, planned by Pat");
  });
});
