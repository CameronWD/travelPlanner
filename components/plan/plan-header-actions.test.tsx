import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as React from "react";
import { PlanBody, useRegisterPlanActions, type PlanActions } from "./plan-body";
import { PlanFitStrip, PlanHeaderActions } from "./plan-header-actions";
import { summarizePlan } from "@/lib/plan-overview";

vi.mock("@/components/booking-import/booking-import-sheet", () => ({
  BookingImportButton: () => <button type="button">Import a booking</button>,
}));
vi.mock("@/components/trip/make-it-fit", () => ({ MakeItFit: () => null }));
vi.mock("@/server/actions/trips", () => ({ setTripHardEndDate: vi.fn() }));
vi.mock("@/components/plan/plan-mini-map", () => ({
  PlanMapDialog: ({ open }: { open: boolean }) => (open ? <div data-testid="map-dialog" /> : null),
}));

function Registrar({ actions }: { actions: Partial<PlanActions> }) {
  useRegisterPlanActions(actions);
  return null;
}

function setup(ui: React.ReactElement) {
  const actions = { addStop: vi.fn() };
  const utils = render(
    <PlanBody initialOpen={[]} today="2030-01-01">
      <Registrar actions={actions} />
      {ui}
    </PlanBody>,
  );
  return { actions, ...utils };
}

describe("PlanHeaderActions", () => {
  it("orders Import a booking, Add a stop", () => {
    setup(<PlanHeaderActions tripId="t1" aiConfigured />);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Import a booking", "Add a stop"]);
  });

  it("Add a stop is the ink primary and calls addStop", async () => {
    const { actions } = setup(<PlanHeaderActions tripId="t1" aiConfigured />);
    const add = screen.getByRole("button", { name: "Add a stop" });
    expect(add.className).toContain("shadow-pop");
    await userEvent.click(add);
    expect(actions.addStop).toHaveBeenCalledTimes(1);
  });

  it("offers Import a booking on the Plan", () => {
    setup(<PlanHeaderActions tripId="t1" aiConfigured />);
    expect(screen.getByRole("button", { name: "Import a booking" })).toBeInTheDocument();
  });

  it("no Import a booking without AI", () => {
    setup(<PlanHeaderActions tripId="t1" aiConfigured={false} />);
    expect(screen.queryByRole("button", { name: "Import a booking" })).toBeNull();
  });

  it("has no soft shadows, translucent cards or 70% borders", () => {
    const { container } = setup(<PlanHeaderActions tripId="t1" aiConfigured />);
    expect(container.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });
});

describe("PlanFitStrip", () => {
  const summary = summarizePlan({
    stops: [
      { id: "a", arriveDate: "2026-12-10", departDate: "2026-12-13", nights: null, pinned: false, sortOrder: 0 },
      { id: "b", arriveDate: "2026-12-13", departDate: "2026-12-16", nights: null, pinned: false, sortOrder: 1 },
    ],
    startDate: "2026-12-10",
    deadline: null,
  });
  const mapStop = (id: string, sortOrder: number) => ({ id, name: id, lat: 1, lng: sortOrder, arriveDate: "2026-12-10", departDate: "2026-12-13", sortOrder });

  it("the Map button opens the full route map with two or more stops", async () => {
    setup(<PlanFitStrip summary={summary} showSummary stops={[mapStop("a", 0), mapStop("b", 1)]} home={null} />);
    expect(screen.queryByTestId("map-dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /map/i }));
    expect(screen.getByTestId("map-dialog")).toBeInTheDocument();
  });

  it("offers no Map button with fewer than two stops", () => {
    setup(<PlanFitStrip summary={summary} showSummary stops={[mapStop("a", 0)]} home={null} />);
    expect(screen.queryByRole("button", { name: /map/i })).toBeNull();
  });
});
