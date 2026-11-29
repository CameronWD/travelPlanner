import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { linkMock } = vi.hoisted(() => ({ linkMock: vi.fn() }));
vi.mock("@/components/trip/day-entry-link", () => ({
  DayEntryLink: (p: { target: unknown; children: React.ReactNode }) => (
    <button type="button" onClick={() => linkMock(p.target)}>{p.children}</button>
  ),
}));

import { NextTransportCard } from "./next-transport-card";

const transport = { id: "t1", mode: "FLIGHT" };
const editor = { transports: { t1: transport } } as never;
const card = { id: "t1", mode: "FLIGHT" as const, serviceNumber: "QF1", fromLabel: "Sydney", toLabel: "Rome", depTimeLabel: "14:30", depZone: "CEST", isTomorrow: false };

describe("NextTransportCard", () => {
  it("renders its copy", () => {
    render(<NextTransportCard card={card} editor={editor} attachments={[]} />);
    expect(screen.getByText("Next transport")).toBeInTheDocument();
    expect(screen.getByText("QF1 · Sydney → Rome")).toBeInTheDocument();
    expect(screen.getByText("Departs 14:30 CEST")).toBeInTheDocument();
  });
  it("says Tomorrow when it leaves tomorrow", () => {
    render(<NextTransportCard card={{ ...card, isTomorrow: true }} editor={editor} attachments={[]} />);
    expect(screen.getByText("Tomorrow")).toBeInTheDocument();
    expect(screen.queryByText("Next transport")).toBeNull();
  });
  it("opens the Transport's details through DayEntryLink", async () => {
    render(<NextTransportCard card={card} editor={editor} attachments={[]} />);
    await userEvent.setup().click(screen.getByRole("button"));
    expect(linkMock).toHaveBeenCalledWith({ kind: "transport", transport });
  });
  it("shows what kind of leg it is with a mode tile, even with no service number", () => {
    render(<NextTransportCard card={{ ...card, mode: "TRAIN", serviceNumber: null }} editor={editor} attachments={[]} />);
    expect(screen.getByTestId("timeline-tile")).toBeInTheDocument();
    expect(screen.getByText("Train")).toBeInTheDocument();
    expect(screen.getByText("Sydney → Rome")).toBeInTheDocument();
  });
  it("lets a long name wrap inside the card rather than widen it", () => {
    render(<NextTransportCard card={{ ...card, fromLabel: "Aéroport de Paris-Charles-de-Gaulle Terminal 2E", toLabel: "Roma Fiumicino Leonardo da Vinci" }} editor={editor} attachments={[]} />);
    expect(screen.getByTestId("next-transport-card").className).toContain("min-w-0");
    expect(screen.getByText(/Charles-de-Gaulle/).className).toContain("break-words");
  });
});
