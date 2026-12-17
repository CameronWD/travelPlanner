import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Route } from "next";

vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
import { FirstUpCard } from "./first-up-card";

const dayMapHref = "/trips/x/day/2026-12-18?map=1" as Route;

describe("FirstUpCard", () => {
  it("is labelled First up tomorrow", () => {
    render(<FirstUpCard firstUp={{ kind: "none" }} dayMapHref={dayMapHref} />);
    expect(screen.getByText("First up tomorrow")).toBeInTheDocument();
  });

  it("a departure shows its time and label", () => {
    render(<FirstUpCard firstUp={{ kind: "departure", transportId: "tr1", time: "06:51", label: "Munich → Strasbourg" }} dayMapHref={dayMapHref} />);
    expect(screen.getByText("06:51 · Munich → Strasbourg")).toBeInTheDocument();
  });

  it("an Item shows its time and title", () => {
    render(<FirstUpCard firstUp={{ kind: "item", id: "i1", time: "09:00", title: "Cathedral" }} dayMapHref={dayMapHref} />);
    expect(screen.getByText("09:00 · Cathedral")).toBeInTheDocument();
  });

  it("with nothing timed says so", () => {
    render(<FirstUpCard firstUp={{ kind: "none" }} dayMapHref={dayMapHref} />);
    expect(screen.getByText("Nothing timed tomorrow")).toBeInTheDocument();
  });

  it("links to the Day map and offers no directions", () => {
    render(<FirstUpCard firstUp={{ kind: "item", id: "i1", time: "09:00", title: "Cathedral" }} dayMapHref={dayMapHref} />);
    expect(screen.getByRole("link", { name: /Day map/ })).toHaveAttribute("href", dayMapHref);
    expect(screen.queryByText(/Directions/)).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});
