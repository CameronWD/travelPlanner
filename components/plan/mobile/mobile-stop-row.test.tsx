import type * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MobileStopRow, type MobileStopRowProps } from "./mobile-stop-row";
import { PLAN_RANGE_DASH } from "@/lib/plan/plan-model";

const DATED = {
  id: "par", name: "Paris", country: "France", timezone: "Europe/Paris",
  arriveDate: "2026-12-10", departDate: "2026-12-15",
  nights: null, pinned: false, chapterId: null, sortOrder: 0, notes: null, lat: null, lng: null,
};
const ROUGH = { ...DATED, id: "mun", name: "Munich", arriveDate: null, departDate: null, nights: 5, timezone: null };
const COVERED = { kind: "covered" as const, name: "The Hoxton", totalNights: 5, coveredNights: 5, extra: 0, checkInTime: null };
const NONE = { kind: "none" as const, name: null, totalNights: 5, coveredNights: 0, extra: 0, checkInTime: null };

function renderRow(p: Partial<MobileStopRowProps> = {}) {
  const props: MobileStopRowProps = {
    stop: DATED, number: 1, stay: COVERED, plansCount: 9, onOpen: vi.fn(), ...p,
  };
  return { props, ...render(<MobileStopRow {...props} />) };
}

describe("MobileStopRow Today", () => {
  it("carries a Today chip only when it is the current Stop", () => {
    const { unmount } = renderRow();
    expect(screen.queryByText("Today")).toBeNull();
    unmount();
    renderRow({ isToday: true });
    expect(screen.getByText("Today")).toBeInTheDocument();
  });
});

describe("MobileStopRow (PLAN.md §7.1)", () => {
  it("a dated row: whole-row tap target, tile, name, stay summary, dates and nights pill", () => {
    const { container } = renderRow();
    const row = screen.getByRole("button", { name: "Open Paris" });
    expect(row).toHaveAttribute("id", "m-stop-par");
    expect(row).toHaveAttribute("data-mobile-stop-id", "par");
    expect(row.className).toMatch(/min-h-16/);
    expect(row.className).toMatch(/rounded-lg/);
    expect(row.className).toMatch(/border-2/);
    expect(row.className).toMatch(/shadow-hard-3/);

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Paris").className).toMatch(/text-title/);
    expect(screen.getByText(/The Hoxton · 9 plans/)).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeTruthy();
    expect(screen.getByText(`10${PLAN_RANGE_DASH}15 Dec`, { normalizer: (t) => t })).toBeInTheDocument();
    expect(screen.getByText("5 nights")).toBeInTheDocument();
  });

  it("the number badge is the shared StopBadge at 36px, in the Stop's own colour, dashed and grey when rough", () => {
    const { unmount } = renderRow();
    const dated = screen.getByText("1");
    expect(dated).toHaveClass("grid", "size-9", "shrink-0", "rounded-xl", "border-2", "font-display", "text-body", "font-extrabold", "text-on-accent", "bg-hue-sky");
    expect(dated).not.toHaveClass("size-10", "text-title");
    unmount();
    renderRow({ stop: ROUGH, number: 2 });
    expect(screen.getByText("2")).toHaveClass("size-9", "border-dashed", "bg-muted", "text-foreground");
  });

  it("the date column keeps a floor and a cap, so the stay line truncates first and the nights pill never leaves its column", () => {
    renderRow();
    expect(screen.getByText("Paris").parentElement!.className).toContain("flex-1");
    const column = screen.getByText(`10${PLAN_RANGE_DASH}15 Dec`, { normalizer: (t) => t }).parentElement!;
    expect(column.className).toContain("min-w-[4.5rem]");
    expect(column.className).toContain("max-w-[40%]");
    expect(column.className).not.toContain("shrink-[100]");
    expect(screen.getByText(`10${PLAN_RANGE_DASH}15 Dec`, { normalizer: (t) => t }).className).toContain("truncate");
  });

  it("stay.kind === 'none': coral 'No bed yet · n plans'", () => {
    renderRow({ stay: NONE, plansCount: 4 });
    const summary = screen.getByText("No bed yet · 4 plans");
    expect(summary.className).toMatch(/text-coral-text/);
  });

  it("says 1 plan, not 1 plans", () => {
    renderRow({ stay: NONE, plansCount: 1 });
    expect(screen.getByText("No bed yet · 1 plan")).toBeInTheDocument();
  });

  it("a rough row: dashed, no card background/shadow, no subtitle, Rough + ~5 nights, dragProps spread", () => {
    const { container } = renderRow({
      stop: ROUGH,
      stay: null,
      plansCount: 0,
      dragProps: { "aria-roledescription": "sortable" } as React.HTMLAttributes<HTMLButtonElement>,
    });
    const row = screen.getByRole("button", { name: "Open Munich" });
    expect(row.className).toMatch(/border-dashed/);
    expect(row.className).toContain("bg-background");
    expect(row.className).not.toMatch(/shadow-hard-3/);
    expect(row).toHaveAttribute("aria-roledescription", "sortable");
    expect(screen.queryByText("Drag to reorder")).not.toBeInTheDocument();
    expect(row.querySelectorAll("span.truncate.text-meta")).toHaveLength(0);
    expect(screen.getByText("Rough")).toBeInTheDocument();
    expect(screen.getByText("~5 nights")).toBeInTheDocument();
    expect(container).toBeTruthy();
  });

  it("clicking the row calls onOpen", async () => {
    const onOpen = vi.fn();
    renderRow({ onOpen });
    await userEvent.click(screen.getByRole("button", { name: "Open Paris" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("uses no banned soft classes", () => {
    const { container } = renderRow();
    expect(container.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });

  it("a one-night stay reads '1 night'", () => {
    renderRow({ stop: { ...DATED, id: "one", name: "Lyon", arriveDate: "2026-10-11", departDate: "2026-10-12" } });
    expect(screen.getByText("1 night")).toBeInTheDocument();
  });

  it("a same-day stop reads 'Same day' with no 0 nights pill, like the desktop row (LA-187)", () => {
    renderRow({ stop: { ...DATED, id: "apo", name: "Apollo Bay", arriveDate: "2026-10-11", departDate: "2026-10-11" } });
    expect(screen.getByText("Same day")).toBeInTheDocument();
    expect(screen.queryByText("11–11 Oct")).not.toBeInTheDocument();
    expect(screen.queryByText("0 nights")).not.toBeInTheDocument();
    // A normal stay is untouched.
    expect(screen.queryByText(`10${PLAN_RANGE_DASH}15 Dec`, { normalizer: (t) => t })).not.toBeInTheDocument();
  });
});

describe("MobileStopRow, a Surprise (CONTEXT.md Surprise)", () => {
  it("shows the Surprise badge under the name", () => {
    renderRow({ stop: { ...DATED, surprise: { plannerId: "cam", plannerName: "Cam", forIds: ["me"], forNames: ["Me"], youAreSurprised: true } } });
    expect(screen.getByTitle("Surprise, planned by Cam")).toHaveTextContent("Surprise, planned by Cam");
  });
});

describe("MobileStopRow, busy", () => {
  it("is marked busy and dimmed while its Stop's action is in flight", () => {
    renderRow({ isPending: true });
    const row = screen.getByRole("button", { name: "Open Paris" });
    expect(row).toHaveAttribute("aria-busy", "true");
    expect(row).toHaveClass("pointer-events-none", "opacity-60");
  });

  it("is not marked busy otherwise", () => {
    renderRow();
    expect(screen.getByRole("button", { name: "Open Paris" })).not.toHaveAttribute("aria-busy");
  });
});
