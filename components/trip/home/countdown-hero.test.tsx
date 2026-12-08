import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/trips/cover-photo-image", () => ({
  CoverPhotoImage: (p: { url: string; alt: string; fit?: string; sizes: string; focalX: number | null; focalY: number | null }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={p.url}
      alt={p.alt}
      data-fit={p.fit ?? "cover"}
      data-sizes={p.sizes}
      data-focal-x={String(p.focalX)}
      data-focal-y={String(p.focalY)}
    />
  ),
}));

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
    render(<CountdownHero description={description} span={{ start: "2026-12-04", end: "2027-01-08", rough: false }} nights={35} stopCount={3} homeCurrency="JPY" />);
    expect(screen.getByLabelText(`${n} ${unit}`)).toBeInTheDocument();
    expect(screen.queryByText(/days to go/i)).toBeNull();
  });

  it("renders the big value, date range and nights/stops/currency pills", () => {
    render(
      <CountdownHero
        description={planning}
        span={{ start: "2026-07-20", end: "2026-07-30", rough: false }}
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
    render(<CountdownHero description={planning} span={{ start: "2026-07-20", end: "2026-07-30", rough: false }} nights={11} stopCount={3} homeCurrency="JPY" />);
    const unit = screen.getByText("sleeps to go");
    expect(unit).toHaveClass("whitespace-nowrap");
    expect(unit).not.toHaveClass("whitespace-pre-line");
    expect(screen.getByText("11 nights").parentElement).toHaveClass("mt-5");
  });

  it("escalates the eyebrow to the warning colour when urgent (final-prep)", () => {
    render(
      <CountdownHero
        description={{ ...planning, phase: "final-prep", label: "Final prep" }}
        span={{ start: "2026-07-20", end: "2026-07-30", rough: false }}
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
        span={{ start: "2026-07-20", end: "2026-07-21", rough: false }}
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
        span={{ start: "2026-07-20", end: "2026-07-30", rough: false }}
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
        span={{ start: "2026-07-20", end: "2026-07-30", rough: false }}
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
        span={{ start: "2026-07-20", end: "2026-07-30", rough: false }}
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

  describe("phone cover polaroid", () => {
    const phoneCover = { url: "/api/trips/t/cover?v=k", name: "Christmas in Europe", focalX: 0.3, focalY: 0.7 };
    const renderWith = (cover?: typeof phoneCover | null) =>
      render(
        <CountdownHero
          description={planning}
          span={{ start: "2026-07-20", end: "2026-07-30", rough: false }}
          nights={11}
          stopCount={3}
          homeCurrency="JPY"
          phoneCover={cover}
        />,
      );

    it("is a small tilted polaroid below lg", () => {
      renderWith(phoneCover);
      const polaroid = screen.getByTestId("countdown-cover");
      const classes = polaroid.className.split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining(["lg:hidden", "w-24", "sm:w-32", "rotate-[4deg]"]));
      expect(classes).not.toContain("sm:hidden");
    });

    it("trims its layout height so the card does not grow taller than the count beside it", () => {
      renderWith(phoneCover);
      expect(screen.getByTestId("countdown-cover").className.split(/\s+/)).toContain("-my-2");
    });

    it("has a solid white frame, not the island's translucent card", () => {
      renderWith(phoneCover);
      const classes = screen.getByTestId("countdown-cover").className.split(/\s+/);
      expect(classes).toContain("bg-white");
      expect(classes).not.toContain("bg-card");
    });

    it("shows the photo cropped to fill at the focal point", () => {
      renderWith(phoneCover);
      const img = screen.getByRole("img", { name: "Christmas in Europe cover photo" });
      expect(screen.getByTestId("countdown-cover")).toContainElement(img);
      expect(img).toHaveAttribute("src", "/api/trips/t/cover?v=k");
      expect(img).toHaveAttribute("data-fit", "cover");
      expect(img).toHaveAttribute("data-sizes", "(min-width: 640px) 128px, 96px");
      expect(img).toHaveAttribute("data-focal-x", "0.3");
      expect(img).toHaveAttribute("data-focal-y", "0.7");
    });

    it("is not interactive", () => {
      renderWith(phoneCover);
      const polaroid = screen.getByTestId("countdown-cover");
      expect(polaroid.querySelector("a, button")).toBeNull();
      expect(polaroid.closest("a, button")).toBeNull();
    });

    it("puts the count and pills in a shrinkable column beside it", () => {
      renderWith(phoneCover);
      const column = screen.getByLabelText("26 sleeps to go").parentElement as HTMLElement;
      expect(column.className.split(/\s+/)).toEqual(expect.arrayContaining(["min-w-0", "flex-1", "flex-col"]));
      expect(column).toContainElement(screen.getByText("11 nights"));
      expect(column.nextElementSibling).toBe(screen.getByTestId("countdown-cover"));
    });

    it("keeps the count row at the bottom on desktop", () => {
      renderWith(phoneCover);
      const row = screen.getByLabelText("26 sleeps to go").parentElement!.parentElement as HTMLElement;
      expect(row.className.split(/\s+/)).toContain("lg:mt-auto");
    });

    it.each([[undefined], [null]])("renders no polaroid without a phone cover (%s)", (cover) => {
      renderWith(cover);
      expect(screen.queryByTestId("countdown-cover")).toBeNull();
    });
  });
});
