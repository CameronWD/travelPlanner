import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AfterTallyMap } from "./after-tally-map";

const tally = { nights: 35, stops: 11, countries: 6 };

describe("AfterTallyMap (spec 2026-12-04 R5)", () => {
  it("puts the stacked tally beside the map on desktop and above it on a phone", () => {
    const { container } = render(<AfterTallyMap tally={tally} map={<i data-testid="map" />} />);
    const pair = container.querySelector<HTMLElement>("[data-slot='after-tally-map']")!;
    expect(pair.className.split(/\s+/)).toEqual(expect.arrayContaining(["grid-cols-1", "lg:grid-cols-[280px_minmax(0,1fr)]"]));
    expect(pair.firstElementChild!.getAttribute("data-slot")).toBe("share-tally");
    expect(pair.firstElementChild!.className).toContain("lg:grid-cols-1");
    expect(screen.getByTestId("map")).toBeInTheDocument();
  });

  it("with no map, is the plain tally row", () => {
    const { container } = render(<AfterTallyMap tally={tally} map={false} />);
    expect(container.querySelector("[data-slot='after-tally-map']")).toBeNull();
    expect(container.querySelector("[data-slot='share-tally']")!.className).not.toContain("lg:grid-cols-1");
  });
});
