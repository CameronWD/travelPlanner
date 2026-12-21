import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlanBody, useRegisterPlanActions, type PlanActions } from "./plan-body";
import { PlanAddStopButton } from "./plan-add-stop-button";

function Registrar({ actions }: { actions: Partial<PlanActions> }) {
  useRegisterPlanActions(actions);
  return null;
}

describe("PlanAddStopButton", () => {
  it("adds a Stop on the first tap", async () => {
    const actions = { addStop: vi.fn() };
    render(
      <PlanBody initialOpen={[]} today="2030-01-01">
        <Registrar actions={actions} />
        <PlanAddStopButton />
      </PlanBody>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add a stop" }));
    expect(actions.addStop).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Add to the plan")).toBeNull();
  });
});
