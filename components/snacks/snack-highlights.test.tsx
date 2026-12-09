import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { snackHighlights, viewVerdicts, type RawVerdict, type SnackView } from "@/lib/snacks";

vi.mock("@/components/snacks/snack-card", () => ({
  SnackCard: ({ snack, layout }: { snack: SnackView; layout?: string }) => (
    <article data-testid="snack" data-layout={layout}>
      {snack.name}
    </article>
  ),
}));

import { SnackHighlights } from "./snack-highlights";

const ME = { id: "u1", name: "Cam", image: null };
const XANNI = { id: "u2", name: "Xanni", image: null };

function snack(id: string, name: string, mine: number, theirs: number, createdAt: string): SnackView {
  const raw: RawVerdict[] = [
    { author: ME, score: mine, comment: "" },
    { author: XANNI, score: theirs, comment: "" },
  ];
  return {
    id,
    date: createdAt.slice(0, 10),
    name,
    where: "",
    stop: null,
    stopOptions: [],
    photo: null,
    addedBy: ME,
    createdAt,
    ...viewVerdicts(raw, ME.id),
  };
}

describe("SnackHighlights", () => {
  it("has no Most divisive tile when no Snack has a spread", () => {
    const only = (id: string, name: string, mine: number, createdAt: string): SnackView => ({
      ...snack(id, name, mine, 0, createdAt),
      ...viewVerdicts(
        [
          { author: ME, score: mine, comment: "" },
          { author: XANNI, score: null, comment: "" },
        ],
        ME.id,
      ),
    });
    const highlights = snackHighlights([
      only("a", "Lebkuchen", 9, "2026-12-03T10:00:00.000Z"),
      only("b", "Pretzel", 3, "2026-12-04T10:00:00.000Z"),
      only("c", "Currywurst", 6, "2026-12-05T10:00:00.000Z"),
    ])!;
    render(
      <SnackHighlights tripId="t1" viewerId={ME.id} highlights={highlights} dates={["2026-12-05"]} stopOptionsByDate={{ "2026-12-05": [] }} />,
    );
    expect(within(screen.getByRole("group", { name: "Best so far" })).getByTestId("snack")).toHaveTextContent("Lebkuchen");
    expect(within(screen.getByRole("group", { name: "Worst so far" })).getByTestId("snack")).toHaveTextContent("Pretzel");
    expect(screen.queryByRole("group", { name: "Most divisive" })).toBeNull();
  });

  it("names best, worst, most divisive and each Traveller's favourite", () => {
    const highlights = snackHighlights([
      snack("a", "Lebkuchen", 9, 8, "2026-12-03T10:00:00.000Z"),
      snack("b", "Pretzel", 3, 4, "2026-12-04T10:00:00.000Z"),
      snack("c", "Currywurst", 2, 10, "2026-12-05T10:00:00.000Z"),
    ])!;
    render(
      <SnackHighlights
        tripId="t1"
        viewerId={ME.id}
        highlights={highlights}
        dates={["2026-12-05"]}
        stopOptionsByDate={{ "2026-12-05": [] }}
      />,
    );

    const tile = (label: string) => screen.getByRole("group", { name: label });
    expect(within(tile("Best so far")).getByTestId("snack")).toHaveTextContent("Lebkuchen");
    expect(within(tile("Worst so far")).getByTestId("snack")).toHaveTextContent("Pretzel");
    expect(within(tile("Most divisive")).getByTestId("snack")).toHaveTextContent("Currywurst");
    expect(within(tile("Your favourite")).getByTestId("snack")).toHaveTextContent("Lebkuchen");
    expect(within(tile("Xanni's favourite")).getByTestId("snack")).toHaveTextContent("Currywurst");

    const labels = screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"));
    expect(labels).toEqual(["Best so far", "Worst so far", "Most divisive", "Your favourite", "Xanni's favourite"]);
    for (const card of screen.getAllByTestId("snack")) expect(card).toHaveAttribute("data-layout", "tile");
  });
});
