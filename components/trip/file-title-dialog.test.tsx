import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/attachments", () => ({ setAttachmentTitle: vi.fn(async () => ({ success: true })) }));

import { FileTitleDialog } from "./file-title-dialog";

const file = { id: "a1", title: "Ticket" };

beforeEach(() => vi.clearAllMocks());

describe("FileTitleDialog: closing with changes", () => {
  it("closes on Escape with no prompt when the title is untouched", async () => {
    const onOpenChange = vi.fn();
    render(<FileTitleDialog file={file} onOpenChange={onOpenChange} />);
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once the title has changed", async () => {
    const onOpenChange = vi.fn();
    render(<FileTitleDialog file={file} onOpenChange={onOpenChange} />);
    await userEvent.type(screen.getByLabelText("Title"), "x");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Cancel closes without asking even with a change", async () => {
    const onOpenChange = vi.fn();
    render(<FileTitleDialog file={file} onOpenChange={onOpenChange} />);
    await userEvent.type(screen.getByLabelText("Title"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});
