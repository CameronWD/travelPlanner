import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/journal", () => ({
  saveJournalEntry: vi.fn().mockResolvedValue({ success: true }),
  deleteJournalEntry: vi.fn().mockResolvedValue({ success: true }),
  setJournalShareHidden: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn().mockResolvedValue({ success: true }),
  deleteAttachment: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/lib/image-compress", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/image-compress")>();
  return { ...real, compressImage: vi.fn(async (f: File) => f), compressJournalSmall: vi.fn(async () => null) };
});

import {
  saveJournalEntry,
  deleteJournalEntry,
  setJournalShareHidden,
} from "@/server/actions/journal";
import { uploadAttachment } from "@/server/actions/attachments";
import { compressImage, compressJournalSmall, MAX_BROWSER_UPLOAD_BYTES } from "@/lib/image-compress";
import { JournalEditor } from "./journal-editor";
import { OFFLINE_MESSAGE } from "@/components/ui/failure-message";

function goOffline() {
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
}
afterEach(() => {
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});


const PHOTO = {
  id: "photo-1",
  filename: "beach.jpg",
  mime: "image/jpeg",
  size: 10,
  url: "/api/attachments/photo-1",
  uploadedById: "me",
  createdAt: new Date("2026-06-01T09:00:00Z"),
};

const BASE_PROPS = {
  tripId: "trip-1",
  date: "2026-06-01",
  initialBody: "Hello world",
  updatedAt: new Date("2026-06-01T10:00:00Z"),
  photo: PHOTO,
};

async function openPhotoDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "View photo beach.jpg" }));
  return screen.findByRole("dialog", { name: "Your photo" });
}

