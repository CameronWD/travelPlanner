import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { SnackPerson, SnackView } from "@/lib/snacks";
import { stubPendingImages } from "@/test/helpers/pending-images";
import { SnackTile, highlightTiles, recentTiles } from "./snack-tiles";

stubPendingImages();

const ana: SnackPerson = { id: "u1", name: "Ana", image: null };
const ben: SnackPerson = { id: "u2", name: "Ben", image: null };
const MUNICH = { id: "s1", name: "Munich" };

let seq = 0;
function snack(over: Partial<SnackView> & { scores?: [number, number]; comments?: [string, string] } = {}): SnackView {
  const { scores, comments = ["", ""], ...rest } = over;
  seq++;
  const verdicts = scores
    ? [
        { author: ana, mine: false, hidden: false as const, score: scores[0], comment: comments[0] },
        { author: ben, mine: false, hidden: false as const, score: scores[1], comment: comments[1] },
      ]
    : [];
  return {
    id: `sn${seq}`,
    date: "2026-12-01",
    name: `Snack ${seq}`,
    where: "",
    stop: MUNICH,
    stopOptions: [],
    photo: null,
    addedBy: null,
    createdAt: `2026-12-01T10:00:${String(seq).padStart(2, "0")}.000Z`,
    verdicts,
    myVerdict: null,
    waitingOnMe: false,
    qualifies: Boolean(scores),
    combined: scores ? (scores[0] + scores[1]) / 2 : null,
    spread: scores ? Math.abs(scores[0] - scores[1]) : null,
    ...rest,
  };
}

const three = () => [
  snack({ name: "Pretzel", scores: [10, 10] }),
  snack({ name: "Herring", scores: [2, 3] }),
  snack({ name: "Durian", scores: [9, 2] }),
];

const personScores = () =>
  Array.from(screen.getByTestId("person-scores").children).map((c) => `${c.querySelector(".sr-only")!.textContent}:${c.lastElementChild!.textContent}`);

const renderTile = (tile: ReturnType<typeof highlightTiles>[number]) =>
  render(<SnackTile tile={tile} href={`/share/tok/snacks#snack-${tile.snack.id}`} />);

describe("highlightTiles with no divisive Snack", () => {
  it("shows Best and Worst and no Most divisive tile", () => {
    const one = (name: string, score: number) =>
      snack({
        name,
        verdicts: [
          { author: ana, mine: false, hidden: false as const, score, comment: "" },
          { author: ben, mine: false, hidden: false as const, score: null, comment: "" },
        ],
        qualifies: true,
        combined: score,
        spread: null,
      });
    const tiles = highlightTiles([one("Pretzel", 9), one("Herring", 2), one("Durian", 5)]);
    expect(tiles.map((t) => t.label)).toEqual(expect.arrayContaining(["Best", "Worst"]));
    expect(tiles.map((t) => t.key)).not.toContain("divisive");
  });
});

describe("highlightTiles", () => {
  it("picks Best and Worst by combined score though no one person's order matches", () => {
    const tiles = highlightTiles([
      snack({ name: "A", scores: [10, 2] }),
      snack({ name: "B", scores: [6, 7] }),
      snack({ name: "C", scores: [4, 5] }),
    ]);
    expect(tiles.map((t) => [t.label, t.snack.name]).slice(0, 2)).toEqual([["Best", "B"], ["Worst", "C"]]);
    renderTile(tiles[0]);
    expect(personScores()).toEqual(["Ana:6", "Ben:7"]);
  });

  it("returns Best, Worst and Most divisive", () => {
    const tiles = highlightTiles(three());
    expect(tiles.map((t) => [t.label, t.snack.name])).toEqual([
      ["Best", "Pretzel"],
      ["Worst", "Herring"],
      ["Most divisive", "Durian"],
    ]);
  });

  it("returns none with fewer than three Snacks all in", () => {
    expect(highlightTiles([snack({ scores: [8, 6] }), snack({ scores: [5, 5] })])).toEqual([]);
  });

  it("adds a favourite tile only when it differs from Best", () => {
    const tiles = highlightTiles([...three(), snack({ name: "Strudel", scores: [3, 10] })]);
    const labels = tiles.map((t) => t.label);
    expect(labels).toContain("Ben's favourite");
    expect(labels).not.toContain("Ana's favourite");
    expect(tiles.find((t) => t.label === "Ben's favourite")!.snack.name).toBe("Strudel");
  });
});

