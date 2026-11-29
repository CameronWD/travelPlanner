import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as React from "react";
import { PlanBody, useRegisterPlanActions, type PlanActions } from "./plan-body";
import { PlanAddSheet } from "./plan-add-sheet";

vi.mock("@/components/booking-import/booking-import-sheet", () => ({
  BookingImportSheet: ({ open, forkId }: { open: boolean; forkId: string | null }) =>
    open ? <div data-testid="import-sheet" data-fork={forkId ?? ""} /> : null,
}));

function Registrar({ actions }: { actions: Partial<PlanActions> }) {
  useRegisterPlanActions(actions);
  return null;
}

function setup(ui: React.ReactElement) {
  const actions = { addStop: vi.fn(), newChapter: vi.fn(), suggestChapters: vi.fn() };
  render(
    <PlanBody initialOpen={[]} today="2030-01-01">
      <Registrar actions={actions} />
      {ui}
    </PlanBody>,
  );
  return actions;
}

const group = () => screen.queryByRole("group", { name: "What to add" });
const rows = () => Array.from(group()!.querySelectorAll("button")).map((b) => b.textContent);

describe("PlanAddSheet", () => {
  it("shows only Add a stop when neither flag is on", async () => {
    setup(<PlanAddSheet tripId="t1" chaptersEnabled={false} aiConfigured={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    expect(rows()).toEqual(["Add a stop"]);
  });

  it("shows every row when both flags are on", async () => {
    setup(<PlanAddSheet tripId="t1" chaptersEnabled aiConfigured />);
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    expect(rows()).toEqual(["Add a stop", "Import a booking", "New Chapter", "Suggest Chapters from countries"]);
  });

  it("Import follows aiConfigured, Chapters rows follow chaptersEnabled", async () => {
    setup(<PlanAddSheet tripId="t1" chaptersEnabled={false} aiConfigured />);
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    expect(rows()).toEqual(["Add a stop", "Import a booking"]);
  });

  it("picking Add a stop closes the sheet and calls addStop", async () => {
    const actions = setup(<PlanAddSheet tripId="t1" chaptersEnabled aiConfigured />);
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    await userEvent.click(group()!.querySelector("button")!);
    expect(actions.addStop).toHaveBeenCalledTimes(1);
    expect(group()).toBeNull();
  });

  it("picking Import opens the import sheet and closes this one", async () => {
    setup(<PlanAddSheet tripId="t1" forkId="f1" chaptersEnabled aiConfigured />);
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    await userEvent.click(screen.getByRole("button", { name: "Import a booking" }));
    expect(screen.getByTestId("import-sheet")).toHaveAttribute("data-fork", "f1");
    expect(group()).toBeNull();
  });

  it("picking the Chapter rows calls their actions", async () => {
    const actions = setup(<PlanAddSheet tripId="t1" chaptersEnabled aiConfigured />);
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    await userEvent.click(screen.getByRole("button", { name: "New Chapter" }));
    expect(actions.newChapter).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    await userEvent.click(screen.getByRole("button", { name: "Suggest Chapters from countries" }));
    expect(actions.suggestChapters).toHaveBeenCalledTimes(1);
  });
});