describe("JournalEditor", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows a 'Saving…' status and then 'Saved' status after a blur-save", async () => {
    const user = userEvent.setup();
    render(<JournalEditor {...BASE_PROPS} />);

    const textarea = screen.getByRole("textbox", { name: "Caption" });

    // Change the body so blur triggers a save
    await user.clear(textarea);
    await user.type(textarea, "Updated text");

    // Trigger blur to fire autosave
    await user.tab();

    // The status element should appear (Saving… or Saved)
    const status = await waitFor(() => screen.getByRole("status"));
    expect(status).toBeTruthy();
    expect(saveJournalEntry).toHaveBeenCalledWith(
      "trip-1",
      "2026-06-01",
      "Updated text",
    );

    // After resolution the status should show "Saved"
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toMatch(/saved/i);
    });
  });

  it("does not trigger a save on blur when the body is unchanged", async () => {
    const user = userEvent.setup();
    render(<JournalEditor {...BASE_PROPS} />);

    const textarea = screen.getByRole("textbox", { name: "Caption" });
    // Focus then blur without changing the content
    await user.click(textarea);
    await user.tab();

    expect(saveJournalEntry).not.toHaveBeenCalled();
  });

  it("compresses the selected photo before calling uploadAttachment", async () => {
    const user = userEvent.setup();
    const compressedFile = new File([new Uint8Array(10)], "photo.webp", { type: "image/webp" });
    vi.mocked(compressImage).mockResolvedValueOnce(compressedFile);
    const { container } = render(<JournalEditor {...BASE_PROPS} photo={null} />);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const rawFile = new File([new Uint8Array(5000)], "big.jpg", { type: "image/jpeg" });
    await user.upload(fileInput, rawFile);

    await waitFor(() => expect(uploadAttachment).toHaveBeenCalledTimes(1));

    expect(compressImage).toHaveBeenCalledWith(rawFile);

    const formData = (uploadAttachment as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as FormData;
    const sent = formData.get("file") as File;
    expect(sent.name).toBe("photo.webp");
    expect(sent.type).toBe("image/webp");
  });

  it("sends the small copy alongside the photo", async () => {
    const user = userEvent.setup();
    const small = new File([new Uint8Array(10)], "photo-sm.webp", { type: "image/webp" });
    vi.mocked(compressJournalSmall).mockResolvedValueOnce(small);
    const { container } = render(<JournalEditor {...BASE_PROPS} photo={null} />);

    await user.upload(
      container.querySelector('input[type="file"]') as HTMLInputElement,
      new File([new Uint8Array(10)], "photo.jpg", { type: "image/jpeg" }),
    );

    await waitFor(() => expect(uploadAttachment).toHaveBeenCalledTimes(1));
    const formData = vi.mocked(uploadAttachment).mock.calls[0][0] as FormData;
    expect((formData.get("small") as File).name).toBe("photo-sm.webp");
  });

  it("drops the small copy, not the upload, when the two together are over the cap", async () => {
    const user = userEvent.setup();
    const compressed = new File([new Uint8Array(MAX_BROWSER_UPLOAD_BYTES - 5)], "photo.webp", { type: "image/webp" });
    vi.mocked(compressImage).mockResolvedValueOnce(compressed);
    vi.mocked(compressJournalSmall).mockResolvedValueOnce(
      new File([new Uint8Array(10)], "photo-sm.webp", { type: "image/webp" }),
    );
    const { container } = render(<JournalEditor {...BASE_PROPS} photo={null} />);

    await user.upload(
      container.querySelector('input[type="file"]') as HTMLInputElement,
      new File([new Uint8Array(10)], "photo.jpg", { type: "image/jpeg" }),
    );

    await waitFor(() => expect(uploadAttachment).toHaveBeenCalledTimes(1));
    const formData = vi.mocked(uploadAttachment).mock.calls[0][0] as FormData;
    expect(formData.get("small")).toBeNull();
    expect((formData.get("file") as File).name).toBe("photo.webp");
  });

  it("shows the oversize message and skips upload when the photo can't be shrunk under the cap", async () => {
    const user = userEvent.setup();
    const stillHuge = new File([new Uint8Array(5 * 1024 * 1024)], "big.jpg", { type: "image/webp" });
    vi.mocked(compressImage).mockResolvedValueOnce(stillHuge);
    const { container } = render(<JournalEditor {...BASE_PROPS} photo={null} />);

    await user.upload(
      container.querySelector('input[type="file"]') as HTMLInputElement,
      new File([new Uint8Array(10)], "big.jpg", { type: "image/jpeg" }),
    );

    expect(await screen.findByText(/~4 MB/)).toBeInTheDocument();
    expect(uploadAttachment).not.toHaveBeenCalled();
  });

  describe("date heading", () => {
    it("uses the deterministic formatter, not toLocaleDateString", () => {
      const spy = vi.spyOn(Date.prototype, "toLocaleDateString");
      render(<JournalEditor {...BASE_PROPS} />);
      expect(screen.getByText("Mon 1 Jun 2026")).toBeInTheDocument();
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe("photo first (ADR 0081)", () => {
    it("with no photo, offers only the photo of the day: no caption, no share switch, no remove", () => {
      render(<JournalEditor {...BASE_PROPS} initialBody="" updatedAt={null} photo={null} />);
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /remove/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("with a photo, shows the caption box", () => {
      render(<JournalEditor {...BASE_PROPS} />);
      const caption = screen.getByRole("textbox", { name: "Caption" });
      expect(caption).toHaveValue("Hello world");
      expect(caption).toHaveAttribute("placeholder", "Say something about it (optional)");
    });

    it("clearing the caption saves it empty and never removes the entry", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);
      await user.clear(screen.getByRole("textbox", { name: "Caption" }));
      await user.tab();
      await waitFor(() => expect(saveJournalEntry).toHaveBeenCalledWith("trip-1", "2026-06-01", ""));
      expect(deleteJournalEntry).not.toHaveBeenCalled();
    });

    it("has no Remove control until the photo is opened, then exactly one", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);
      expect(screen.queryByRole("button", { name: /remove/i })).not.toBeInTheDocument();
      const dialog = await openPhotoDialog(user);
      expect(within(dialog).getAllByRole("button", { name: /remove/i })).toHaveLength(1);
    });
  });

  describe("removing the entry from its photo", () => {
    async function clickRemovePhoto(user: ReturnType<typeof userEvent.setup>) {
      const dialog = await openPhotoDialog(user);
      await user.click(within(dialog).getByRole("button", { name: "Remove photo" }));
    }

    it("asks to remove the entry, and does not call deleteJournalEntry until confirmed", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);

      await clickRemovePhoto(user);

      expect(await screen.findByRole("heading", { name: "Remove your entry for this day?" })).toBeInTheDocument();
      expect(screen.getByText("Your photo and caption go.")).toBeInTheDocument();
      expect(deleteJournalEntry).not.toHaveBeenCalled();
    });

    it("does not delete when the confirmation is cancelled, and the photo dialog stays open", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);

      await clickRemovePhoto(user);
      await screen.findByRole("heading", { name: "Remove your entry for this day?" });
      await user.click(screen.getByRole("button", { name: "Cancel" }));

      expect(deleteJournalEntry).not.toHaveBeenCalled();
      expect(await screen.findByRole("button", { name: "Remove photo" })).toBeInTheDocument();
      expect(screen.getByRole("dialog", { name: "Your photo" })).toBeInTheDocument();
    });

    it("removes the entry, not just the photo, once confirmed, clears the caption and closes the photo dialog", async () => {
      const user = userEvent.setup();
      const { deleteAttachment } = await import("@/server/actions/attachments");
      render(<JournalEditor {...BASE_PROPS} />);

      await clickRemovePhoto(user);
      await screen.findByRole("heading", { name: "Remove your entry for this day?" });
      await user.click(screen.getByRole("button", { name: /^remove$/i }));

      await waitFor(() => expect(deleteJournalEntry).toHaveBeenCalledWith("trip-1", "2026-06-01"));
      expect(deleteAttachment).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue(""));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Your photo" })).not.toBeInTheDocument());
    });

    it("keeps the photo dialog open and the button busy while the removal is in flight", async () => {
      const user = userEvent.setup();
      let release!: (v: { success: true }) => void;
      vi.mocked(deleteJournalEntry).mockReturnValueOnce(new Promise((r) => { release = r; }) as never);
      render(<JournalEditor {...BASE_PROPS} />);

      await clickRemovePhoto(user);
      await screen.findByRole("heading", { name: "Remove your entry for this day?" });
      await user.click(screen.getByRole("button", { name: /^remove$/i }));

      const button = await screen.findByRole("button", { name: "Remove photo" });
      await waitFor(() => expect(button).toBeDisabled());
      expect(button).toHaveAttribute("aria-busy", "true");
      release({ success: true });
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Your photo" })).not.toBeInTheDocument());
    });

    it("a new photo after a remove starts back on Share links, as the new entry does", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} hiddenFromShares />);

      await clickRemovePhoto(user);
      await screen.findByRole("heading", { name: "Remove your entry for this day?" });
      await user.click(screen.getByRole("button", { name: /^remove$/i }));

      await waitFor(() => expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false"));
    });

    it("waits for a caption save still in flight before removing the entry", async () => {
      const callOrder: string[] = [];
      let resolveSave: (() => void) | undefined;
      vi.mocked(saveJournalEntry).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSave = () => {
              callOrder.push("save-resolved");
              resolve({ success: true });
            };
          }),
      );
      vi.mocked(deleteJournalEntry).mockImplementationOnce(async () => {
        callOrder.push("delete-called");
        return { success: true };
      });

      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);

      const textarea = screen.getByRole("textbox", { name: "Caption" });
      await user.type(textarea, " more");
      await clickRemovePhoto(user);
      await screen.findByRole("heading", { name: "Remove your entry for this day?" });
      expect(saveJournalEntry).toHaveBeenCalledTimes(1);

      await user.click(screen.getByRole("button", { name: /^remove$/i }));
      expect(deleteJournalEntry).not.toHaveBeenCalled();

      resolveSave?.();

      await waitFor(() => expect(deleteJournalEntry).toHaveBeenCalledWith("trip-1", "2026-06-01"));
      expect(deleteJournalEntry).toHaveBeenCalledTimes(1);
      expect(callOrder).toEqual(["save-resolved", "delete-called"]);
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Your photo" })).not.toBeInTheDocument());
    });

    it("never uses 'Member' language in visible or assistive-tech copy, with the photo dialog closed or open", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      expect(container.textContent).not.toMatch(/\bmember\b/i);
      expect(document.body.innerHTML).not.toMatch(/aria-label="[^"]*member[^"]*"/i);
      await openPhotoDialog(user);
      expect(document.body.textContent).not.toMatch(/\bmember\b/i);
      expect(document.body.innerHTML).not.toMatch(/aria-label="[^"]*member[^"]*"/i);
    });

    it("keeps the photo dialog open when the removal is refused", async () => {
      const user = userEvent.setup();
      vi.mocked(deleteJournalEntry).mockResolvedValueOnce({ success: false, errors: {} } as never);
      render(<JournalEditor {...BASE_PROPS} />);

      await clickRemovePhoto(user);
      await screen.findByRole("heading", { name: "Remove your entry for this day?" });
      await user.click(screen.getByRole("button", { name: /^remove$/i }));

      await waitFor(() => expect(deleteJournalEntry).toHaveBeenCalled());
      expect(await screen.findByRole("button", { name: "Remove photo" })).toBeEnabled();
      expect(screen.getByRole("dialog", { name: "Your photo" })).toBeInTheDocument();
    });
  });

  describe("Playground kit shell (Task 12a)", () => {
    it("sits in a kit Card (2px outline, hard shadow), not the old soft-shadow card", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      const shell = container.querySelector('.shadow-hard-2:not([data-slot="journal-polaroid"])') as HTMLElement;
      expect(shell).not.toBeNull();
      expect(shell.className).toMatch(/\bborder-2\b/);
      expect(container.innerHTML).not.toMatch(/shadow-soft|rounded-2xl/);
    });
  });

  // Spec K: a visible "n / 500" counter, server-enforced on new/changed text
  // (lib/journal-window.ts JOURNAL_NOTE_MAX). The client mirrors the same
  // rule (journalBodyExceedsLimit) so Save is disabled before the round trip.
  describe("500-char counter (Task 7 / spec K)", () => {
    it("updates the counter as you type", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);

      const textarea = screen.getByRole("textbox", { name: "Caption" });
      await user.type(textarea, "Hello");

      expect(screen.getByRole("status").textContent).toContain("5 / 500");
    });

    it("turns the counter destructive and disables Save once new text exceeds 500 characters", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);

      const textarea = screen.getByRole("textbox", { name: "Caption" });
      await user.click(textarea);
      fireEvent.change(textarea, { target: { value: "a".repeat(501) } });

      const status = screen.getByRole("status");
      expect(status.textContent).toContain("501 / 500");
      expect(status.querySelector(".text-destructive")).not.toBeNull();

      const saveButton = screen.getByRole("button", { name: /^save$/i });
      expect(saveButton).toBeDisabled();
      expect(
        screen.getByText(/shorten to under 500 to edit/i),
      ).toBeInTheDocument();
    });

    it("does not autosave on blur while new text is over the limit", async () => {
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      const textarea = screen.getByRole("textbox", { name: "Caption" });
      fireEvent.change(textarea, { target: { value: "a".repeat(501) } });
      fireEvent.blur(textarea);

      expect(saveJournalEntry).not.toHaveBeenCalled();
    });

    it("re-enables Save once the over-limit text is shortened back under the cap", async () => {
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      const textarea = screen.getByRole("textbox", { name: "Caption" });
      fireEvent.change(textarea, { target: { value: "a".repeat(501) } });
      fireEvent.change(textarea, { target: { value: "a".repeat(400) } });

      expect(screen.getByRole("button", { name: /^save$/i })).not.toBeDisabled();
      expect(screen.queryByText(/shorten to under 500 to edit/i)).not.toBeInTheDocument();
    });

    it("keeps a legacy note already over 500 chars fully visible and editable, with a shorten-to-edit note, but does not block on the unchanged text", async () => {
      const longBody = "x".repeat(600);
      render(<JournalEditor {...BASE_PROPS} initialBody={longBody} updatedAt={new Date("2026-06-01T10:00:00Z")} />);

      const textarea = screen.getByRole("textbox", { name: "Caption" }) as HTMLTextAreaElement;
      // Full legacy text is present, not truncated.
      expect(textarea.value).toHaveLength(600);
      expect(screen.getByRole("status").textContent).toContain("600 / 500");
      // Unchanged from what's stored — no unsaved changes, so no destructive
      // Save-blocking state; the shorten note reflects the length regardless.
      expect(screen.getByText(/shorten to under 500 to edit/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
    });

    it("refuses to save a legacy over-limit entry that was edited but is still over the limit", async () => {
      const longBody = "x".repeat(600);
      render(<JournalEditor {...BASE_PROPS} initialBody={longBody} updatedAt={new Date("2026-06-01T10:00:00Z")} />);

      const textarea = screen.getByRole("textbox", { name: "Caption" });
      fireEvent.change(textarea, { target: { value: "y".repeat(550) } });

      expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    });

    it("shows just 'n / 500' with no leading separator before anything has been saved (LA-181)", () => {
      render(<JournalEditor {...BASE_PROPS} initialBody="" updatedAt={null} />);
      expect(screen.getByRole("status").textContent).toBe("0 / 500");
    });

    it("keeps the separator once there is a save status to separate", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      const textarea = screen.getByRole("textbox", { name: "Caption" });
      await user.type(textarea, "Hi");
      await user.tab(); // blur-save
      await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved · 2 / 500"));
    });
  });

  describe("photo Replace confirmation (Task 7 / spec K)", () => {
    it("uploads straight away, without replace=1, when there is no existing photo", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...BASE_PROPS} photo={null} />);

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      await user.upload(fileInput, new File([new Uint8Array(5)], "new.jpg", { type: "image/jpeg" }));

      await waitFor(() => expect(uploadAttachment).toHaveBeenCalledTimes(1));
      const formData = (uploadAttachment as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as FormData;
      expect(formData.get("replace")).toBeNull();
    });

    it("the photo picker is aria-busy and disabled while the upload is unresolved", async () => {
      const user = userEvent.setup();
      let release!: (v: { success: true }) => void;
      vi.mocked(uploadAttachment).mockReturnValueOnce(new Promise((r) => { release = r; }) as never);
      const { container } = render(<JournalEditor {...BASE_PROPS} photo={null} />);
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      await user.upload(fileInput, new File([new Uint8Array(5)], "big.jpg", { type: "image/jpeg" }));
      await waitFor(() => expect(fileInput).toHaveAttribute("aria-busy", "true"));
      expect(fileInput).toBeDisabled();
      release({ success: true });
      await waitFor(() => expect(fileInput).not.toHaveAttribute("aria-busy"));
    });

    it("the photo loads the small copy; its dialog shows the full-size photo and links to it", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);
      expect(screen.getByAltText("beach.jpg")).toHaveAttribute("src", "/api/attachments/photo-1?size=sm");
      const dialog = await openPhotoDialog(user);
      const full = within(dialog).getByAltText("beach.jpg");
      expect(full).toHaveAttribute("src", "/api/attachments/photo-1");
      expect(full.className).toContain("max-h-[70vh]");
      expect(full.className).toContain("w-auto");
      expect(full.className).toContain("max-w-full");
      expect(within(dialog).getByRole("link", { name: "Open full size" })).toHaveAttribute("href", "/api/attachments/photo-1");
    });

    it("the photo is lazy, async-decoded and sized (spec 2026-10-06 §S)", () => {
      render(<JournalEditor {...BASE_PROPS} />);
      const own = screen.getByAltText("beach.jpg");
      expect(own).toHaveAttribute("loading", "lazy");
      expect(own).toHaveAttribute("decoding", "async");
    });
  });

  describe("polaroid (Journal polaroids)", () => {
    it("shows a saved photo whole in a polaroid whose only control is the photo itself", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      expect(polaroid).not.toBeNull();
      expect(within(polaroid).getAllByRole("button")).toHaveLength(1);
      expect(within(polaroid).getByRole("button", { name: "View photo beach.jpg" })).toBeInTheDocument();
      expect(within(polaroid).queryByRole("link")).toBeNull();
      expect(screen.queryByLabelText("Replace photo")).toBeNull();
      expect(container.querySelector('input[type="file"]')).toBeNull();
      const img = screen.getByAltText("beach.jpg");
      expect(polaroid).toContainElement(img);
      expect(img.className).not.toMatch(/object-cover/);
      expect(img.className).not.toMatch(/\bh-24\b/);
    });

    it("centres the caption column against the polaroid when they sit side by side", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      const row = container.querySelector('[data-slot="journal-polaroid"]')?.closest(".\\@container")?.firstElementChild as HTMLElement;
      expect(row.classList.contains("@[480px]:flex-row")).toBe(true);
      expect(row.classList.contains("@[480px]:items-center")).toBe(true);
    });

    it("reads the viewer as 'You' in the strip", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      expect(within(polaroid).getByText(/^You$/)).toBeInTheDocument();
      expect(polaroid.textContent).not.toMatch(/saved|ago/);
    });

    it("puts the caption after the polaroid, at least 4 rows tall, in a container-query root", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      const caption = screen.getByRole("textbox", { name: "Caption" });
      expect(polaroid.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(Number(caption.getAttribute("rows"))).toBeGreaterThanOrEqual(4);
      expect(container.querySelector(".\\@container")).not.toBeNull();
    });

    it("tilts right by default and left when asked", () => {
      const { container, rerender } = render(<JournalEditor {...BASE_PROPS} />);
      const tiltOf = () =>
        (container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement).style.transform;
      expect(tiltOf()).toBe("rotate(1.5deg)");
      rerender(<JournalEditor {...BASE_PROPS} tilt="left" />);
      expect(tiltOf()).toBe("rotate(-1.5deg)");
    });

    it("caps the photo height at 360 by default and at the given cap", () => {
      const { rerender } = render(<JournalEditor {...BASE_PROPS} />);
      expect(screen.getByAltText("beach.jpg")).toHaveStyle({ maxHeight: "360px" });
      rerender(<JournalEditor {...BASE_PROPS} cap={200} />);
      expect(screen.getByAltText("beach.jpg")).toHaveStyle({ maxHeight: "200px" });
    });

    it("with no photo yet, shows the add prompt, no polaroid and nothing to open", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} initialBody="" updatedAt={null} photo={null} />);
      expect(container.querySelector('[data-slot="journal-polaroid"]')).toBeNull();
      expect(screen.queryByRole("button", { name: /View photo/ })).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
    });
  });

  describe("'Keep off Share links' switch (spec L)", () => {
    it("is not offered before there is a photo", () => {
      render(<JournalEditor {...BASE_PROPS} photo={null} />);
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });

    it("defaults to off when no hiddenFromShares prop is given", () => {
      render(<JournalEditor {...BASE_PROPS} />);
      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    });

    it("starts checked when hiddenFromShares is true", () => {
      render(<JournalEditor {...BASE_PROPS} hiddenFromShares />);
      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    });

    it("calls setJournalShareHidden with the new value when toggled", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);

      await user.click(screen.getByRole("switch"));

      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
      await waitFor(() =>
        expect(setJournalShareHidden).toHaveBeenCalledWith("trip-1", "2026-06-01", true),
      );
    });

    // Fix round 1, Finding 4: the switch "applies immediately" (optimistic),
    // but a save that actually fails must roll the switch back and surface
    // the error — silently ignoring the result would leave it showing a
    // state that was never persisted.
    it("rolls the switch back and surfaces an error when setJournalShareHidden fails", async () => {
      vi.mocked(setJournalShareHidden).mockResolvedValueOnce({
        success: false,
        errors: { _: ["Could not update Share link visibility."] },
      });
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);

      await user.click(screen.getByRole("switch"));

      await waitFor(() =>
        expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false"),
      );
      expect(
        screen.getByText("Could not update Share link visibility."),
      ).toBeInTheDocument();
    });

    it("clears a previous error once a later toggle succeeds", async () => {
      vi.mocked(setJournalShareHidden).mockResolvedValueOnce({
        success: false,
        errors: { _: ["Could not update Share link visibility."] },
      });
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);

      await user.click(screen.getByRole("switch"));
      await waitFor(() =>
        expect(screen.getByText("Could not update Share link visibility.")).toBeInTheDocument(),
      );

      await user.click(screen.getByRole("switch"));

      await waitFor(() =>
        expect(
          screen.queryByText("Could not update Share link visibility."),
        ).not.toBeInTheDocument(),
      );
      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    });
  });

  describe("framed shell (Task 7)", () => {
    it("wraps in a kit Card by default", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      expect(container.querySelector('.shadow-hard-2:not([data-slot="journal-polaroid"])')).not.toBeNull();
    });

    it("renders bare (no nested Card) when framed=false", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} framed={false} />);
      expect(container.querySelector('.shadow-hard-2:not([data-slot="journal-polaroid"])')).toBeNull();
    });
  });
});

describe("JournalEditor offline (trip-proofing B4)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the typed text and names the connection when a blur-save fails offline", async () => {
    const user = userEvent.setup();
    vi.mocked(saveJournalEntry).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<JournalEditor {...BASE_PROPS} />);
    const textarea = screen.getByRole("textbox", { name: "Caption" });
    await user.clear(textarea);
    await user.type(textarea, "Ate at the station");
    goOffline();
    await user.tab();

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(textarea).toHaveValue("Ate at the station");
  });

  it("says why and clears the picker when a photo upload fails offline", async () => {
    const user = userEvent.setup();
    vi.mocked(uploadAttachment).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { container } = render(<JournalEditor {...BASE_PROPS} photo={null} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    goOffline();
    await user.upload(fileInput, new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(fileInput.value).toBe("");
  });
});
