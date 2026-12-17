import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/trip/home/next-transport-card", () => ({
  NextTransportCard: (p: { card: { id: string } }) => React.createElement("div", { "data-testid": "transport" }, p.card.id),
}));
vi.mock("@/components/trip/home/tonight-compact-card", () => ({
  TonightCompactCard: (p: { card: { id: string }; label?: string }) => React.createElement("div", { "data-testid": "stay", "data-label": p.label ?? "" }, p.card.id),
}));

import { CompactCardsRow } from "./compact-cards-row";

const transportCard = { id: "tr1" } as never;
const stayCard = { id: "a1" } as never;
const shared = { editor: {} as never, attachmentsByTarget: {} };

describe("CompactCardsRow", () => {
  it("sets two cards side by side, and the stay card's label", () => {
    const { container } = render(<CompactCardsRow transportCard={transportCard} stayCard={stayCard} stayLabel="Tomorrow night" testId="row" {...shared} />);
    expect(screen.getByTestId("row")).toHaveClass("grid-cols-2");
    expect(screen.getByTestId("stay")).toHaveAttribute("data-label", "Tomorrow night");
    expect(container.textContent).toBe("tr1a1");
  });

  it("is one column with one card, and nothing with none", () => {
    const { rerender, container } = render(<CompactCardsRow transportCard={null} stayCard={stayCard} testId="row" {...shared} />);
    expect(screen.getByTestId("row")).toHaveClass("grid-cols-1");
    rerender(<CompactCardsRow transportCard={null} stayCard={null} testId="row" {...shared} />);
    expect(container.innerHTML).toBe("");
  });
});
