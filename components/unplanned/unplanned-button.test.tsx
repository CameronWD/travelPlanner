import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";

vi.mock("@/components/outbox/outbox-context", () => ({
  useOutbox: () => ({ userId: "u1", items: [], enqueue: vi.fn(), update: vi.fn(), discard: vi.fn(), retry: vi.fn(), sendNow: vi.fn(), pruneSeen: vi.fn() }),
}));
vi.mock("@/components/ui/place-combobox", () => ({
  PlaceCombobox: (p: { value: string; onValueChange: (t: string) => void }) => (
    <input aria-label="What was it?" value={p.value} onChange={(e) => p.onValueChange(e.target.value)} />
  ),
}));

import { UnplannedButton } from "./unplanned-button";

describe("UnplannedButton", () => {
  it("opens the Something unplanned dialog", async () => {
    render(<UnplannedButton tripId="t1" date="2026-12-08" stopId="s1" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Something unplanned" }));
    expect(await screen.findByRole("dialog", { name: "Something unplanned" })).toBeInTheDocument();
  });
});
