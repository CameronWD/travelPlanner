import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { linkMock } = vi.hoisted(() => ({ linkMock: vi.fn() }));
vi.mock("@/components/trip/day-entry-link", () => ({
  DayEntryLink: (p: { target: unknown; children: React.ReactNode }) => (
    <button type="button" onClick={() => linkMock(p.target)}>{p.children}</button>
  ),
}));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));

import { TonightCompactCard } from "./tonight-compact-card";

const accommodation = { id: "a1", name: "Hotel Roma" };
const stopDateRange = { arriveDate: "2026-06-10", departDate: "2026-06-13" };
const editor = { accommodations: { a1: { accommodation, stopDateRange } } } as never;
const card = { id: "a1", name: "Hotel Roma", night: 1, of: 3, isCheckInDay: true, address: "1 Via Roma", checkInTime: "15:00", confirmation: "XYZ789", directionsHref: "https://maps.example/d" };

describe("TonightCompactCard", () => {
  it("renders its copy on the check-in day", () => {
    render(<TonightCompactCard card={card} editor={editor} attachments={[]} />);
    expect(screen.getByText("Tonight")).toBeInTheDocument();
    expect(screen.getByText("Hotel Roma")).toBeInTheDocument();
    expect(screen.getByText("night 1 of 3")).toBeInTheDocument();
    expect(screen.getByText("XYZ789")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy confirmation number" })).toBeInTheDocument();
    expect(screen.getByText("1 Via Roma")).toBeInTheDocument();
    expect(screen.getByText("Check-in from 15:00")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Directions" })).toHaveAttribute("href", "https://maps.example/d");
  });
  it("takes another label, for tomorrow night's stay", () => {
    render(<TonightCompactCard card={{ ...card, night: 2, isCheckInDay: false }} editor={editor} attachments={[]} label="Tomorrow night" />);
    expect(screen.getByText("Tomorrow night")).toBeInTheDocument();
    expect(screen.queryByText("Tonight")).toBeNull();
    expect(screen.getByRole("button", { name: "Tomorrow night Hotel Roma night 2 of 3" })).toBeInTheDocument();
  });
  it("is labelled Tonight by default", () => {
    render(<TonightCompactCard card={card} editor={editor} attachments={[]} />);
    expect(screen.getByRole("button", { name: "Tonight Hotel Roma night 1 of 3" })).toBeInTheDocument();
  });
  it("wears the stay lilac", () => {
    render(<TonightCompactCard card={card} editor={editor} attachments={[]} />);
    expect(screen.getByTestId("tonight-compact-card")).toHaveClass("bg-hue-lilac/15");
  });
  it("shows no address, check-in or directions on night 2", () => {
    render(<TonightCompactCard card={{ ...card, night: 2, isCheckInDay: false }} editor={editor} attachments={[]} />);
    expect(screen.getByText("night 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("XYZ789")).toBeInTheDocument();
    expect(screen.queryByText("1 Via Roma")).toBeNull();
    expect(screen.queryByText(/Check-in from/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Directions" })).toBeNull();
  });
  it("opens the Accommodation's details through DayEntryLink", async () => {
    render(<TonightCompactCard card={card} editor={editor} attachments={[]} />);
    await userEvent.setup().click(screen.getByText("Hotel Roma"));
    expect(linkMock).toHaveBeenCalledWith({ kind: "accommodation", accommodation, stopDateRange });
  });
});
