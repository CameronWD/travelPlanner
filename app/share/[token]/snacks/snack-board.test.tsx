import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { SnackPerson, SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { stubPendingImages } from "@/test/helpers/pending-images";
import { SnackBoard } from "./snack-board";

stubPendingImages();

const ana: SnackPerson = { id: "u1", name: "Ana", image: null };
const ben: SnackPerson = { id: "u2", name: "Ben", image: null };
const MUNICH = { id: "s1", name: "Munich" };
const VIENNA = { id: "s2", name: "Vienna" };

function snack(
  id: string,
  name: string,
  stop: SnackView["stop"],
  scores: number[] | null,
  createdAt: string,
  over: Partial<SnackView> = {},
): SnackView {
  const combined = scores === null ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
  return {
    id,
    date: "2026-12-01",
    name,
    where: "",
    stop,
    stopOptions: [],
    photo: null,
    addedBy: null,
    createdAt,
    verdicts: (scores ?? []).map((score, i) => ({
      author: i === 0 ? ana : ben,
      mine: false,
      hidden: false as const,
      score,
      comment: i === 0 ? "Flaky and buttery" : "",
    })),
    myVerdict: null,
    waitingOnMe: false,
    qualifies: scores !== null,
    combined,
    spread: scores === null ? null : Math.max(...scores) - Math.min(...scores),
    ...over,
  };
}

const sn1 = snack("sn1", "Pretzel", MUNICH, [2, 10], "2026-12-01T10:00:00.000Z");
const sn2 = snack("sn2", "Strudel", VIENNA, [9, 9], "2026-12-02T10:00:00.000Z");
const sn3 = snack("sn3", "Goulash", VIENNA, [3, 5], "2026-12-03T10:00:00.000Z");
const sn4 = snack("sn4", "Mystery", MUNICH, [7, 8], "2026-12-04T10:00:00.000Z");
const snacks = [sn1, sn2, sn3, sn4];
const chips: ShareSnackChip[] = [
  { key: "s1", label: "Munich", count: 2 },
  { key: "s2", label: "Vienna", count: 2 },
];

const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;
afterEach(() => {
  scrollIntoView.mockClear();
  window.location.hash = "";
});

const renderBoard = (list = snacks) => render(<SnackBoard snacks={list} chips={chips} />);
const list = () => screen.getByRole("list", { name: "All snacks" });
const rowNames = () => within(list()).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("SnackBoard", () => {
  it("heads the page and counts every Snack tried", () => {
    renderBoard();
    expect(screen.getByRole("heading", { level: 1, name: "Snack scoreboard" })).toBeTruthy();
    expect(screen.getByText("4 tried")).toBeTruthy();
  });

  it("lists newest first by default", () => {
    renderBoard();
    expect(pressed("Newest")).toBe("true");
    expect(pressed("Best")).toBe("false");
    expect(rowNames()).toEqual(["Mystery", "Goulash", "Strudel", "Pretzel"]);
  });

  it("Best ranks Snacks by combined score", () => {
    renderBoard();
    const sort = within(screen.getByRole("group", { name: "Sort" }));
    fireEvent.click(sort.getByRole("button", { name: "Best" }));
    expect(sort.getByRole("button", { name: "Best" }).getAttribute("aria-pressed")).toBe("true");
    expect(rowNames()).toEqual(["Strudel", "Mystery", "Pretzel", "Goulash"]);
  });

  it("filters by a Stop chip", () => {
    renderBoard();
    expect(pressed("All")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Vienna (2)" }));
    expect(rowNames()).toEqual(["Goulash", "Strudel"]);
  });

  it("lists each Verdict with its author, score and comment", () => {
    renderBoard();
    const verdicts = within(list()).getByRole("list", { name: "Verdicts on Pretzel" });
    expect(within(verdicts).getByText("Ana")).toBeTruthy();
    expect(within(verdicts).getByText("Ben")).toBeTruthy();
    expect(within(verdicts).getByText("Flaky and buttery")).toBeTruthy();
    expect(within(verdicts).getByText("2")).toBeTruthy();
    expect(within(verdicts).getByText("10")).toBeTruthy();
  });

  it("shows a Didn't have it for a null score and no combined number on a row", () => {
    const sn = snack("n", "Odd", MUNICH, [4, 8], "2026-12-06T10:00:00.000Z");
    sn.verdicts = [sn.verdicts[0], { ...sn.verdicts[1], score: null } as SnackView["verdicts"][number]];
    renderBoard([sn]);
    const verdicts = within(list()).getByRole("list", { name: "Verdicts on Odd" });
    expect(within(verdicts).getByText("Didn't have it")).toBeTruthy();
    expect(within(list()).queryByRole("img", { name: "Score 6" })).toBeNull();
    expect(within(list()).getAllByRole("img", { name: /^Score/ })).toHaveLength(1);
  });

  it("places a Gap-day Snack On the way", () => {
    renderBoard([snack("g", "Gas station roll", null, [5], "2026-12-05T10:00:00.000Z", { where: "Autobahn" })]);
    expect(within(list()).getByText("On the way · Autobahn")).toBeTruthy();
  });

  it("shows the small copy of a Snack's photo", () => {
    const photo = { id: "p1", url: "/share/tok/journal-photo/p1", smallUrl: "/share/tok/journal-photo/p1?size=sm" };
    renderBoard([snack("p", "Pretzel", MUNICH, [7], "2026-12-05T10:00:00.000Z", { photo })]);
    expect(within(list()).getByRole("img", { name: "Pretzel" }).getAttribute("src")).toBe(photo.smallUrl);
  });

  it("each row is anchored and clears the sticky bar", () => {
    renderBoard();
    const row = document.getElementById("snack-sn1")!;
    expect(row.tagName).toBe("LI");
    expect(row.className).toContain("scroll-mt-20");
    expect(row.getAttribute("data-snack-row")).toBe("sn1");
  });

  it("highlight tiles link to their row on the page", () => {
    renderBoard();
    const best = within(screen.getByRole("list", { name: "Highlights" })).getByRole("link", { name: /^Best,/ });
    expect(best.getAttribute("href")).toBe("#snack-sn2");
  });

  it("omits highlights when too few Snacks qualify", () => {
    renderBoard([sn1, sn4]);
    expect(screen.queryByRole("list", { name: "Highlights" })).toBeNull();
  });

  it("tapping a highlight while a Stop is filtered resets to All and scrolls to its row", () => {
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Vienna (2)" }));
    fireEvent.click(screen.getByRole("link", { name: /^Most divisive,/ }));
    expect(pressed("All")).toBe("true");
    expect(rowNames()).toContain("Pretzel");
    const row = document.querySelector('[data-snack-row="sn1"]')!;
    expect(scrollIntoView.mock.contexts).toContain(row);
  });

  it("scrolls to the row named by the URL hash on load", () => {
    window.location.hash = "#snack-sn2";
    renderBoard();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(document.querySelector('[data-snack-row="sn2"]'));
  });

  it("tapping a highlight then changing the Stop chip does not scroll again", () => {
    renderBoard();
    fireEvent.click(screen.getByRole("link", { name: /^Most divisive,/ }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Munich (2)" }));
    expect(rowNames()).toContain("Pretzel");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("tapping the same highlight twice scrolls twice", () => {
    renderBoard();
    const link = screen.getByRole("link", { name: /^Most divisive,/ });
    fireEvent.click(link);
    fireEvent.click(link);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it("renders without throwing on a malformed hash", () => {
    window.location.hash = "#snack-%E0";
    renderBoard();
    expect(screen.getByRole("heading", { level: 1, name: "Snack scoreboard" })).toBeTruthy();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("the On the way chip shows only Snacks with no Stop", () => {
    const gap = snack("g", "Gas station roll", null, [5], "2026-12-05T10:00:00.000Z");
    render(<SnackBoard snacks={[...snacks, gap]} chips={[...chips, { key: "on-the-way", label: "On the way", count: 1 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "On the way (1)" }));
    expect(rowNames()).toEqual(["Gas station roll"]);
  });

  it("does not scroll with no hash and no tap", () => {
    renderBoard();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("with no Snacks shows only the title and No Snacks yet.", () => {
    renderBoard([]);
    expect(screen.getByRole("heading", { level: 1, name: "Snack scoreboard" })).toBeTruthy();
    expect(screen.getByText("No Snacks yet.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
  });
});

describe("SnackBoard photo expand", () => {
  const photo = (id: string) => ({ id, url: `/share/tok/journal-photo/${id}`, smallUrl: `/share/tok/journal-photo/${id}?size=sm` });
  const withPhotos = () => [
    snack("sn1", "Pretzel", MUNICH, [2, 10], "2026-12-01T10:00:00.000Z", { photo: photo("p1") }),
    snack("sn2", "Strudel", VIENNA, [9, 9], "2026-12-02T10:00:00.000Z", { photo: photo("p2") }),
    sn3,
  ];

  it("tapping a Snack's photo opens it bigger with the full-size photo", () => {
    renderBoard(withPhotos());
    fireEvent.click(screen.getByRole("button", { name: "Open photo of Pretzel" }));
    expect(within(list()).getByRole("img", { name: "Pretzel" }).getAttribute("src")).toBe("/share/tok/journal-photo/p1");
    expect(within(list()).getByRole("list", { name: "Verdicts on Pretzel" })).toBeTruthy();
  });

  it("the open photo sits in a polaroid that hugs it", () => {
    renderBoard(withPhotos());
    fireEvent.click(screen.getByRole("button", { name: "Open photo of Pretzel" }));
    const image = within(list()).getByRole("img", { name: "Pretzel" });
    expect(image.getAttribute("src")).toBe("/share/tok/journal-photo/p1");
    expect(image.closest("[data-slot='polaroid-photo']")).not.toBeNull();
    expect(image).toHaveClass("w-auto", "max-h-[44svh]", "object-contain");
    expect(image).not.toHaveClass("object-cover");
    expect(image).not.toHaveClass("h-[44svh]");
    expect(screen.getByRole("button", { name: "Close photo" }).parentElement).toHaveClass("w-fit");
  });

  it("the close button and tapping the photo again both collapse it", () => {
    renderBoard(withPhotos());
    fireEvent.click(screen.getByRole("button", { name: "Open photo of Pretzel" }));
    fireEvent.click(screen.getByRole("button", { name: "Close photo" }));
    expect(screen.getByRole("button", { name: "Open photo of Pretzel" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Open photo of Pretzel" }));
    fireEvent.click(screen.getByRole("button", { name: "Close photo of Pretzel" }));
    expect(screen.getByRole("button", { name: "Open photo of Pretzel" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Close photo" })).toBeNull();
  });

  it("opening another Snack's photo closes the first", () => {
    renderBoard(withPhotos());
    fireEvent.click(screen.getByRole("button", { name: "Open photo of Pretzel" }));
    fireEvent.click(screen.getByRole("button", { name: "Open photo of Strudel" }));
    expect(screen.getAllByRole("button", { name: "Close photo" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Close photo of Strudel" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open photo of Pretzel" })).toBeTruthy();
  });

  it("an open photo stays open when the filter still lists it", () => {
    renderBoard(withPhotos());
    fireEvent.click(screen.getByRole("button", { name: "Open photo of Pretzel" }));
    fireEvent.click(screen.getByRole("button", { name: "Munich (2)" }));
    expect(screen.getByRole("button", { name: "Close photo" })).toBeTruthy();
  });

  it("arriving at #snack-<id> scrolls but does not open the photo", () => {
    window.location.hash = "#snack-sn1";
    renderBoard(withPhotos());
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Close photo" })).toBeNull();
  });

  it("a Snack without a photo has no open button", () => {
    renderBoard([sn3]);
    expect(screen.queryByRole("button", { name: /^Open photo of/ })).toBeNull();
  });
});
