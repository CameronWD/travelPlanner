import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { SnackPerson, SnackView } from "@/lib/snacks";
import { stubPendingImages } from "@/test/helpers/pending-images";
import type { ShareStage } from "@/lib/share/view";
import { SnackScoreboard } from "./snack-scoreboard";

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

const renderBoard = (snacks: SnackView[], stage: ShareStage = "during") =>
  render(<SnackScoreboard token="tok" stage={stage} snacks={snacks} />);

describe("SnackScoreboard", () => {
  it("heads the section and counts every Snack tried", () => {
    renderBoard([snack({ scores: [8, 6] }), snack({ scores: [5, 5] }), snack()]);
    expect(screen.getByRole("heading", { name: "Snack scoreboard" })).toBeInTheDocument();
    expect(screen.getByText("3 tried")).toBeInTheDocument();
  });

  it("during the trip shows the 4 newest as Latest", () => {
    renderBoard(Array.from({ length: 6 }, (_, i) => snack({ name: `Snack ${i + 1}` })));
    const links = within(screen.getByRole("list", { name: "Latest" })).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("aria-label"))).toEqual(["Snack 6", "Snack 5", "Snack 4", "Snack 3"]);
  });

  it("each tile shows every Traveller's score and no combined number", () => {
    renderBoard([snack({ name: "Pretzel", scores: [8, 6] })]);
    const tile = within(screen.getByRole("list", { name: "Latest" })).getByRole("link");
    expect(within(tile).getAllByRole("img", { name: /^Score/ }).map((e) => e.getAttribute("aria-label"))).toEqual(["Score 8", "Score 6"]);
    expect(within(tile).queryByRole("img", { name: "Score 7" })).toBeNull();
  });

  it("after the trip shows the highlights", () => {
    renderBoard(
      [
        snack({ name: "Pretzel", scores: [10, 10] }),
        snack({ name: "Herring", scores: [2, 3] }),
        snack({ name: "Durian", scores: [9, 2] }),
      ],
      "after",
    );
    const list = screen.getByRole("list", { name: "Highlights" });
    expect(within(list).getAllByRole("link")).toHaveLength(3);
    expect(within(list).getByRole("link", { name: /^Best, Pretzel/ })).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: /^Worst, Herring/ })).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: /^Most divisive, Durian/ })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Latest" })).toBeNull();
  });

  it("after the trip with fewer than 3 all in, falls back to the newest", () => {
    renderBoard([snack({ scores: [8, 6] }), snack({ scores: [5, 5] }), snack()], "after");
    expect(screen.queryByRole("list", { name: "Highlights" })).toBeNull();
    expect(within(screen.getByRole("list", { name: "Latest" })).getAllByRole("link")).toHaveLength(3);
  });

  it("tiles deep-link to their row on the Snacks page", () => {
    const s = snack({ name: "Pretzel", scores: [9, 8] });
    renderBoard([s]);
    expect(screen.getByRole("link", { name: "Pretzel" })).toHaveAttribute("href", `/share/tok/snacks#snack-${s.id}`);
  });

  it("See all N links to the Snacks page", () => {
    renderBoard([snack({ scores: [8, 6] }), snack({ scores: [5, 5] }), snack()]);
    expect(screen.getByRole("link", { name: "See all 3" })).toHaveAttribute("href", "/share/tok/snacks");
  });
});
