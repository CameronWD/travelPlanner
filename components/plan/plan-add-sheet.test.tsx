import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PlanBody, useRegisterPlanActions, type PlanActions } from "./plan-body";
import { PlanAddSheet } from "./plan-add-sheet";

function Registrar({ actions }: { actions: Partial<PlanActions> }) {
  useRegisterPlanActions(actions);
  return null;
}

function setup(ui: React.ReactElement) {
  const actions = { addStop: vi.fn() };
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
  it("offers Add a stop", async () => {
    setup(<PlanAddSheet />);
    await userEvent.click(screen.getByRole("button", { name: "Add to the plan" }));
    expect(rows()).toEqual(["Add a stop"]);
  });

  it("picking Add a stop closes the sheet and calls addStop", async () => {
    const actions = setup(<PlanAddSheet />);
    await userEvent.click(screen.getByRole("button", { name: "Add to the plan" }));
    await userEvent.click(group()!.querySelector("button")!);
    expect(actions.addStop).toHaveBeenCalledTimes(1);
    expect(group()).toBeNull();
  });

  it("the round + is named for the sheet it opens", () => {
    setup(<PlanAddSheet />);
    expect(screen.getByRole("button", { name: "Add to the plan" })).toBeInTheDocument();
  });

  it("when the form a row opened closes, focus returns to the round +", async () => {
    function StopForm() {
      const [open, setOpen] = React.useState(false);
      useRegisterPlanActions({ addStop: () => setOpen(true) });
      return (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogTitle>New stop</DialogTitle>
          </DialogContent>
        </Dialog>
      );
    }
    render(
      <PlanBody initialOpen={[]} today="2030-01-01">
        <StopForm />
        <PlanAddSheet />
      </PlanBody>,
    );
    const user = userEvent.setup();
    const plus = screen.getByRole("button", { name: "Add to the plan" });
    await user.click(plus);
    await user.click(group()!.querySelector("button")!);
    expect(await screen.findByRole("dialog", { name: "New stop" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(plus));
  });
});
