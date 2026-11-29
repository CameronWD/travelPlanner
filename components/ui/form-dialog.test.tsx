import { describe, it, expect, vi } from "vitest";
import * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormDialog, useFormDirty } from "./form-dialog";
import { DialogClose, DialogFooter } from "./dialog";

function Counter({ seed }: { seed: string }) {
  const [value] = React.useState(seed);
  return <div data-testid="seed">{value}</div>;
}

describe("FormDialog", () => {
  it("renders the title and children when open", () => {
    render(
      <FormDialog open onOpenChange={() => {}} title="Add a stop" recordId={null}>
        <Counter seed="new" />
      </FormDialog>,
    );
    expect(screen.getByText("Add a stop")).toBeInTheDocument();
    expect(screen.getByTestId("seed")).toHaveTextContent("new");
  });

  it("remounts children (re-seeding state) when recordId changes", () => {
    const { rerender } = render(
      <FormDialog open onOpenChange={() => {}} title="Edit" recordId="a">
        <Counter seed="a" />
      </FormDialog>,
    );
    expect(screen.getByTestId("seed")).toHaveTextContent("a");

    rerender(
      <FormDialog open onOpenChange={() => {}} title="Edit" recordId="b">
        <Counter seed="b" />
      </FormDialog>,
    );
    expect(screen.getByTestId("seed")).toHaveTextContent("b");
  });
});

function NameForm() {
  const [name, setName] = React.useState("");
  useFormDirty({ name });
  return <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />;
}

describe("FormDialog dirty guard (spec 2026-10-06 §M)", () => {
  it("an untouched form closes on Escape", async () => {
    const onOpenChange = vi.fn();
    render(<FormDialog open onOpenChange={onOpenChange} title="Add a stop"><NameForm /></FormDialog>);
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a dirty form asks first; Keep editing keeps the input", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<FormDialog open onOpenChange={onOpenChange} title="Add a stop"><NameForm /></FormDialog>);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByText("Discard changes?")).toBeNull();
    expect(screen.getByLabelText("Name")).toHaveValue("Rome");
  });

  it("Discard closes", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<FormDialog open onOpenChange={onOpenChange} title="Add a stop"><NameForm /></FormDialog>);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("the X asks too; a DialogClose Cancel and a submit close without asking", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    function SavingForm() {
      const [name, setName] = React.useState("");
      useFormDirty({ name });
      return (
        <form onSubmit={(e) => { e.preventDefault(); onOpenChange(false); }}>
          <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <DialogFooter>
            <DialogClose asChild>
              <button type="button">Cancel</button>
            </DialogClose>
            <button type="submit">Save</button>
          </DialogFooter>
        </form>
      );
    }
    render(<FormDialog open onOpenChange={onOpenChange} title="Add a stop"><SavingForm /></FormDialog>);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Discard changes?")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenNthCalledWith(2, false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("honours an isDirty prop too", async () => {
    const onOpenChange = vi.fn();
    render(<FormDialog open onOpenChange={onOpenChange} title="X" isDirty><p>body</p></FormDialog>);
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
  });

  it("a dialog opened on top of a dirty form is not a stray tap: no prompt, the input stays", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    function Stacked() {
      const [top, setTop] = React.useState(false);
      return (
        <>
          <FormDialog open onOpenChange={onOpenChange} title="Edit Item">
            <NameForm />
            <button type="button" onClick={() => setTop(true)}>Add a reminder</button>
          </FormDialog>
          <FormDialog open={top} onOpenChange={setTop} title="Add a Reminder">
            <input aria-label="Reminder title" />
          </FormDialog>
        </>
      );
    }
    render(<Stacked />);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    await user.type(screen.getByLabelText("Reminder title"), "Book");
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Add a Reminder")).toBeNull();
    expect(screen.queryByText("Discard changes?")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveValue("Rome");
  });
});

describe("FormDialog footer space (phone sheets, 2026-11-22)", () => {
  it("a form's footer, reached through the remount wrapper and the form, takes the scroll body's bottom padding away", () => {
    render(
      <FormDialog open onOpenChange={() => {}} title="Edit Item">
        <form>
          <input aria-label="Date paid" />
          <DialogFooter>
            <button type="submit">Save changes</button>
          </DialogFooter>
        </form>
      </FormDialog>,
    );
    const body = screen.getByRole("dialog").querySelector<HTMLElement>('[data-slot="dialog-body"]')!;
    const footer = screen.getByRole("button", { name: "Save changes" }).closest<HTMLElement>('[data-slot="dialog-footer"]')!;
    expect(body.className.split(/\s+/)).toContain("has-[[data-slot=dialog-footer]]:pb-0");
    expect(body.matches(':has([data-slot="dialog-footer"])')).toBe(true);
    expect(footer.className.split(/\s+/)).toContain("pb-[max(0.75rem,env(safe-area-inset-bottom))]");
  });
});
