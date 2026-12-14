import { render, screen, within, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { viewVerdicts, type RawVerdict, type SnackView } from "@/lib/snacks";
import { formatLongDate } from "@/lib/dates";
import type { OutboxItem } from "@/lib/outbox/types";
import { OutboxContext, type Outbox } from "@/components/outbox/outbox-context";

vi.mock("@/components/snacks/snack-card", () => ({
  SnackCard: ({ snack }: { snack: SnackView }) => <article data-testid="snack">{snack.name}</article>,
}));
vi.mock("@/components/snacks/pending-snack-card", () => ({
  PendingSnackCard: ({ item }: { item: Extract<OutboxItem, { kind: "snack" }> }) => <article data-testid="snack">{item.snack.name}</article>,
}));
vi.mock("@/components/snacks/snack-form-sheet", () => ({
  SnackFormSheet: ({ open, date }: { open: boolean; date: string }) => (open ? <div role="dialog" data-date={date} /> : null),
}));

import { SnacksBoard, type SnacksBoardProps } from "./snacks-board";

const ME = { id: "u1", name: "Cam", image: null };
const XANNI = { id: "u2", name: "Xanni", image: null };

let seq = 0;
function snack(name: string, date: string, raw: RawVerdict[], createdAt?: string): SnackView {
  seq += 1;
  return {
    id: `s${seq}`,
    date,
    name,
    where: "",
    stop: null,
    stopOptions: [],
    photo: null,
    addedBy: ME,
    createdAt: createdAt ?? `${date}T${String(10 + (seq % 10)).padStart(2, "0")}:00:00.000Z`,
    ...viewVerdicts(raw, ME.id),
  };
}

const both = (mine: number, theirs: number): RawVerdict[] => [
  { author: ME, score: mine, comment: "" },
  { author: XANNI, score: theirs, comment: "" },
];

function waiting(id: string, name: string, status: OutboxItem["status"] = "waiting"): OutboxItem {
  return {
    kind: "snack",
    id,
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status,
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snack: { date: "2026-12-05", name, where: "", stopId: null },
    photo: null,
    verdict: null,
  };
}

let outbox: Outbox;

function renderBoard(snacks: SnackView[], overrides: Partial<SnacksBoardProps> = {}, items: OutboxItem[] = []) {
  outbox = { userId: "u1", items, enqueue: vi.fn(), update: vi.fn(), discard: vi.fn(), retry: vi.fn(), sendNow: vi.fn(), pruneSeen: vi.fn() };
  return render(
    <OutboxContext.Provider value={outbox}>
      <SnacksBoard
        tripId="t1"
        slug="xmas"
        viewerId={ME.id}
        eyebrow="Christmas in Europe"
        snacks={snacks}
        addDate="2026-12-05"
        dates={["2026-12-04", "2026-12-05"]}
        stopOptionsByDate={{ "2026-12-04": [], "2026-12-05": [] }}
        {...overrides}
      />
    </OutboxContext.Provider>,
  );
}

const names = (container: HTMLElement) => within(container).getAllByTestId("snack").map((el) => el.textContent);
const everySection = () => screen.getByRole("region", { name: "Every snack" });

describe("SnacksBoard", () => {
  it("counts snacks and those waiting on the viewer", () => {
    const waiting = Array.from({ length: 4 }, (_, i) => snack(`W${i}`, "2026-12-05", []));
    const scored = Array.from({ length: 19 }, (_, i) => snack(`S${i}`, "2026-12-04", [{ author: ME, score: 6, comment: "" }]));
    renderBoard([...waiting, ...scored]);
    expect(screen.getByText("23 snacks · 4 waiting on you")).toBeInTheDocument();
  });

  it("says 1 snack and drops the waiting half at zero", () => {
    renderBoard([snack("Pretzel", "2026-12-05", [{ author: ME, score: 7, comment: "" }])]);
    expect(screen.getByText("1 snack")).toBeInTheDocument();
    expect(screen.queryByText(/waiting on you/)).not.toBeInTheDocument();
  });

  it("lists unscored Snacks under Waiting on you and hides the section when none", () => {
    const { unmount } = renderBoard([
      snack("Old waiting", "2026-12-04", [{ author: XANNI, score: 9, comment: "" }], "2026-12-04T09:00:00.000Z"),
      snack("Scored", "2026-12-05", [{ author: ME, score: 5, comment: "" }]),
      snack("New waiting", "2026-12-05", [], "2026-12-05T20:00:00.000Z"),
    ]);
    expect(names(screen.getByRole("region", { name: "Waiting on you" }))).toEqual(["New waiting", "Old waiting"]);
    unmount();

    renderBoard([snack("Scored", "2026-12-05", [{ author: ME, score: 5, comment: "" }])]);
    expect(screen.queryByRole("region", { name: "Waiting on you" })).not.toBeInTheDocument();
  });

  it("groups by day under Newest and drops the day headings under Best", async () => {
    const user = userEvent.setup();
    renderBoard([
      snack("Lebkuchen", "2026-12-04", both(9, 9), "2026-12-04T10:00:00.000Z"),
      snack("Pretzel", "2026-12-05", both(4, 5), "2026-12-05T10:00:00.000Z"),
      snack("Late Stollen", "2026-12-04", both(6, 7), "2026-12-05T21:00:00.000Z"),
    ]);
    const section = everySection();
    const days = within(section).getAllByRole("heading", { level: 3 });
    expect(days.map((h) => h.textContent)).toEqual([formatLongDate("2026-12-05"), formatLongDate("2026-12-04")]);
    expect(within(days[0]).getByRole("link")).toHaveAttribute("href", "/trips/xmas/day/2026-12-05");
    expect(names(section)).toEqual(["Pretzel", "Late Stollen", "Lebkuchen"]);

    await user.click(within(section).getByRole("radio", { name: "Best" }));
    expect(within(section).queryAllByRole("heading", { level: 3 })).toHaveLength(0);
  });

  it("re-orders when the sort changes", async () => {
    const user = userEvent.setup();
    renderBoard([
      snack("Lebkuchen", "2026-12-04", both(9, 9), "2026-12-04T10:00:00.000Z"),
      snack("Pretzel", "2026-12-05", both(2, 8), "2026-12-05T10:00:00.000Z"),
      snack("Stollen", "2026-12-05", both(4, 4), "2026-12-05T12:00:00.000Z"),
      snack("Unscored", "2026-12-05", [{ author: XANNI, score: 1, comment: "" }], "2026-12-05T13:00:00.000Z"),
    ]);
    const section = everySection();
    expect(within(section).getByRole("radio", { name: "Newest" })).toHaveAttribute("aria-checked", "true");

    await user.click(within(section).getByRole("radio", { name: "Best" }));
    expect(names(section)).toEqual(["Lebkuchen", "Pretzel", "Stollen", "Unscored"]);
    await user.click(within(section).getByRole("radio", { name: "Worst" }));
    expect(names(section)).toEqual(["Stollen", "Pretzel", "Lebkuchen", "Unscored"]);
    await user.click(within(section).getByRole("radio", { name: "Most divisive" }));
    expect(names(section)).toEqual(["Pretzel", "Stollen", "Lebkuchen", "Unscored"]);
  });

  it("shortens the divisive sort to Divisive below sm and keeps one accessible name", () => {
    renderBoard([snack("Pretzel", "2026-12-05", both(2, 8), "2026-12-05T10:00:00.000Z")]);
    const radio = within(everySection()).getByRole("radio", { name: "Most divisive" });
    expect(radio).toHaveAttribute("aria-label", "Most divisive");
    expect(within(radio).getByText("Divisive")).toHaveClass("sm:hidden");
    expect(within(radio).getByText("Most divisive")).toHaveClass("hidden", "sm:inline");
  });

  it("lists waiting Snacks first", async () => {
    const user = userEvent.setup();
    const pretzel = snack("Pretzel", "2026-12-05", both(4, 5));
    renderBoard([pretzel], {}, [waiting("cw1", "Strudel"), waiting(pretzel.id, "Pretzel", "sent")]);
    expect(names(everySection())).toEqual(["Strudel", "Pretzel"]);
    await user.click(within(everySection()).getByRole("radio", { name: "Best" }));
    expect(names(everySection())).toEqual(["Strudel", "Pretzel"]);
  });

  it("calls pruneSeen with the server ids", () => {
    const pretzel = snack("Pretzel", "2026-12-05", [{ author: ME, score: 6, comment: "" }]);
    const strudel = snack("Strudel", "2026-12-04", []);
    renderBoard([pretzel, strudel], {}, [waiting(pretzel.id, "Pretzel", "sent")]);
    expect(outbox.pruneSeen).toHaveBeenLastCalledWith([pretzel.id, strudel.id]);
  });

  it("shows waiting Snacks instead of the empty state", () => {
    renderBoard([], {}, [waiting("cw1", "Strudel")]);
    expect(screen.queryByText("No snacks yet.")).not.toBeInTheDocument();
    expect(names(everySection())).toEqual(["Strudel"]);
  });

  it("shows the empty state with no Snacks", async () => {
    const user = userEvent.setup();
    renderBoard([]);
    expect(screen.getByText("No snacks yet.")).toBeInTheDocument();
    expect(screen.getByText("Add the first thing you try.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Every snack" })).not.toBeInTheDocument();
    expect(screen.queryByText(/0 snacks/)).not.toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Add a snack" })[0]);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-date", "2026-12-05");
  });
});

describe("SnacksBoard: a day heading (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    renderBoard([snack("Pretzel", "2026-12-05", both(4, 5), "2026-12-05T10:00:00.000Z")]);
    const link = within(within(everySection()).getAllByRole("heading", { level: 3 })[0]).getByRole("link");
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});
