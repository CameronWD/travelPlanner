import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { SnackPerson, SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { stubPendingImages } from "@/test/helpers/pending-images";
import { SnackScoreboard } from "./snack-scoreboard";

stubPendingImages();

const ana: SnackPerson = { id: "u1", name: "Ana", image: null };
const ben: SnackPerson = { id: "u2", name: "Ben", image: null };
const MUNICH = { id: "s1", name: "Munich" };
const VIENNA = { id: "s2", name: "Vienna" };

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

const chipsFor = (snacks: SnackView[]): ShareSnackChip[] => {
  const munich = snacks.filter((s) => s.stop?.id === "s1").length;
  const vienna = snacks.filter((s) => s.stop?.id === "s2").length;
  const way = snacks.filter((s) => !s.stop).length;
  return [
    ...(munich ? [{ key: "s1", label: "Munich", count: munich }] : []),
    ...(vienna ? [{ key: "s2", label: "Vienna", count: vienna }] : []),
    ...(way ? [{ key: "on-the-way", label: "On the way", count: way }] : []),
  ];
};

function renderBoard(snacks: SnackView[]) {
  return render(<SnackScoreboard snacks={snacks} chips={chipsFor(snacks)} />);
}

const openList = () => fireEvent.click(screen.getByRole("button", { name: /^See all \d+$/ }));
const list = () => screen.getByRole("list", { name: "All snacks" });
const tiles = () => screen.queryByRole("list", { name: "Highlights" });

describe("SnackScoreboard", () => {
  it("heads the section and counts every Snack tried", () => {
    renderBoard([snack({ scores: [8, 6] }), snack({ scores: [5, 5] }), snack()]);
    expect(screen.getByRole("heading", { name: "Snack scoreboard" })).toBeInTheDocument();
    expect(screen.getByText("3 tried")).toBeInTheDocument();
  });

  it("shows no tiles with two Snacks all in, and the tiles once three are", () => {
    const { unmount } = renderBoard([snack({ scores: [8, 6] }), snack({ scores: [5, 5] }), snack()]);
    expect(tiles()).toBeNull();
    unmount();

    renderBoard([
      snack({ name: "Pretzel", scores: [10, 10] }),
      snack({ name: "Herring", scores: [2, 3] }),
      snack({ name: "Durian", scores: [9, 2] }),
    ]);
    const t = within(tiles()!);
    expect(t.getByRole("button", { name: /^Best,/ })).toHaveTextContent("Pretzel");
    expect(t.getByRole("button", { name: /^Worst,/ })).toHaveTextContent("Herring");
    const divisive = t.getByRole("button", { name: /^Most divisive,/ });
    expect(divisive).toHaveTextContent("Durian");
    expect(divisive).toHaveTextContent("9 vs 2");
    expect(t.queryByRole("button", { name: /favourite,/ })).toBeNull();
  });

  it("shows a favourite tile only when it differs from Best", () => {
    renderBoard([
      snack({ name: "Pretzel", scores: [10, 10] }),
      snack({ name: "Herring", scores: [2, 3] }),
      snack({ name: "Durian", scores: [9, 2] }),
      snack({ name: "Strudel", scores: [3, 10] }),
    ]);
    const t = within(tiles()!);
    expect(t.getByRole("button", { name: /^Best,/ })).toHaveTextContent("Pretzel");
    expect(t.queryByRole("button", { name: /^Ana's favourite,/ })).toBeNull();
    expect(t.getByRole("button", { name: /^Ben's favourite,/ })).toHaveTextContent("Strudel");
  });

  it("shows the placeholder on a tile without a photo and the photo on one with", () => {
    const photo = { id: "p1", url: "/share/tok/journal-photo/p1", smallUrl: "/share/tok/journal-photo/p1?size=sm" };
    renderBoard([
      snack({ name: "Pretzel", scores: [10, 10], photo }),
      snack({ name: "Herring", scores: [2, 3] }),
      snack({ name: "Durian", scores: [9, 2] }),
    ]);
    const t = within(tiles()!);
    const best = t.getByRole("button", { name: /^Best,/ });
    expect(best.querySelector("[data-snack-photo-placeholder]")).toBeNull();
    expect(within(best).getByRole("img", { name: "Pretzel" })).toBeInTheDocument();
    const worst = t.getByRole("button", { name: /^Worst,/ });
    expect(worst.querySelector("[data-snack-photo-placeholder]")).not.toBeNull();
    expect(within(worst).queryByRole("img", { name: "Herring" })).toBeNull();
  });

  it("bounds the tile text and keeps the label pill on one line", () => {
    renderBoard([
      snack({ name: "Pretzel", where: "Stand", scores: [10, 10] }),
      snack({ name: "Herring", scores: [2, 3] }),
      snack({ name: "Durian", scores: [9, 2] }),
    ]);
    const best = within(tiles()!).getByRole("button", { name: /^Best,/ });
    expect(within(best).getByText("Pretzel")).toHaveClass("line-clamp-2");
    expect(within(best).getByText("Munich · Stand")).toHaveClass("truncate");
    const pill = within(best).getByText("Best");
    expect(pill).toHaveClass("truncate", "max-w-full");
  });

  it("keeps the sheet closed until a trigger is pressed, and drops the old toggle", () => {
    renderBoard([snack({ name: "Pretzel", scores: [9, 8] })]);
    expect(screen.queryByText("All snacks")).toBeNull();
    expect(screen.queryByRole("list", { name: "All snacks" })).toBeNull();
    openList();
    expect(within(list()).getByText("Pretzel")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  });

  describe("tiles and triggers", () => {
    const realScroll = Element.prototype.scrollIntoView;
    afterEach(() => {
      Element.prototype.scrollIntoView = realScroll;
    });

    const five = () => [
      snack({ name: "Pretzel", scores: [10, 10] }),
      snack({ name: "Herring", scores: [2, 3] }),
      snack({ name: "Durian", scores: [9, 2] }),
      snack({ name: "Okay one", scores: [5, 6] }),
      snack({ name: "Pending one" }),
    ];

    it("puts the tiles in one scroll row of buttons", () => {
      renderBoard(five());
      const row = tiles()!;
      expect(row).toHaveClass("overflow-x-auto", "snap-x");
      expect(within(row).getAllByRole("button")).toHaveLength(3);
      expect(within(row).getByRole("button", { name: "Best, Pretzel" })).toBeInTheDocument();
    });

    it("opens the sheet focused on the tile's Snack", () => {
      const scrollSpy = vi.fn();
      Element.prototype.scrollIntoView = scrollSpy;
      renderBoard(five());
      fireEvent.click(within(tiles()!).getByRole("button", { name: /^Best,/ }));
      expect(list()).toBeInTheDocument();
      expect(scrollSpy.mock.contexts[0]).toHaveAttribute("data-snack-row", expect.any(String));
      expect(scrollSpy.mock.contexts[0]).toHaveTextContent("Pretzel");
    });

    it("resets the Stop filter to All when reopened from a tile", async () => {
      Element.prototype.scrollIntoView = vi.fn();
      renderBoard([
        snack({ name: "Pretzel", scores: [10, 10] }),
        snack({ name: "Herring", stop: VIENNA, scores: [2, 3] }),
        snack({ name: "Durian", scores: [9, 2] }),
        snack({ name: "Okay one", scores: [5, 6] }),
      ]);
      const tile = () => within(tiles()!).getByRole("button", { name: /^Best,/ });
      fireEvent.click(tile());
      fireEvent.click(screen.getByRole("button", { name: "Vienna (1)" }));
      expect(within(list()).getAllByRole("heading")).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: /close/i }));
      await waitFor(() => expect(screen.queryByRole("list", { name: "All snacks" })).toBeNull());
      fireEvent.click(tile());
      expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
      expect(within(list()).getAllByRole("heading")).toHaveLength(4);
    });

    it("opens unfocused from See all N", () => {
      const scrollSpy = vi.fn();
      Element.prototype.scrollIntoView = scrollSpy;
      renderBoard(five());
      fireEvent.click(screen.getByRole("button", { name: "See all 5" }));
      expect(list()).toBeInTheDocument();
      expect(scrollSpy).not.toHaveBeenCalled();
    });

    it("renders only the heading and See all N with fewer than three Snacks all in", () => {
      renderBoard([snack({ scores: [8, 6] }), snack({ scores: [5, 5] })]);
      expect(tiles()).toBeNull();
      expect(screen.getByRole("heading", { name: "Snack scoreboard" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "See all 2" }));
      expect(list()).toBeInTheDocument();
    });
  });

  describe("back gesture", () => {
    afterEach(() => vi.restoreAllMocks());

    it("pushes one entry on open", () => {
      const push = vi.spyOn(window.history, "pushState");
      renderBoard([snack({ scores: [8, 6] })]);
      openList();
      expect(push).toHaveBeenCalledTimes(1);
      expect(push).toHaveBeenCalledWith({ snackSheet: true }, "");
    });

    it("closes on popstate without calling history.back", () => {
      const back = vi.spyOn(window.history, "back");
      renderBoard([snack({ scores: [8, 6] })]);
      openList();
      fireEvent(window, new PopStateEvent("popstate"));
      expect(screen.queryByRole("list", { name: "All snacks" })).toBeNull();
      expect(back).not.toHaveBeenCalled();
    });

    it("calls history.back exactly once when closed by the close button", async () => {
      const back = vi.spyOn(window.history, "back");
      renderBoard([snack({ scores: [8, 6] })]);
      openList();
      fireEvent.click(screen.getByRole("button", { name: /close/i }));
      await waitFor(() => expect(screen.queryByRole("list", { name: "All snacks" })).toBeNull());
      await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
      await new Promise((r) => setTimeout(r, 20));
      expect(back).toHaveBeenCalledTimes(1);
    });

    it("does not call history.back again after the popstate from its own back", async () => {
      const back = vi.spyOn(window.history, "back");
      renderBoard([snack({ scores: [8, 6] })]);
      openList();
      fireEvent(window, new PopStateEvent("popstate"));
      expect(back).not.toHaveBeenCalled();
    });

    it("stops listening on unmount", () => {
      const remove = vi.spyOn(window, "removeEventListener");
      const { unmount } = renderBoard([snack({ scores: [8, 6] })]);
      unmount();
      expect(remove).toHaveBeenCalledWith("popstate", expect.any(Function));
    });
  });

  it("filters the list by Stop and leaves the tiles alone", () => {
    renderBoard([
      snack({ name: "Pretzel", scores: [9, 9] }),
      snack({ name: "Weisswurst", scores: [6, 7] }),
      snack({ name: "Sachertorte", stop: VIENNA, scores: [8, 7] }),
      snack({ name: "Herring", stop: null, scores: [2, 1] }),
    ]);
    const tilesEl = tiles()!;
    const tilesBefore = tilesEl.textContent;
    openList();
    fireEvent.click(screen.getByRole("button", { name: "Munich (2)" }));
    expect(screen.getByRole("button", { name: "Munich (2)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
    const rows = within(list()).getAllByRole("listitem").filter((li) => li.parentElement === list());
    expect(rows.map((r) => within(r).getByRole("heading").textContent)).toEqual(["Pretzel", "Weisswurst"]);
    expect(tilesEl.textContent).toBe(tilesBefore);
  });

  it("ranks Snacks all in by combined score, with pending ones last and unscored", () => {
    renderBoard([snack({ name: "Pending one" }), snack({ name: "Okay", scores: [5, 6] }), snack({ name: "Great", scores: [9, 8] })]);
    openList();
    const rows = within(list()).getAllByRole("listitem").filter((li) => li.parentElement === list());
    expect(rows.map((r) => within(r).getByRole("heading").textContent)).toEqual(["Great", "Okay", "Pending one"]);
    const pending = rows[2];
    expect(within(pending).getByText("Verdicts pending")).toBeInTheDocument();
    expect(within(pending).queryByRole("img", { name: /Score/ })).toBeNull();
  });

  it("lists each Verdict with its author, score and comment when there is one", () => {
    renderBoard([snack({ name: "Pretzel", scores: [9, 7], comments: ["Warm and salty", ""] })]);
    openList();
    const verdicts = within(list()).getByRole("list", { name: "Verdicts on Pretzel" });
    const [a, b] = within(verdicts).getAllByRole("listitem");
    expect(a).toHaveTextContent("Ana");
    expect(within(a).getByRole("img", { name: "Score 9" })).toBeInTheDocument();
    expect(a).toHaveTextContent("Warm and salty");
    expect(b).toHaveTextContent("Ben");
    expect(within(b).getByRole("img", { name: "Score 7" })).toBeInTheDocument();
  });

  it("places a Gap-day Snack On the way, and adds the Where after the Stop", () => {
    renderBoard([snack({ name: "Roadside pie", stop: null }), snack({ name: "Pretzel", where: "Viktualienmarkt stall" })]);
    openList();
    expect(within(list()).getByText("On the way")).toBeInTheDocument();
    expect(within(list()).getByText("Munich · Viktualienmarkt stall")).toBeInTheDocument();
  });

  it("shows the small copy of a Snack's photo", () => {
    renderBoard([snack({ name: "Pretzel", photo: { id: "p1", url: "/share/tok/journal-photo/p1", smallUrl: "/share/tok/journal-photo/p1?size=sm" } })]);
    openList();
    expect(within(list()).getByRole("img", { name: "Pretzel" })).toHaveAttribute("src", "/share/tok/journal-photo/p1?size=sm");
  });
});
