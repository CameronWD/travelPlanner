import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/attachments", () => ({ moveAttachment: vi.fn(async () => ({ success: true })) }));

import { FileMoveDialog } from "./file-move-dialog";

const targets = [
  { label: "Stops", options: [{ value: "stop:s1", label: "Paris", target: { ownerType: "STOP", ownerId: "s1" } }] },
] as never;

beforeEach(() => vi.clearAllMocks());

describe("FileMoveDialog: closing with changes", () => {
  it("closes on Escape with no prompt when nothing was chosen", async () => {
    const onDone = vi.fn();
    render(<FileMoveDialog attachmentId="a1" targets={targets} onDone={onDone} />);
    await userEvent.keyboard("{Escape}");
    expect(onDone).toHaveBeenCalled();
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once a destination is chosen", async () => {
    const onDone = vi.fn();
    render(<FileMoveDialog attachmentId="a1" targets={targets} onDone={onDone} />);
    await userEvent.selectOptions(screen.getByLabelText("Move to"), "stop:s1");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("Cancel closes without asking even with a change", async () => {
    const onDone = vi.fn();
    render(<FileMoveDialog attachmentId="a1" targets={targets} onDone={onDone} />);
    await userEvent.selectOptions(screen.getByLabelText("Move to"), "stop:s1");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onDone).toHaveBeenCalled();
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});
