import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  DesktopHomeGrid,
  desktopHomeGridClass,
  DESKTOP_GRID_SPANS,
  TravellingDesktopGrid,
  travellingDesktopGridClass,
  TRAVELLING_GRID_CLASS_COVER,
  TRAVELLING_GRID_CLASS_NO_COVER,
  TRAVELLING_GRID_SPANS,
  PastDesktopGrid,
  pastDesktopGridClass,
  PAST_GRID_SPANS,
} from "@/components/trip/home/desktop/desktop-home-grid";

function renderGrid(hasCover: boolean) {
  render(
    <DesktopHomeGrid
      hasCover={hasCover}
      countdown={<div data-testid="countdown" />}
      cost={<div data-testid="cost" />}
      map={<div data-testid="map" />}
      nextSteps={<div data-testid="next-steps" />}
    />,
  );
  const slot = (id: string) => screen.getByTestId(id).parentElement as HTMLElement;
  return { grid: slot("countdown").parentElement as HTMLElement, slot };
}

describe("desktopHomeGridClass", () => {
  it("is a 12-column grid, 18px gaps, a first row of at least 300px with a cover that grows with its content (spec 2026-10-12 W9)", () => {
    const cls = desktopHomeGridClass(true);
    expect(cls).toContain("grid grid-cols-12 gap-gutter");
    expect(cls).toContain("grid-rows-[minmax(300px,auto)_1fr]");
    expect(cls).not.toMatch(/grid-rows-\[300px_/);
  });
  it("a first row of at least 200px without a cover", () => {
    expect(desktopHomeGridClass(false)).toContain("grid-rows-[minmax(200px,auto)_1fr]");
    expect(desktopHomeGridClass(false)).not.toContain("300px");
  });
});

describe("DesktopHomeGrid", () => {
  it("spans 8/4 then 7/5 with a cover", () => {
    const { grid, slot } = renderGrid(true);
    expect(grid.className).toBe(desktopHomeGridClass(true));
    expect(slot("countdown")).toHaveClass("col-span-8");
    expect(slot("cost")).toHaveClass("col-span-4");
    expect(slot("map")).toHaveClass("col-span-7");
    expect(slot("next-steps")).toHaveClass("col-span-5");
  });

  it("spans 6/6 then 7/5 without a cover", () => {
    const { grid, slot } = renderGrid(false);
    expect(grid.className).toBe(desktopHomeGridClass(false));
    expect(slot("countdown")).toHaveClass("col-span-6");
    expect(slot("cost")).toHaveClass("col-span-6");
    expect(slot("map")).toHaveClass("col-span-7");
    expect(slot("next-steps")).toHaveClass("col-span-5");
  });

  it("gives the map the whole row, and leaves no empty cell, when there are no Next steps", () => {
    render(<DesktopHomeGrid hasCover={false} countdown={<i />} cost={<i />} map={<div data-testid="map" />} nextSteps={null} />);
    const map = screen.getByTestId("map").parentElement as HTMLElement;
    expect(map).toHaveClass("col-span-12");
    expect(map.parentElement!.children).toHaveLength(3);
  });

  it("exports the span classes", () => {
    expect(DESKTOP_GRID_SPANS.cover.countdown).toContain("col-span-8");
    expect(DESKTOP_GRID_SPANS.noCover.cost).toContain("col-span-6");
  });
});

describe("TravellingDesktopGrid (spec D)", () => {
  function renderTravelling(hasCover: boolean, journal = true) {
    render(
      <TravellingDesktopGrid
        hasCover={hasCover}
        countdown={<div data-testid="countdown" />}
        spend={<div data-testid="spend" />}
        today={<div data-testid="today" />}
        map={<div data-testid="map" />}
        journal={journal ? <div data-testid="journal" /> : null}
      />,
    );
    const slot = (id: string) => screen.getByTestId(id).parentElement as HTMLElement;
    return { grid: slot("countdown").parentElement as HTMLElement, slot };
  }

  it("is the 12-column, 18px-gap grid with a first row of at least 300px under a cover, 200px without, that grows with its tiles (spec 2026-12-02 D1)", () => {
    expect(travellingDesktopGridClass(true)).toBe(TRAVELLING_GRID_CLASS_COVER);
    expect(TRAVELLING_GRID_CLASS_COVER).toContain("grid grid-cols-12 gap-gutter");
    expect(TRAVELLING_GRID_CLASS_COVER).toContain("grid-rows-[minmax(300px,auto)_minmax(26rem,auto)_auto]");
    expect(TRAVELLING_GRID_CLASS_NO_COVER).toContain("grid-rows-[minmax(200px,auto)_minmax(26rem,auto)_auto]");
    expect(TRAVELLING_GRID_CLASS_COVER).not.toMatch(/grid-rows-\[\d+px_/);
    expect(TRAVELLING_GRID_CLASS_NO_COVER).not.toMatch(/grid-rows-\[\d+px_/);
  });

  it("spans row 1 8/4 (cover) · row 2 7/5 · row 3 full width, in that DOM order", () => {
    const { grid, slot } = renderTravelling(true);
    expect(grid.className).toBe(TRAVELLING_GRID_CLASS_COVER);
    expect(slot("countdown")).toHaveClass("col-span-8");
    expect(slot("spend")).toHaveClass("col-span-4");
    expect(slot("today")).toHaveClass("col-span-7");
    expect(slot("map")).toHaveClass("col-span-5");
    expect(slot("journal")).toHaveClass("col-span-12");
    expect([...grid.children].map((c) => (c.firstElementChild as HTMLElement).dataset.testid)).toEqual([
      "countdown",
      "spend",
      "today",
      "map",
      "journal",
    ]);
  });

  it("puts Next steps under Today, and the map keeps its own height: neither Today nor the list stretches it", () => {
    render(
      <TravellingDesktopGrid
        hasCover
        countdown={<div data-testid="countdown" />}
        spend={<div data-testid="spend" />}
        today={<div data-testid="today" />}
        map={<div data-testid="map" />}
        nextSteps={<div data-testid="next-steps" />}
        journal={<div data-testid="journal" />}
      />,
    );
    const slot = (id: string) => screen.getByTestId(id).parentElement as HTMLElement;
    expect(slot("map")).toHaveClass("col-span-5", "self-start");
    expect(slot("map").className).not.toMatch(/row-span/);
    expect(slot("next-steps")).toHaveClass("col-span-7");
    expect([...slot("countdown").parentElement!.children].map((c) => (c.firstElementChild as HTMLElement).dataset.testid)).toEqual([
      "countdown",
      "spend",
      "today",
      "map",
      "next-steps",
      "journal",
    ]);
  });

  it("spans row 1 6/6 without a cover and drops the journal row when there is none", () => {
    const { grid, slot } = renderTravelling(false, false);
    expect(grid.className).toBe(TRAVELLING_GRID_CLASS_NO_COVER);
    expect(slot("countdown")).toHaveClass("col-span-6");
    expect(slot("spend")).toHaveClass("col-span-6");
    expect(grid.children).toHaveLength(4);
    expect(TRAVELLING_GRID_SPANS.journal).toContain("col-span-12");
  });
});

describe("PastDesktopGrid (spec D)", () => {
  it("puts the countdown + wrap-up in row 1, three stat tiles in row 2, the route full width in row 3", () => {
    render(
      <PastDesktopGrid
        hasCover
        countdown={<div data-testid="countdown" />}
        wrap={<div data-testid="wrap" />}
        stats={[<div key="a" data-testid="s1" />, <div key="b" data-testid="s2" />, <div key="c" data-testid="s3" />]}
        map={<div data-testid="map" />}
      />,
    );
    const slot = (id: string) => screen.getByTestId(id).parentElement as HTMLElement;
    const grid = slot("countdown").parentElement as HTMLElement;
    expect(grid.className).toBe(pastDesktopGridClass(true));
    expect(pastDesktopGridClass(true)).toContain("grid grid-cols-12 gap-gutter");
    expect(pastDesktopGridClass(true)).toContain("grid-rows-[minmax(300px,auto)_auto_auto]");
    expect(pastDesktopGridClass(false)).toContain("grid-rows-[minmax(200px,auto)_auto_auto]");
    expect(slot("countdown")).toHaveClass("col-span-8");
    expect(slot("wrap")).toHaveClass("col-span-4");
    for (const id of ["s1", "s2", "s3"]) expect(slot(id)).toHaveClass("col-span-4");
    expect(slot("map")).toHaveClass("col-span-12");
    expect(PAST_GRID_SPANS.map).toContain("col-span-12");
    expect(grid.children).toHaveLength(6);
  });

  it("puts Next steps in a full-width row before the route map when there are any", () => {
    render(
      <PastDesktopGrid
        hasCover={false}
        countdown={<i />}
        wrap={<i />}
        stats={[]}
        nextSteps={<div data-testid="next-steps" />}
        map={<div data-testid="map" />}
      />,
    );
    const cell = screen.getByTestId("next-steps").parentElement as HTMLElement;
    expect(cell).toHaveClass("col-span-12");
    expect(cell.nextElementSibling!.firstElementChild).toBe(screen.getByTestId("map"));
  });
});

describe("PastDesktopGrid map slot", () => {
  it("lets the route map keep its own height instead of flexing it to zero in an auto row (LA-128)", () => {
    expect(PAST_GRID_SPANS.map).toContain("col-span-12");
    expect(PAST_GRID_SPANS.map).not.toContain("*:flex-1");
  });
});
