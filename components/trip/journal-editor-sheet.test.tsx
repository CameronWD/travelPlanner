import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as React from "react";
import { createMemoryOutboxStore } from "@/lib/outbox/store";
import { OutboxProvider } from "@/components/outbox/outbox-provider";

vi.mock("@/server/actions/journal", () => ({
  saveJournalEntry: vi.fn().mockResolvedValue({ success: true }),
  deleteJournalEntry: vi.fn().mockResolvedValue({ success: true }),
  setJournalShareHidden: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/attachments", () => ({ uploadAttachment: vi.fn(), deleteAttachment: vi.fn() }));
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) }));
vi.mock("@/lib/image-compress", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/image-compress")>()),
  compressImage: vi.fn(async (file: File) => file),
  compressJournalSmall: vi.fn(async () => null),
}));

import { JournalEditor } from "./journal-editor";
import { JournalEditorSheet } from "./journal-editor-sheet";

const PROPS = { tripId: "trip-1", date: "2026-12-07", entryId: null, initialBody: "", photo: null };

function Outbox({ children }: { children: React.ReactNode }) {
  return (
    <OutboxProvider userId="me" tripId="trip-1" store={createMemoryOutboxStore()}>
      {children}
    </OutboxProvider>
  );
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

function inputFor(label: HTMLElement) {
  const id = label.getAttribute("for")!;
  return document.getElementById(id) as HTMLInputElement;
}

describe("JournalEditorSheet", () => {
  it("points the sheet's Add label at its own input when another editor for the day is on the page", () => {
    const { container } = render(
      <>
        <div hidden>
          <JournalEditor {...PROPS} />
        </div>
        <JournalEditorSheet {...PROPS} open onOpenChange={() => {}} />
      </>,
      { wrapper: Outbox },
    );
    const sheetLabel = within(screen.getByRole("dialog")).getByText("Add your photo of the day").closest("label")!;
    const pageLabel = within(container).getByText("Add your photo of the day").closest("label")!;
    expect(sheetLabel.getAttribute("for")).not.toBe(pageLabel.getAttribute("for"));
    expect(screen.getByRole("dialog").contains(inputFor(sheetLabel))).toBe(true);
  });

  it("asks before a close throws away a picked photo and caption, and keeps them on Keep editing", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<JournalEditorSheet {...PROPS} open onOpenChange={onOpenChange} />, { wrapper: Outbox });
    const sheet = screen.getByRole("dialog");
    const label = within(sheet).getByText("Add your photo of the day").closest("label")!;
    await user.upload(inputFor(label), new File([new Uint8Array(10)], "photo.jpg", { type: "image/jpeg" }));
    await user.type(within(sheet).getByRole("textbox", { name: "Caption" }), "Lake day");

    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    const prompt = within(sheet).getByRole("alertdialog", { name: "Discard changes?" });
    await user.click(within(prompt).getByRole("button", { name: "Keep editing" }));

    expect(within(sheet).getByRole("textbox", { name: "Caption" })).toHaveValue("Lake day");
    expect(within(sheet).getByRole("button", { name: "Post" })).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes at once on Post, without asking about the draft it just posted", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<JournalEditorSheet {...PROPS} open onOpenChange={onOpenChange} />, { wrapper: Outbox });
    const sheet = screen.getByRole("dialog");
    const label = within(sheet).getByText("Add your photo of the day").closest("label")!;
    await user.upload(inputFor(label), new File([new Uint8Array(10)], "photo.jpg", { type: "image/jpeg" }));
    await user.type(within(sheet).getByRole("textbox", { name: "Caption" }), "Lake day");

    await user.click(within(sheet).getByRole("button", { name: "Post" }));
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(screen.queryByRole("alertdialog", { name: "Discard changes?" })).toBeNull();
  });

  it("closes without asking when nothing was picked", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<JournalEditorSheet {...PROPS} open onOpenChange={onOpenChange} />, { wrapper: Outbox });
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("asks before a close throws away an unsaved caption on a posted entry", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const photo = { id: "p1", filename: "beach.jpg", mime: "image/jpeg", size: 1, url: "/api/attachments/p1", uploadedById: "me", createdAt: new Date() };
    render(<JournalEditorSheet {...PROPS} entryId="e1" initialBody="Hi" photo={photo} open onOpenChange={onOpenChange} />, { wrapper: Outbox });
    const sheet = screen.getByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Edit" }));
    await user.type(within(sheet).getByRole("textbox", { name: "Caption" }), " there");
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(within(sheet).getByRole("alertdialog", { name: "Discard changes?" })).toBeInTheDocument();
  });
});
