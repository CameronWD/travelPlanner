import type { Route } from "next";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { countdownFor } from "@/lib/countdown";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/cover", () => ({
  setTripCover: vi.fn(),
  removeTripCover: vi.fn(),
  setCoverFocal: vi.fn(),
}));

const { CountdownTile } = await import("@/components/trip/home/desktop/countdown-tile");

type Props = Parameters<typeof CountdownTile>[0];

function renderTile(overrides: Partial<Props> = {}) {
  return render(
    <CountdownTile
      href={"/trips/trip-1/plan" as Route}
      status="PLANNING"
      countdown={{ kind: "sleeps", n: 68, unit: "sleeps" }}
      firstLeg="Fri 4 Dec · Sydney → Denpasar, Bali"
      cover={null}
      tripId="trip-1"
      {...overrides}
    />,
  );
}

const COVER = { url: "/api/trips/trip-1/cover?v=k1", aspect: 0.75 };

describe("CountdownTile", () => {
  it("has a hidden Countdown h2 and reads the number as '68 sleeps to go'", () => {
    renderTile();
    const h2 = screen.getByRole("heading", { level: 2, name: "Countdown" });
    expect(h2).toHaveClass("sr-only");
    expect(screen.getByLabelText("68 sleeps to go")).toHaveTextContent("68");
    expect(screen.getByText("PLANNING")).toBeInTheDocument();
    expect(screen.getByText("Fri 4 Dec · Sydney → Denpasar, Bali")).toBeInTheDocument();
  });

  it("keeps the tight line-heights on the number and its unit (tailwind-merge drops a leading-* placed before a text size)", () => {
    renderTile();
    const row = screen.getByRole("img", { name: "68 sleeps to go" });
    const numberLine = row.querySelector(".items-baseline") as HTMLElement;
    const [num, unit] = Array.from(numberLine.children) as HTMLElement[];
    expect(num.className).toContain("leading-[0.85]");
    expect(num.className).toContain("text-[96px]");
    expect(unit.className).toContain("leading-[1.02]");
  });

  it("renders the unit as one element and keeps the number clear of what is above it", () => {
    const { container } = renderTile();
    const row = screen.getByRole("img", { name: "68 sleeps to go" });
    const numberLine = row.querySelector(".items-baseline") as HTMLElement;
    expect(numberLine).toHaveClass("flex-wrap");
    expect(numberLine.children).toHaveLength(2);
    expect(numberLine.children[1]).toHaveTextContent("sleeps to go");
    expect(numberLine.children[1]).toHaveClass("whitespace-nowrap");
    expect(container.querySelector(".mt-auto.pt-4")).not.toBeNull();
  });

  it("links the whole tile to the Plan", () => {
    renderTile();
    const link = screen.getByRole("link", { name: /68 sleeps to go/ });
    expect(link).toHaveAttribute("href", "/trips/trip-1/plan");
  });

  it("reads weeks from 30 days out and sleeps under it, from the shared model", () => {
    const trip = { startDate: "2026-12-04", endDate: "2027-01-08" };
    const { unmount } = renderTile({ countdown: countdownFor({ ...trip, today: "2026-10-03" }) });
    expect(screen.getByLabelText("8 weeks to go")).toHaveTextContent("8");
    unmount();
    renderTile({ countdown: countdownFor({ ...trip, today: "2026-11-05" }) });
    expect(screen.getByLabelText("29 sleeps to go")).toHaveTextContent("29");
  });

  it("uses 'sleep' for one", () => {
    renderTile({ countdown: { kind: "sleeps", n: 1, unit: "sleep" } });
    expect(screen.getByLabelText("1 sleep to go")).toBeInTheDocument();
  });

  it("shows the polaroid photo at 176px, rotated, with a Change button, when there's a cover", () => {
    renderTile({ cover: COVER });
    const img = screen.getByRole("img", { name: "Trip cover" });
    expect(img).toHaveAttribute("sizes", "176px");
    expect(img.className).toContain("object-cover");
    const polaroid = img.closest("[data-polaroid]") as HTMLElement;
    expect(polaroid.className).toContain("rotate-[4deg]");
    expect(polaroid.className).toContain("w-[176px]");
    expect(within(polaroid).getByRole("button", { name: /Change/ })).toBeInTheDocument();
    expect(screen.queryByText("+ Add a photo")).toBeNull();
  });

  it("offers a dashed '+ Add a photo' pill instead of a placeholder with no cover", () => {
    renderTile();
    const add = screen.getByRole("button", { name: "+ Add a photo" });
    expect(add.className).toContain("border-dashed");
    expect(add.className).toContain("whitespace-nowrap");
    expect(screen.queryByRole("img", { name: "Trip cover" })).toBeNull();
  });

  it("opens the existing cover uploader from '+ Add a photo'", async () => {
    const user = userEvent.setup();
    renderTile();
    await user.click(screen.getByRole("button", { name: "+ Add a photo" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Cover photo")).toBeInTheDocument();
  });

  it("shows 'Pick your dates' for a date-less trip", () => {
    renderTile({ countdown: { kind: "no-dates" }, firstLeg: null });
    expect(screen.getByText("Pick your dates")).toBeInTheDocument();
    expect(screen.queryByText(/sleeps/)).toBeNull();
  });

  it("shows 'Today' on the day", () => {
    renderTile({ countdown: { kind: "today" } });
    expect(screen.getByText("Today")).toBeInTheDocument();
  });

  it("shows the day of the trip while travelling", () => {
    renderTile({ status: "TRAVELLING", countdown: { kind: "day", n: 5, of: 36 } });
    expect(screen.getByLabelText("Day 5 of 36")).toHaveTextContent("5");
    expect(screen.getByText("TRAVELLING")).toBeInTheDocument();
  });

  it("shows 'Back home' after the trip", () => {
    renderTile({ status: "HOME", countdown: { kind: "home" } });
    expect(screen.getByText("Back home")).toBeInTheDocument();
  });

  it("shows whatever Phase label it is given, uppercased by the chip (spec 2026-10-12 W9)", () => {
    renderTile({ status: "Final prep", countdown: { kind: "sleeps", n: 2, unit: "sleeps" } });
    const chip = screen.getByText("Final prep");
    expect(chip.className).toContain("text-label");
  });

  it("a rough month reads 'Sometime in April' in the number's place", () => {
    renderTile({ countdown: { kind: "rough-month", month: "April" } });
    expect(screen.getByRole("img", { name: "Sometime in April" })).toBeInTheDocument();
    expect(screen.getByText("Sometime in")).toBeInTheDocument();
    expect(screen.getByText("April")).toBeInTheDocument();
  });

  it("shows the stat tiles between the chip and the number, and nothing when there are none", () => {
    const { rerender } = renderTile({ stats: [{ label: "Nights", value: "35" }, { label: "Stops", value: "11" }] });
    const row = screen.getByRole("list", { name: "Trip at a glance" });
    expect(within(row).getAllByRole("listitem")).toHaveLength(2);
    expect(within(row).getByText("35")).toBeInTheDocument();
    expect(within(row).getByText("Nights")).toBeInTheDocument();
    rerender(<CountdownTile href={"/trips/trip-1/plan" as Route} status="PLANNING" countdown={{ kind: "sleeps", n: 68, unit: "sleeps" }} firstLeg={null} cover={null} tripId="trip-1" stats={[]} />);
    expect(screen.queryByRole("list", { name: "Trip at a glance" })).toBeNull();
  });

  const FOUR_STATS = [
    { label: "Nights", value: "35" },
    { label: "Stops", value: "11" },
    { label: "Countries", value: "3" },
    { label: "Chapters", value: "4" },
  ];

  it("with a photo, the stats are a column between the number block and the polaroid, shown only from the tile width where they fit (Feedback cmunprdsr000004l6da68grrp)", () => {
    renderTile({ cover: COVER, stats: FOUR_STATS });
    const list = screen.getByRole("list", { name: "Trip at a glance" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(list.className).toContain("flex-col");
    expect(list.className).toContain("hidden");
    expect(list.className).toContain("@[52rem]:flex");
    expect(list.className).not.toContain("flex-wrap");

    // DOM order: [left column] [stats] [polaroid].
    const left = list.previousElementSibling as HTMLElement;
    expect(within(left).getByText("PLANNING")).toBeInTheDocument();
    expect(within(left).getByRole("img", { name: "68 sleeps to go" })).toBeInTheDocument();
    expect(within(left).getByText("Fri 4 Dec · Sydney → Denpasar, Bali")).toBeInTheDocument();
    expect(within(left).queryByRole("list")).toBeNull();
    const right = list.nextElementSibling as HTMLElement;
    expect(right).toHaveAttribute("data-polaroid");

    // The tile itself is the container the column's width rule reads.
    const tile = screen.getByRole("heading", { level: 2, name: "Countdown" }).parentElement as HTMLElement;
    expect(tile.className).toContain("@container");
  });

  it("without a photo the stats stay a wrapping row under the chip, above the number", () => {
    renderTile({ stats: FOUR_STATS });
    const list = screen.getByRole("list", { name: "Trip at a glance" });
    expect(list.className).toContain("flex-wrap");
    expect(list.className).not.toContain("flex-col");
    expect(list.className).not.toContain("hidden");
    const above = list.previousElementSibling as HTMLElement;
    expect(within(above).getByText("PLANNING")).toBeInTheDocument();
    const below = list.nextElementSibling as HTMLElement;
    expect(within(below).getByRole("img", { name: "68 sleeps to go" })).toBeInTheDocument();
  });

  it("a word countdown (rough month) with a photo keeps the same column rule — one threshold for everyone", () => {
    renderTile({ cover: COVER, stats: FOUR_STATS, countdown: { kind: "rough-month", month: "September" } });
    const list = screen.getByRole("list", { name: "Trip at a glance" });
    expect(list.className).toContain("hidden");
    expect(list.className).toContain("@[52rem]:flex");
    expect(list.previousElementSibling).toHaveTextContent("September");
    expect(list.nextElementSibling).toHaveAttribute("data-polaroid");
  });

  it.each([
    ["without a photo", null],
    ["with a photo", COVER],
  ])("%s never shrinks below its content or hides what overflows, so the number is never clipped (spec 2026-12-02 D1)", (_, cover) => {
    renderTile({ cover, countdown: { kind: "day", n: 6, of: 36 }, stats: FOUR_STATS });
    const tile = screen.getByRole("heading", { level: 2, name: "Countdown" }).parentElement as HTMLElement;
    for (const el of [tile, ...tile.querySelectorAll<HTMLElement>("*")]) {
      if (el.closest("[data-polaroid]")) continue;
      expect(el.className).not.toMatch(/(^|\s)(overflow-hidden|min-h-0|h-full)(\s|$)/);
    }
  });
});
