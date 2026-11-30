import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CountdownHero } from "./countdown-hero";
import { describePhase, type PhaseDescription } from "@/lib/trip-phase";

const planning: PhaseDescription = {
  phase: "planning",
  label: "Planning",
  countdown: "In 26 days",
  countdownValue: "26",
  countdownUnit: "SLEEPS TO GO",
};

describe("CountdownHero", () => {
  it.each([
    ["2026-10-03", "8", "weeks to go"],
    ["2026-11-05", "29", "sleeps to go"],
  ])("from %s reads %s %s, never days", (today, n, unit) => {
    const description = describePhase({ startDate: "2026-12-04", endDate: "2027-01-08", today });
    render(<CountdownHero description={description} startDate="2026-12-04" endDate="2027-01-08" nights={35} stopCount={3} homeCurrency="JPY" />);
    expect(screen.getByLabelText(`${n} ${unit}`)).toBeInTheDocument();
    expect(screen.queryByText(/days to go/i)).toBeNull();
  });

  it("renders the big value, date range and nights/stops/currency pills", () => {
    render(
      <CountdownHero
        description={planning}
        startDate="2026-07-20"
        endDate="2026-07-30"
        nights={11}
        stopCount={3}
        homeCurrency="JPY"
      />,
    );
    expect(screen.getByText("Planning")).toBeInTheDocument();
    expect(screen.getByText("26")).toBeInTheDocument();
    expect(screen.getByText("20–30 Jul 2026")).toBeInTheDocument();
    expect(screen.getByText("11 nights")).toBeInTheDocument();
    expect(screen.getByText("3 stops")).toBeInTheDocument();
    expect(screen.getByText("JPY ¥")).toBeInTheDocument();
    // number + unit exposed as one accessible phrase
    expect(screen.getByLabelText("26 sleeps to go")).toBeInTheDocument();
  });

  it("reads the unit on one line and leaves the chips room", () => {
    render(<CountdownHero description={planning} startDate="2026-07-20" endDate="2026-07-30" nights={11} stopCount={3} homeCurrency="JPY" />);
    const unit = screen.getByText("sleeps to go");
    expect(unit).toHaveClass("whitespace-nowrap");
    expect(unit).not.toHaveClass("whitespace-pre-line");
    expect(screen.getByText("11 nights").parentElement).toHaveClass("mt-5");
  });

  it("escalates the eyebrow to the warning colour when urgent (final-prep)", () => {
    render(
      <CountdownHero
        description={{ ...planning, phase: "final-prep", label: "Final prep" }}
        startDate="2026-07-20"
        endDate="2026-07-30"
        nights={11}
        stopCount={3}
        homeCurrency="JPY"
        urgent
      />,
    );
    expect(screen.getByText("Final prep").className).toContain("bg-warning");
  });

  it("uses singular pill copy for a one-night, one-stop trip", () => {
    render(
      <CountdownHero
        description={planning}
        startDate="2026-07-20"
        endDate="2026-07-21"
        nights={1}
        stopCount={1}
        homeCurrency="JPY"
      />,
    );
    expect(screen.getByText("1 night")).toBeInTheDocument();
    expect(screen.getByText("1 stop")).toBeInTheDocument();
  });

  it("sizes the countdown number to the kit's display-xl (120px on desktop)", () => {
    render(
      <CountdownHero
        description={planning}
        startDate="2026-07-20"
        endDate="2026-07-30"
        nights={11}
        stopCount={3}
        homeCurrency="JPY"
      />,
    );
    const numberElement = screen.getByLabelText("26 sleeps to go").querySelector("span");
    expect(numberElement?.className).toContain("lg:text-[120px]");
  });

  it("is the kit's coral hero Card (island fill, 2px outline, hard shadow, xl radius) — no soft glow", () => {
    render(
      <CountdownHero
        description={planning}
        startDate="2026-07-20"
        endDate="2026-07-30"
        nights={11}
        stopCount={3}
        homeCurrency="JPY"
      />,
    );
    const hero = screen.getByRole("region", { name: "Trip countdown" });
    for (const cls of ["island", "bg-coral", "border-2", "shadow-hard-3", "rounded-xl"]) {
      expect(hero.className.split(/\s+/)).toContain(cls);
    }
    expect(hero.className).not.toMatch(/shadow-\[|hsl\(|rounded-3xl/);
  });

  it("takes the tall slot of the Home tile grid: spans both rows on lg, no fixed min height (spec E1)", () => {
    render(
      <CountdownHero
        description={planning}
        startDate="2026-07-20"
        endDate="2026-07-30"
        nights={11}
        stopCount={3}
        homeCurrency="JPY"
      />,
    );
    const hero = screen.getByRole("region", { name: "Trip countdown" });
    expect(hero.className).toContain("lg:row-span-2");
    expect(hero.className).toContain("lg:min-h-0");
    expect(hero.className).not.toContain("lg:min-h-[248px]");
  });
});
