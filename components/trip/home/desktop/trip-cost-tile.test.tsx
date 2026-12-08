import type { Route } from "next";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TripCostTile } from "./trip-cost-tile";

type Props = Parameters<typeof TripCostTile>[0];

function renderTile(overrides: Partial<Props> = {}) {
  return render(
    <TripCostTile
      href={"/trips/t1/budget" as Route}
      hasCover
      costTotalMinor={1_110_000}
      costCount={4}
      paidTotalMinor={400_000}
      currency="AUD"
      nextPayment={{ amountMinor: 11_520, currency: "AUD", homeMinor: 11_520, label: "Kuta pool villa", dueDate: "2026-12-01" }}
      {...overrides}
    />,
  );
}

describe("TripCostTile", () => {
  it("has a Trip cost h2, the abbreviated total and the paid progress bar", () => {
    renderTile();
    expect(screen.getByRole("heading", { level: 2, name: "Trip cost" })).toBeInTheDocument();
    expect(screen.queryByText(/shared pot/i)).toBeNull();
    expect(screen.getByText("$11.1k")).toBeInTheDocument();
    expect(screen.getByText("planned so far")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Paid" });
    expect(bar).toHaveAttribute("aria-valuenow", "36");
    expect(screen.getByText(/paid · 36%/)).toBeInTheDocument();
  });

  it("shows the next payment with 2 decimals and a day-label due date", () => {
    renderTile();
    expect(screen.getByText(/\$115\.20/)).toBeInTheDocument();
    expect(screen.getByText(/Kuta pool villa/)).toBeInTheDocument();
    expect(screen.getByText("Due Tue 1 Dec")).toBeInTheDocument();
  });

  it("uses the same content in the no-photo (two-column) layout", () => {
    renderTile({ hasCover: false });
    expect(screen.getByText("$115.20")).toBeInTheDocument();
    expect(screen.getByText("Kuta pool villa")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Paid" })).toBeInTheDocument();
  });

  it("is not the empty state when every Cost was refunded in full", () => {
    renderTile({ costTotalMinor: 0, costCount: 2, paidTotalMinor: 0, nextPayment: null });
    expect(screen.queryByRole("link", { name: "Add your first cost" })).toBeNull();
  });

  it("shows $0 and an 'Add your first cost' link, with no bar, when nothing is costed", () => {
    renderTile({ costTotalMinor: 0, costCount: 0, paidTotalMinor: 0, nextPayment: null });
    expect(screen.getByText("$0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add your first cost" })).toHaveAttribute("href", "/trips/t1/budget");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText(/paid ·/)).toBeNull();
  });

  it("shows totals under 1,000 in full with 2 decimals", () => {
    renderTile({ costTotalMinor: 95_050, paidTotalMinor: 11_520 });
    expect(screen.getByText("$950.50")).toBeInTheDocument();
    expect(screen.getByText(/\$115\.20 paid/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Trip cost: \$950\.50 planned/ })).toBeInTheDocument();
  });

  it("uses the narrow symbol for the next payment, like the total", () => {
    renderTile({ currency: "EUR", nextPayment: { amountMinor: 11_520, currency: "EUR", homeMinor: 11_520, label: "Villa", dueDate: "2026-12-01" } });
    expect(screen.getByText("€115.20")).toBeInTheDocument();
    expect(screen.getByText("Villa")).toBeInTheDocument();
  });

  it.each([true, false])("shows a foreign next payment in Home currency with the original beneath (hasCover %s)", (hasCover) => {
    const { container } = renderTile({
      hasCover,
      nextPayment: { amountMinor: 12_000, currency: "EUR", homeMinor: 19_800, label: "Hotel Kaiser", dueDate: "2026-12-03" },
    });
    expect((container.textContent ?? "").replace(/\u00a0/g, " ")).toContain("$198.00€120.00");
    const due = screen.getByText(/^Due /);
    expect(due.textContent).toBe("Due Thu 3 Dec");
    expect(due.textContent).not.toContain("€");
  });

  it.each([true, false])("puts the original on its own small line, never clipped (hasCover %s)", (hasCover) => {
    renderTile({
      hasCover,
      nextPayment: { amountMinor: 100_000_000, currency: "IDR", homeMinor: 9_500_000_000_000, label: "Villa", dueDate: "2026-12-03" },
    });
    const original = screen.getByText((t) => t.replace(/\u00a0/g, " ") === "Rp 1,000,000");
    const main = screen.getByText((t) => t.replace(/\u00a0/g, " ").startsWith("$95,000,000,000"));
    expect(original).not.toBe(main);
    expect(original).toHaveClass("text-meta");
    expect(original).not.toHaveClass("truncate");
    expect(main).not.toHaveClass("truncate");
    expect(main).toHaveClass("break-words");
    expect(main.textContent).not.toContain("Rp");
  });

  it("shows the currency code on the original when it shares the Home symbol", () => {
    const { container } = renderTile({
      nextPayment: { amountMinor: 15_000, currency: "USD", homeMinor: 24_750, label: "Rental car", dueDate: "2026-12-03" },
    });
    expect((container.textContent ?? "").replace(/\u00a0/g, " ")).toContain("$247.50USD 150.00");
  });

  it.each([true, false])("shows a foreign next payment in its own currency when there is no rate (hasCover %s)", (hasCover) => {
    const { container } = renderTile({
      hasCover,
      nextPayment: { amountMinor: 12_000, currency: "EUR", homeMinor: null, label: "Hotel Kaiser", dueDate: "2026-12-03" },
    });
    const text = (container.textContent ?? "").replace(/\u00a0/g, " ");
    expect(text).toContain("€120.00");
    expect(text).not.toContain("(");
  });

  it.each([true, false])("wraps the next payment name to two lines (hasCover %s)", (hasCover) => {
    renderTile({
      hasCover,
      nextPayment: { amountMinor: 12_000, currency: "EUR", homeMinor: 19_800, label: "Long hotel name", dueDate: "2026-12-03" },
    });
    const name = screen.getByText(/Long hotel name/);
    expect(name).toHaveClass("line-clamp-2");
    expect(name).not.toHaveClass("truncate");
  });

  it("keeps the payment name from growing in the stacked no-photo column (class-level)", () => {
    renderTile({ hasCover: false });
    expect(screen.getByText("Kuta pool villa")).toHaveClass("flex-none");
  });

  it.each([true, false])("ends where its content ends (hasCover %s)", (hasCover) => {
    const { container } = renderTile({ hasCover });
    expect(container.firstElementChild).not.toHaveClass("h-full");
    expect(container.querySelector(".mt-auto")).toBeNull();
  });

  it("says 'Nothing due' when there is no upcoming payment", () => {
    renderTile({ nextPayment: null });
    expect(screen.getByText("Nothing due")).toBeInTheDocument();
  });

  it("links the whole tile to Money", () => {
    renderTile();
    expect(screen.getByRole("link", { name: /open money/i })).toHaveAttribute("href", "/trips/t1/budget");
  });

  it("reads 99%, not 100%, while money is still owed (TB-09)", () => {
    renderTile({ costTotalMinor: 100_000, paidTotalMinor: 99_600 });
    expect(screen.getByRole("progressbar", { name: "Paid" })).toHaveAttribute("aria-valuenow", "99");
    expect(screen.getByText(/paid · 99%/)).toBeInTheDocument();
  });
  it.each([true, false])("hasCover=%s: the tile never shrinks below its content or hides what overflows (spec 2026-12-02 D1)", (hasCover) => {
    const { container } = renderTile({ hasCover });
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.className).not.toMatch(/(^|\s)(overflow-hidden|min-h-0)(\s|$)/);
  });
});