describe("recentTiles", () => {
  it("returns the 4 newest, newest first", () => {
    const snacks = Array.from({ length: 6 }, (_, i) => snack({ name: `S${i + 1}`, scores: [5, 5] }));
    const tiles = recentTiles(snacks);
    expect(tiles.map((t) => t.snack.name)).toEqual(["S6", "S5", "S4", "S3"]);
    expect(tiles.every((t) => t.label === null && t.tone === null)).toBe(true);
  });

  it("returns all when fewer than 4", () => {
    expect(recentTiles([snack({ scores: [5, 5] }), snack()])).toHaveLength(2);
  });

  it("a recent tile shows each Traveller's score in order and no combined number", () => {
    const [tile] = recentTiles([snack({ name: "Done one", scores: [8, 6] })]);
    renderTile(tile);
    const scores = screen.getByTestId("person-scores");
    expect(personScores()).toEqual(["Ana:8", "Ben:6"]);
    expect(within(scores).getAllByRole("img", { name: /^Score/ }).map((e) => e.getAttribute("aria-label"))).toEqual(["Score 8", "Score 6"]);
    expect(screen.queryByRole("img", { name: "Score 7" })).toBeNull();
  });

  it("a Didn't have it shows as that, beside the other Traveller's score", () => {
    const sn = snack({ name: "Odd one" });
    sn.verdicts = [
      { author: ben, mine: false, hidden: false, score: 9, comment: "" },
      { author: ana, mine: false, hidden: false, score: null, comment: "" },
    ];
    const [tile] = recentTiles([sn]);
    renderTile(tile);
    expect(personScores()).toEqual(["Ben:9", "Ana:Didn't have it"]);
    expect(screen.queryByRole("img", { name: "Score 9" })).not.toBeNull();
  });
});

describe("SnackTile", () => {
  it("keeps each sr-only name inside a positioned element within the tile so the page cannot scroll sideways", () => {
    const { container } = renderTile(recentTiles([snack({ scores: [9, 4] })])[0]!);
    const tile = container.firstElementChild!;
    const names = tile.querySelectorAll(".sr-only");
    expect(names.length).toBe(2);
    names.forEach((n) => {
      const box = n.closest(".relative");
      expect(box).not.toBeNull();
      expect(tile.contains(box)).toBe(true);
    });
  });

  it("is a link to href, labelled with label and name", () => {
    const [best] = highlightTiles(three());
    renderTile(best);
    expect(screen.getByRole("link", { name: "Best, Pretzel" })).toHaveAttribute("href", `/share/tok/snacks#snack-${best.snack.id}`);
  });

  it("is labelled by name alone, with no pill, when unlabelled", () => {
    const [tile] = recentTiles([snack({ name: "Pretzel", scores: [9, 9] })]);
    renderTile(tile);
    const link = screen.getByRole("link", { name: "Pretzel" });
    expect(within(link).queryByText("Best")).toBeNull();
    expect(link.querySelector("span[aria-hidden]")).toBeNull();
  });

  it("shows the placeholder without a photo and the photo with one", () => {
    const photo = { id: "p1", url: "/share/tok/journal-photo/p1", smallUrl: "/share/tok/journal-photo/p1?size=sm" };
    const [best, worst] = highlightTiles([
      snack({ name: "Pretzel", scores: [10, 10], photo }),
      snack({ name: "Herring", scores: [2, 3] }),
      snack({ name: "Durian", scores: [9, 2] }),
    ]);
    const a = renderTile(best);
    const bestLink = screen.getByRole("link", { name: /^Best,/ });
    expect(bestLink.querySelector("[data-snack-photo-placeholder]")).toBeNull();
    expect(within(bestLink).getByRole("img", { name: "Pretzel" })).toBeInTheDocument();
    a.unmount();
    renderTile(worst);
    const worstLink = screen.getByRole("link", { name: /^Worst,/ });
    expect(worstLink.querySelector("[data-snack-photo-placeholder]")).not.toBeNull();
    expect(within(worstLink).queryByRole("img", { name: "Herring" })).toBeNull();
  });

  it("bounds the tile text and keeps the label pill on one line", () => {
    const [best] = highlightTiles([
      snack({ name: "Pretzel", where: "Stand", scores: [10, 10] }),
      snack({ name: "Herring", scores: [2, 3] }),
      snack({ name: "Durian", scores: [9, 2] }),
    ]);
    renderTile(best);
    const link = screen.getByRole("link", { name: /^Best,/ });
    expect(within(link).getByText("Pretzel")).toHaveClass("line-clamp-2");
    expect(within(link).getByText("Munich · Stand")).toHaveClass("truncate");
    expect(within(link).getByText("Best")).toHaveClass("truncate", "max-w-full");
  });
});
