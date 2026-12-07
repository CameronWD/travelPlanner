import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { SnackPerson, SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { stubPendingImages } from "@/test/helpers/pending-images";
import { SnackScoreboardSheet } from "./snack-scoreboard-sheet";

stubPendingImages();

const ana: SnackPerson = { id: "u1", name: "Ana", image: null };
const MUNICH = { id: "s1", name: "Munich" };
const VIENNA = { id: "s2", name: "Vienna" };

function snack(id: string, name: string, stop: SnackView["stop"], combined: number | null): SnackView {
  return {
    id,
    date: "2026-12-01",
    name,
    where: "",
    stop,
    stopOptions: [],
    photo: null,
    addedBy: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    verdicts: combined === null ? [] : [{ author: ana, mine: false, hidden: false as const, score: combined, comment: "" }],
    myVerdict: null,
    waitingOnMe: false,
    qualifies: combined !== null,
    combined,
    spread: combined === null ? null : 0,
  };
}

const snacks = [
  snack("a", "Pretzel", MUNICH, 6),
  snack("b", "Strudel", VIENNA, 9),
  snack("c", "Mystery", MUNICH, null),
];
const chips: ShareSnackChip[] = [
  { key: "s1", label: "Munich", count: 2 },
  { key: "s2", label: "Vienna", count: 1 },
];

const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;
afterEach(() => scrollIntoView.mockClear());

const renderSheet = (over: Partial<Parameters<typeof SnackScoreboardSheet>[0]> = {}) =>
  render(<SnackScoreboardSheet snacks={snacks} chips={chips} open onOpenChange={() => {}} focusSnackId={null} {...over} />);

const rowNames = () =>
  within(screen.getByRole("list", { name: "All snacks" }))
    .getAllByRole("heading", { level: 3 })
    .map((h) => h.textContent);

describe("SnackScoreboardSheet", () => {
  it("renders no list while closed", () => {
    renderSheet({ open: false });
    expect(screen.queryByRole("list", { name: "All snacks" })).toBeNull();
  });

  it("opens with a title, All pressed, and rows best first with pending last", () => {
    renderSheet();
    expect(screen.getByRole("dialog", { name: "Snack scoreboard" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    expect(rowNames()).toEqual(["Strudel", "Pretzel", "Mystery"]);
    expect(screen.getByText("Verdicts pending")).toBeTruthy();
  });

  it("filters by a Stop chip", () => {
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Vienna (1)" }));
    expect(rowNames()).toEqual(["Strudel"]);
  });

  it("resets the filter to All when reopened", () => {
    const { rerender } = renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Vienna (1)" }));
    const props = { snacks, chips, onOpenChange: () => {}, focusSnackId: null };
    rerender(<SnackScoreboardSheet {...props} open={false} />);
    rerender(<SnackScoreboardSheet {...props} open />);
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    expect(rowNames()).toHaveLength(3);
  });

  it("scrolls the focused Snack's row into view", () => {
    renderSheet({ focusSnackId: "b" });
    const row = document.querySelector('[data-snack-row="b"]')!;
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(row);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });

  it("does not scroll when nothing is focused", () => {
    renderSheet();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls in one place", () => {
    renderSheet();
    const dialog = screen.getByRole("dialog", { name: "Snack scoreboard" });
    const scrollers = dialog.querySelectorAll(".overflow-y-auto");
    expect(scrollers).toHaveLength(1);
    const list = screen.getByRole("list", { name: "All snacks" });
    expect(scrollers[0].contains(list)).toBe(true);
    expect(list.parentElement).toBe(scrollers[0]);
    expect(list.className).not.toMatch(/(^|\s)(pb|py|px|p)-/);
  });

  it("reports close from the close button", () => {
    const onOpenChange = vi.fn();
    renderSheet({ onOpenChange });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
