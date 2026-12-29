import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render as rtlRender, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type * as React from "react";
import { createMemoryOutboxStore, PhotoNotKeptError, type OutboxStore } from "@/lib/outbox/store";
import { CLIENT_ID } from "@/lib/outbox/client-id";
import { UNREADABLE_PHOTO, type OutboxItem, type SendResult } from "@/lib/outbox/types";
import { OutboxProvider } from "@/components/outbox/outbox-provider";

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
const send = vi.fn<(item: OutboxItem) => Promise<SendResult>>();
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: (item: OutboxItem) => send(item) }));

import {
  saveJournalEntry,
  deleteJournalEntry,
  setJournalShareHidden,
} from "@/server/actions/journal";
import { uploadAttachment } from "@/server/actions/attachments";
import { compressImage, compressJournalSmall, oversizeUploadMessage, MAX_BROWSER_UPLOAD_BYTES } from "@/lib/image-compress";
import { JournalEditor } from "./journal-editor";
import { OFFLINE_MESSAGE } from "@/components/ui/failure-message";
import { PHOTO_GETTING_READY, PICKED_PHOTO_UNREADABLE } from "@/components/outbox/ready-photo";

let store: OutboxStore;

function Outbox({ children }: { children: React.ReactNode }) {
  return (
    <OutboxProvider userId="me" tripId="trip-1" store={store}>
      {children}
    </OutboxProvider>
  );
}

function render(ui: React.ReactElement) {
  return rtlRender(ui, { wrapper: Outbox });
}

beforeEach(() => {
  store = createMemoryOutboxStore();
  send.mockReset();
  send.mockRejectedValue(new TypeError("Failed to fetch"));
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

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
  entryId: "entry-1",
  initialBody: "Hello world",
  photo: PHOTO,
};

const DRAFT_PROPS = { ...BASE_PROPS, entryId: null, initialBody: "", photo: null };

const fileInput = (container: HTMLElement) => container.querySelector('input[type="file"]') as HTMLInputElement;

const stored = () => store.listFor("me", "trip-1");

function waitingItem(overrides: Partial<Extract<OutboxItem, { kind: "journal" }>> = {}): OutboxItem {
  return {
    kind: "journal",
    id: "cwaiting00000000000000001",
    userId: "me",
    tripId: "trip-1",
    createdAt: 1,
    status: "waiting",
    error: null,
    attempts: 0,
    nextAttemptAt: Date.now() + 60_000,
    date: "2026-06-01",
    caption: "Market at dusk",
    hiddenFromShares: false,
    photo: { id: "cphoto0000000000000000001", file: new Blob(["x"], { type: "image/jpeg" }), small: null, name: "a.jpg", type: "image/jpeg" },
    ...overrides,
  } as OutboxItem;
}

const counter = () => screen.getAllByRole("status").find((el) => / \/ 1500/.test(el.textContent ?? ""))!;

async function openPhotoDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "View photo beach.jpg" }));
  return screen.findByRole("dialog", { name: "Your photo" });
}

describe("JournalEditor", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("posting a new entry (spec C1)", () => {
    async function pick(container: HTMLElement, user: ReturnType<typeof userEvent.setup>, name = "photo.jpg") {
      await user.upload(fileInput(container), new File([new Uint8Array(10)], name, { type: "image/jpeg" }));
      await waitFor(() => expect(screen.queryByText(PHOTO_GETTING_READY)).toBeNull());
    }

    it("picking a photo uploads nothing", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);

      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      expect(within(polaroid).getByRole("img")).toHaveAttribute("src", "blob:preview");
      expect(uploadAttachment).not.toHaveBeenCalled();
      expect(await stored()).toEqual([]);
      expect(send).not.toHaveBeenCalled();
    });

    it("the caption box starts at 3 rows", async () => {
      const user = userEvent.setup();
      const { container, unmount } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveAttribute("rows", "3");
      unmount();

      render(<JournalEditor {...BASE_PROPS} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveAttribute("rows", "3");
    });

    it("Post puts the entry in the Outbox and shows it waiting", async () => {
      const user = userEvent.setup();
      const compressed = new File([new Uint8Array(10)], "photo.webp", { type: "image/webp" });
      vi.mocked(compressImage).mockResolvedValueOnce(compressed);
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      const raw = new File([new Uint8Array(5000)], "big.jpg", { type: "image/jpeg" });
      await user.upload(fileInput(container), raw);
      await user.type(await screen.findByRole("textbox", { name: "Caption" }), "Market at dusk");
      await user.click(screen.getByRole("switch"));
      await user.click(screen.getByRole("button", { name: "Post" }));

      expect(await screen.findByText("Trying again soon")).toBeInTheDocument();
      expect(screen.getByText("Market at dusk")).toBeInTheDocument();
      expect(compressImage).toHaveBeenCalledWith(raw);
      expect(uploadAttachment).not.toHaveBeenCalled();

      const [item] = await stored();
      expect(item).toMatchObject({ kind: "journal", userId: "me", tripId: "trip-1", date: "2026-06-01", caption: "Market at dusk", hiddenFromShares: true });
      expect(item.id).toMatch(CLIENT_ID);
      if (item.kind !== "journal") throw new Error("expected a journal item");
      expect(item.photo.id).toMatch(CLIENT_ID);
      expect(item.photo.file.size).toBe(compressed.size);
      expect(item.photo).toMatchObject({ small: null, name: "photo.webp", type: "image/webp" });
    });

    it("keeps the small copy with the photo", async () => {
      const user = userEvent.setup();
      const small = new File([new Uint8Array(10)], "photo-sm.webp", { type: "image/webp" });
      vi.mocked(compressJournalSmall).mockResolvedValueOnce(small);
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      await user.click(screen.getByRole("button", { name: "Post" }));

      await screen.findByText("Trying again soon");
      const [item] = await stored();
      expect(item.kind === "journal" && item.photo.small?.size).toBe(small.size);
    });

    it("drops the small copy, not the photo, when the two together are over the cap", async () => {
      const user = userEvent.setup();
      const compressed = new File([new Uint8Array(MAX_BROWSER_UPLOAD_BYTES - 5)], "photo.webp", { type: "image/webp" });
      vi.mocked(compressImage).mockResolvedValueOnce(compressed);
      vi.mocked(compressJournalSmall).mockResolvedValueOnce(new File([new Uint8Array(10)], "photo-sm.webp", { type: "image/webp" }));
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      await user.click(screen.getByRole("button", { name: "Post" }));

      await screen.findByText("Trying again soon");
      const [item] = await stored();
      expect(item.kind === "journal" && item.photo.file.size).toBe(compressed.size);
      expect(item.kind === "journal" && item.photo.small).toBeNull();
    });

    it("shows the oversize message and posts nothing when the photo can't be shrunk under the cap", async () => {
      const user = userEvent.setup();
      vi.mocked(compressImage).mockResolvedValueOnce(new File([new Uint8Array(5 * 1024 * 1024)], "big.jpg", { type: "image/webp" }));
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);

      expect(await screen.findByText(/~4 MB/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Post" })).toBeNull();
      expect(await stored()).toEqual([]);
    });

    it("keeps the draft and says so when the phone can't keep it", async () => {
      const user = userEvent.setup();
      store = { ...createMemoryOutboxStore(), put: vi.fn().mockRejectedValue(new Error("quota")) };
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "Snow");
      await user.click(screen.getByRole("button", { name: "Post" }));

      expect(await screen.findByText("Couldn’t keep that on this phone. Try again.")).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Snow");
      expect(screen.getByRole("button", { name: "Post" })).toBeEnabled();
    });

    it("a new entry whose photo didn't save says so", async () => {
      const user = userEvent.setup();
      store = { ...createMemoryOutboxStore(), put: vi.fn().mockRejectedValue(new PhotoNotKeptError()) };
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      await user.click(screen.getByRole("button", { name: "Post" }));
      expect(await screen.findByText("That photo didn’t save on this phone. Pick it again.")).toBeInTheDocument();
    });

    it("holds Post, the caption, the switch and the picker while it posts", async () => {
      const user = userEvent.setup();
      let finish!: () => void;
      const gate = new Promise<void>((r) => { finish = r; });
      const memory = createMemoryOutboxStore();
      store = { ...memory, put: vi.fn(async (item: OutboxItem) => { await gate; return memory.put(item); }) };
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      await user.click(screen.getByRole("button", { name: "Post" }));

      const post = screen.getByRole("button", { name: "Post" });
      expect(post).toBeDisabled();
      expect(post).toHaveAttribute("aria-busy", "true");
      expect(screen.getByRole("textbox", { name: "Caption" })).toBeDisabled();
      expect(screen.getByRole("switch")).toBeDisabled();
      expect(fileInput(container)).toBeDisabled();

      finish();
      expect(await screen.findByText("Trying again soon")).toBeInTheDocument();
    });

    it("says so, and keeps the picker, when the photo can't be got ready", async () => {
      const user = userEvent.setup();
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("decode"));
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);

      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      expect(await stored()).toEqual([]);
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
    });

    it("Cancel asks before throwing away a typed caption", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "Snow");

      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(await screen.findByRole("heading", { name: "Throw away this entry?" })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Keep" }));
      await waitFor(() => expect(screen.queryByRole("heading", { name: "Throw away this entry?" })).toBeNull());
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Snow");

      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await user.click(await screen.findByRole("button", { name: "Discard" }));
      await waitFor(() => expect(screen.getByText("Add your photo of the day")).toBeInTheDocument());
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(container.querySelector('[data-slot="journal-polaroid"]')).toBeNull();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
      expect(await stored()).toEqual([]);
    });

    it("Cancel with no caption throws the photo away without asking", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pick(container, user);
      await user.click(screen.getByRole("button", { name: "Cancel" }));

      expect(screen.queryByRole("heading", { name: "Throw away this entry?" })).toBeNull();
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
    });
  });

  describe("a photo is checked when it is picked", () => {
    const jpg = (name: string) => new File([new Uint8Array(10)], name, { type: "image/jpeg" });
    const webp = (name: string) => new File([new Uint8Array(10)], name, { type: "image/webp" });
    const pending = () => {
      let finish!: (f: File) => void;
      const promise = new Promise<File>((r) => { finish = r; });
      return { promise, finish };
    };

    async function pickReady(container: HTMLElement, user: ReturnType<typeof userEvent.setup>, name: string) {
      vi.mocked(compressImage).mockResolvedValueOnce(webp(name));
      await user.upload(fileInput(container), jpg(`raw-${name}`));
      await screen.findByAltText("Your photo");
    }

    it("shows Getting photo ready… in place of the photo until it is ready", async () => {
      const user = userEvent.setup();
      const check = pending();
      vi.mocked(compressImage).mockReturnValueOnce(check.promise);
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await user.upload(fileInput(container), jpg("a.jpg"));

      expect(screen.getByText(PHOTO_GETTING_READY)).toHaveAttribute("role", "status");
      expect(screen.queryByAltText("Your photo")).toBeNull();

      check.finish(webp("a.webp"));
      expect(await screen.findByAltText("Your photo")).toBeInTheDocument();
      expect(screen.queryByText(PHOTO_GETTING_READY)).toBeNull();
    });

    it("holds Post while the check runs", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pickReady(container, user, "first.webp");
      expect(screen.getByRole("button", { name: "Post" })).toBeEnabled();

      const check = pending();
      vi.mocked(compressImage).mockReturnValueOnce(check.promise);
      await user.upload(fileInput(container), jpg("second.jpg"));
      expect(screen.getByRole("button", { name: "Post" })).toBeDisabled();

      check.finish(webp("second.webp"));
      await waitFor(() => expect(screen.getByRole("button", { name: "Post" })).toBeEnabled());
    });

    it("says so, and offers the picker, when the first pick can't be read", async () => {
      const user = userEvent.setup();
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("decode"));
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await user.upload(fileInput(container), jpg("a.jpg"));

      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
      expect(screen.queryByAltText("Your photo")).toBeNull();
    });

    it("shows the too-big message at pick time, before any Post", async () => {
      const user = userEvent.setup();
      const big = new File([new Uint8Array(MAX_BROWSER_UPLOAD_BYTES + 1)], "big.webp", { type: "image/webp" });
      vi.mocked(compressImage).mockResolvedValueOnce(big);
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await user.upload(fileInput(container), jpg("a.jpg"));

      expect(await screen.findByText(oversizeUploadMessage(big)!)).toBeInTheDocument();
      expect(await stored()).toEqual([]);
    });

    it("keeps the first photo and the caption when a second pick is refused, and posts the first", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pickReady(container, user, "first.webp");
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "Market");

      vi.mocked(compressImage).mockRejectedValueOnce(new Error("decode"));
      await user.upload(fileInput(container), jpg("second.jpg"));
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      expect(screen.getByAltText("Your photo")).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Market");

      await user.click(screen.getByRole("button", { name: "Post" }));
      await screen.findByText("Trying again soon");
      const [item] = await stored();
      expect(item.kind === "journal" && item.photo.name).toBe("first.webp");
    });

    it("posts the prepared photo without compressing it again", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pickReady(container, user, "first.webp");
      await user.click(screen.getByRole("button", { name: "Post" }));

      await screen.findByText("Trying again soon");
      expect(compressImage).toHaveBeenCalledTimes(1);
    });

    it("Cancel during a check leaves the empty picker and no error once the check resolves", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await pickReady(container, user, "first.webp");

      const check = pending();
      vi.mocked(compressImage).mockReturnValueOnce(check.promise);
      await user.upload(fileInput(container), jpg("second.jpg"));
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      check.finish(webp("second.webp"));

      await waitFor(() => expect(screen.getByText("Add your photo of the day")).toBeInTheDocument());
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
      expect(screen.queryByAltText("Your photo")).toBeNull();
      expect(screen.queryByText(PHOTO_GETTING_READY)).toBeNull();
      expect(screen.queryByText(PICKED_PHOTO_UNREADABLE)).toBeNull();
    });

    it("says a waiting entry's photo is getting ready while its re-pick runs", async () => {
      const user = userEvent.setup();
      await store.put(
        waitingItem({
          status: "failed",
          error: UNREADABLE_PHOTO,
          photo: { id: "cphoto0000000000000000001", file: new Blob([]), small: null, name: "a.jpg", type: "image/jpeg" },
        }),
      );
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await screen.findByLabelText("Choose the photo again");

      const check = pending();
      vi.mocked(compressImage).mockReturnValueOnce(check.promise);
      await user.upload(fileInput(container), jpg("new.jpg"));
      expect(screen.getByText(PHOTO_GETTING_READY)).toHaveAttribute("role", "status");

      check.finish(webp("x.webp"));
      await waitFor(() => expect(screen.queryByText(PHOTO_GETTING_READY)).toBeNull());
    });

    it("says so when a waiting entry's re-pick can't be read", async () => {
      const user = userEvent.setup();
      await store.put(
        waitingItem({
          status: "failed",
          error: UNREADABLE_PHOTO,
          photo: { id: "cphoto0000000000000000001", file: new Blob([]), small: null, name: "a.jpg", type: "image/jpeg" },
        }),
      );
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await screen.findByLabelText("Choose the photo again");
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("decode"));
      await user.upload(fileInput(container), jpg("new.jpg"));
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
    });
  });

  describe("a waiting entry", () => {
    it("shows from the phone's copy with its status, and edits the waiting copy", async () => {
      const user = userEvent.setup();
      await store.put(waitingItem());
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);

      expect(await screen.findByText("Trying again soon")).toBeInTheDocument();
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      expect(within(polaroid).getByRole("img").getAttribute("src")).toBe("blob:preview");
      expect(container.innerHTML).not.toContain("data:");
      expect(screen.getByText("Market at dusk")).toBeInTheDocument();
      expect(screen.queryByText("Add your photo of the day")).toBeNull();

      await user.click(within(polaroid).getByRole("button", { name: "Edit your waiting entry" }));
      const caption = screen.getByRole("textbox", { name: "Caption" });
      await user.clear(caption);
      await user.type(caption, "Market at night");
      await user.click(screen.getByRole("switch"));
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
      expect(screen.getByText("Market at night")).toBeInTheDocument();
      const [item] = await stored();
      expect(item).toMatchObject({ id: "cwaiting00000000000000001", caption: "Market at night", hiddenFromShares: true, status: "waiting" });
    });

    it("shows a photo the phone kept without its type as an image", async () => {
      const item = waitingItem();
      if (item.kind !== "journal") throw new Error("expected a journal item");
      await store.put({ ...item, photo: { ...item.photo, file: new Blob(["x"]) } });
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);

      await screen.findByText("Trying again soon");
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      expect(within(polaroid).getByRole("img").getAttribute("src")).toBe("blob:preview");
      expect(vi.mocked(URL.createObjectURL)).toHaveBeenCalledWith(expect.objectContaining({ type: "image/jpeg" }));
    });

    it("keeps an edit still open when the Outbox sends the entry, as an unsaved change on the posted entry", async () => {
      const user = userEvent.setup();
      await store.put(waitingItem());
      const { container, rerender } = render(<JournalEditor {...DRAFT_PROPS} />);
      await screen.findByText("Trying again soon");
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      await user.click(within(polaroid).getByRole("button", { name: "Edit your waiting entry" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");
      await user.click(screen.getByRole("switch"));

      send.mockResolvedValue({ ok: true });
      fireEvent(window, new Event("online"));
      expect(await screen.findByText("Sending now. You can save your change once it’s posted.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Market at dusk!");

      rerender(<JournalEditor {...BASE_PROPS} entryId="cwaiting00000000000000001" initialBody="Market at dusk" />);
      expect(screen.getByAltText("beach.jpg")).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Market at dusk!");
      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
      expect(counter().textContent).toMatch(/^Unsaved changes · /);

      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Market at dusk!")).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Caption" })).toBeNull();
      expect(saveJournalEntry).toHaveBeenCalledWith("trip-1", "2026-06-01", "Market at dusk!");
      await waitFor(() => expect(setJournalShareHidden).toHaveBeenCalledWith("trip-1", "2026-06-01", true));
      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    });

    it("can be discarded, after a confirm", async () => {
      const user = userEvent.setup();
      await store.put(waitingItem());
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await screen.findByText("Trying again soon");
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      await user.click(within(polaroid).getByRole("button", { name: "Edit your waiting entry" }));
      await user.click(screen.getByRole("button", { name: "Discard" }));
      await user.click(await screen.findByRole("button", { name: "Discard" }));

      await waitFor(() => expect(screen.getByText("Add your photo of the day")).toBeInTheDocument());
      expect(await stored()).toEqual([]);
    });

    it("can't be edited while it is sending", async () => {
      const user = userEvent.setup();
      send.mockReturnValue(new Promise(() => {}));
      await store.put(waitingItem({ nextAttemptAt: 0 }));
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      expect(await screen.findByText("Sending…")).toBeInTheDocument();
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      await user.click(within(polaroid).getByRole("button", { name: "Edit your waiting entry" }));
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    describe("whose photo can't be read", () => {
      const unreadable = (overrides: Partial<Extract<OutboxItem, { kind: "journal" }>> = {}) =>
        waitingItem({
          status: "failed",
          error: UNREADABLE_PHOTO,
          caption: "Bus pillow",
          hiddenFromShares: true,
          photo: { id: "cphoto0000000000000000001", file: new Blob([]), small: null, name: "a.jpg", type: "image/jpeg" },
          ...overrides,
        });
      const repick = (container: HTMLElement, user: ReturnType<typeof userEvent.setup>) =>
        user.upload(fileInput(container), new File([new Uint8Array(10)], "new.jpg", { type: "image/jpeg" }));

      it("offers to pick it again", async () => {
        await store.put(unreadable());
        render(<JournalEditor {...DRAFT_PROPS} />);
        expect(await screen.findByText("This phone can’t read the photo any more.")).toBeInTheDocument();
        expect(screen.getByLabelText("Choose the photo again")).toBeInTheDocument();
        expect(screen.getByText("Bus pillow")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
        expect(screen.queryByRole("img")).toBeNull();
      });

      it("picking again keeps the caption and the off-Share-links setting, and sends it", async () => {
        const user = userEvent.setup();
        const item = unreadable();
        await store.put(item);
        const put = vi.spyOn(store, "put");
        const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
        await screen.findByLabelText("Choose the photo again");
        await repick(container, user);

        await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
        const written = put.mock.calls.map(([i]) => i);
        expect(written[0]).toMatchObject({ id: item.id, caption: "Bus pillow", hiddenFromShares: true, status: "failed" });
        const photo = (written[0] as typeof item & { kind: "journal" }).photo;
        expect(photo.id).not.toBe("cphoto0000000000000000001");
        expect(photo.file.size).toBeGreaterThan(0);
        expect(written[1]).toMatchObject({ id: item.id, status: "waiting", error: null });
      });

      it("a re-picked photo shows straight away while the entry waits", async () => {
        const user = userEvent.setup();
        send.mockReturnValue(new Promise(() => {}));
        await store.put(unreadable());
        const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
        await screen.findByLabelText("Choose the photo again");
        vi.mocked(URL.createObjectURL).mockClear();
        await repick(container, user);

        const polaroid = await waitFor(() => {
          const el = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
          expect(el).not.toBeNull();
          return el;
        });
        expect(within(polaroid).getByRole("img")).toBeInTheDocument();
        const blobs = vi.mocked(URL.createObjectURL).mock.calls.map(([b]) => b as Blob);
        expect(blobs.at(-1)!.size).toBe(10);
      });

      it("a re-picked photo that didn't save says so", async () => {
        const user = userEvent.setup();
        await store.put(unreadable());
        store.put = vi.fn().mockRejectedValue(new PhotoNotKeptError());
        const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
        await screen.findByLabelText("Choose the photo again");
        await repick(container, user);
        expect(await screen.findByText("That photo didn’t save on this phone. Pick it again.")).toBeInTheDocument();
        expect(store.put).toHaveBeenCalledTimes(1);
        expect(send).not.toHaveBeenCalled();
      });

      it("a re-picked photo too big to upload is not saved", async () => {
        const user = userEvent.setup();
        await store.put(unreadable());
        const put = vi.spyOn(store, "put");
        vi.mocked(compressImage).mockResolvedValueOnce(new File([new Uint8Array(5 * 1024 * 1024)], "big.jpg", { type: "image/webp" }));
        const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
        await screen.findByLabelText("Choose the photo again");
        await repick(container, user);
        expect(await screen.findByText(/~4 MB/)).toBeInTheDocument();
        expect(put).not.toHaveBeenCalled();
      });

      it("can be discarded", async () => {
        const user = userEvent.setup();
        const item = unreadable();
        await store.put(item);
        render(<JournalEditor {...DRAFT_PROPS} />);
        await user.click(await screen.findByRole("button", { name: "Discard" }));
        await user.click(within(await screen.findByRole("dialog", { name: "Discard this entry?" })).getByRole("button", { name: "Discard" }));
        await waitFor(async () => expect(await stored()).toEqual([]));
      });
    });

    it("shows why the server refused it", async () => {
      await store.put(waitingItem({ status: "failed", error: "You already have a photo for this day." }));
      render(<JournalEditor {...DRAFT_PROPS} />);
      expect(await screen.findByText("Couldn't send")).toBeInTheDocument();
      expect(screen.getByText("You already have a photo for this day.")).toBeInTheDocument();
    });

    it("tries a refused entry again from beside its reason", async () => {
      const user = userEvent.setup();
      await store.put(waitingItem({ status: "failed", error: "Couldn't reach the server." }));
      render(<JournalEditor {...DRAFT_PROPS} />);
      await user.click(await screen.findByRole("button", { name: "Try again" }));

      await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
      expect(await screen.findByText("Trying again soon")).toBeInTheDocument();
      expect(screen.queryByText("Couldn't reach the server.")).toBeNull();
    });

    it("gives way to the server's entry once it has one", async () => {
      send.mockResolvedValue({ ok: true });
      await store.put(waitingItem({ nextAttemptAt: 0 }));
      const { rerender } = render(<JournalEditor {...DRAFT_PROPS} />);
      expect(await screen.findByText("Market at dusk")).toBeInTheDocument();
      await waitFor(async () => expect((await stored())[0]).toMatchObject({ status: "sent" }));

      rerender(<JournalEditor {...BASE_PROPS} entryId="cwaiting00000000000000001" initialBody="Market at dusk" />);
      expect(screen.getByAltText("beach.jpg")).toBeInTheDocument();
      await waitFor(async () => expect(await stored()).toEqual([]));
    });
  });

  describe("saving a posted caption (spec C1)", () => {
    it("says Unsaved changes until Save, then goes back to the posted view", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      const status = counter();
      const save = screen.getByRole("button", { name: "Save" });
      expect(status.textContent).toMatch(/^Saved · /);
      expect(save).toBeDisabled();

      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");
      expect(status.textContent).toMatch(/^Unsaved changes · /);
      expect(save).toBeEnabled();

      await user.click(save);
      expect(await screen.findByText("Hello world!")).toBeInTheDocument();
      expect(saveJournalEntry).toHaveBeenCalledWith("trip-1", "2026-06-01", "Hello world!");
      expect(screen.queryByText(/ \/ 1500/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    });

    it("does not save on blur", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");
      await user.tab();
      fireEvent.blur(screen.getByRole("textbox", { name: "Caption" }));

      expect(saveJournalEntry).not.toHaveBeenCalled();
      expect(counter().textContent).toMatch(/^Unsaved changes · /);
    });

    it("keeps the textarea enabled while saving", async () => {
      const user = userEvent.setup();
      let release!: (v: { success: true }) => void;
      vi.mocked(saveJournalEntry).mockReturnValueOnce(new Promise((r) => { release = r; }) as never);
      render(<JournalEditor {...BASE_PROPS} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      const caption = screen.getByRole("textbox", { name: "Caption" });
      await user.type(caption, "!");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(counter().textContent).toMatch(/^Saving… · /));
      expect(caption).toBeEnabled();
      await user.type(caption, "?");
      expect(caption).toHaveValue("Hello world!?");

      release({ success: true });
      await waitFor(() => expect(counter().textContent).toMatch(/^Unsaved changes · /));
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });
  });

  describe("a posted entry looks posted", () => {
    it("shows the caption as text, with no caption box, counter or Save", () => {
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      expect(screen.getByText("Mama Bubbele")).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Caption" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
      expect(screen.queryByText(/ \/ 1500/)).toBeNull();
      expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    });

    it("an entry with no caption offers Add a caption", () => {
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      expect(screen.getByRole("button", { name: "Add a caption" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    });

    it("Edit opens the caption box with the counter, Save and Cancel", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Mama Bubbele");
      expect(counter().textContent).toBe("Saved · 12 / 1500");
      expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    });

    it("Save returns to the posted view with the new caption", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Mama Bubbele!")).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Caption" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
      expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    });

    it("a refused save keeps the box open with the reason", async () => {
      const user = userEvent.setup();
      vi.mocked(saveJournalEntry).mockResolvedValueOnce({ success: false, errors: { body: ["Too long, sorry."] } } as never);
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Too long, sorry.")).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Mama Bubbele!");
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });

    it("Cancel puts the caption back and a later Edit starts from the saved one", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), " and more");
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByText("Mama Bubbele")).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Caption" })).toBeNull();
      expect(saveJournalEntry).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Edit" }));
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Mama Bubbele");
      expect(counter().textContent).toMatch(/^Saved · /);
    });

    it("the Share links switch is on the posted view and toggling it does not open the box", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("switch"));
      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
      await waitFor(() => expect(setJournalShareHidden).toHaveBeenCalledWith("trip-1", "2026-06-01", true));
      expect(screen.queryByRole("textbox", { name: "Caption" })).toBeNull();
      expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    });

    it("a caption over 1500 characters shows whole, and says to shorten it only in the box", async () => {
      const user = userEvent.setup();
      const longBody = "x".repeat(1600);
      render(<JournalEditor {...BASE_PROPS} initialBody={longBody} />);
      expect(screen.getByText(longBody)).toBeInTheDocument();
      expect(screen.queryByText(/shorten to under 1500 to edit/i)).toBeNull();
      await user.click(screen.getByRole("button", { name: "Edit" }));
      expect(screen.getByText(/shorten to under 1500 to edit/i)).toBeInTheDocument();
    });
  });

  describe("posted entry editing details", () => {
    it("Edit puts focus in the caption box", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      expect(screen.getByRole("button", { name: "Edit" })).not.toHaveFocus();
      await user.click(screen.getByRole("button", { name: "Edit" }));
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveFocus();
    });

    it("Save and Cancel put focus back on Edit", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Edit" })).toHaveFocus());

      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByRole("button", { name: "Edit" })).toHaveFocus();
    });

    it("says Saved to a screen reader once a save lands", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      const region = screen.getByRole("status");
      expect(region).toHaveTextContent("");
      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Mama Bubbele!");
      expect(region).toHaveTextContent(/^Saved$/);
    });

    it("a carried edit typed back to the saved caption keeps the box open", async () => {
      const user = userEvent.setup();
      await store.put(waitingItem());
      const { container, rerender } = render(<JournalEditor {...DRAFT_PROPS} />);
      await screen.findByText("Trying again soon");
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      await user.click(within(polaroid).getByRole("button", { name: "Edit your waiting entry" }));
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "!");

      send.mockResolvedValue({ ok: true });
      fireEvent(window, new Event("online"));
      await screen.findByText("Sending now. You can save your change once it’s posted.");
      rerender(<JournalEditor {...BASE_PROPS} entryId="cwaiting00000000000000001" initialBody="Market at dusk" />);
      expect(screen.getByAltText("beach.jpg")).toBeInTheDocument();

      await user.type(screen.getByRole("textbox", { name: "Caption" }), "{Backspace}");
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Market at dusk");
      expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    });

    it("text typed during a save keeps the box open after it lands, even once deleted", async () => {
      const user = userEvent.setup();
      let release!: (v: { success: true }) => void;
      vi.mocked(saveJournalEntry).mockReturnValueOnce(new Promise((r) => { release = r; }) as never);
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      const caption = screen.getByRole("textbox", { name: "Caption" });
      await user.type(caption, "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await user.type(caption, "?");
      release({ success: true });
      await waitFor(() => expect(counter().textContent).toMatch(/^Unsaved changes · /));
      await user.type(caption, "{Backspace}");
      expect(screen.getByRole("textbox", { name: "Caption" })).toHaveValue("Mama Bubbele!");
      expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    });
  });

  describe("status line sits under the caption box", () => {
    function expectUnderTheBox() {
      const box = screen.getByRole("textbox", { name: "Caption" });
      const status = counter();
      expect(box.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(box.parentElement).toBe(status.parentElement);
      expect(status.className).toContain("text-right");
    }

    it("on a draft", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await user.upload(fileInput(container), new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" }));
      await screen.findByRole("textbox", { name: "Caption" });
      expectUnderTheBox();
    });

    it("on a posted entry with its box open", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="Mama Bubbele" />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      expectUnderTheBox();
      expect(counter().textContent).toBe("Saved · 12 / 1500");
    });

    it("on a waiting entry in edit", async () => {
      const user = userEvent.setup();
      await store.put(waitingItem());
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      await screen.findByText("Trying again soon");
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      await user.click(within(polaroid).getByRole("button", { name: "Edit your waiting entry" }));
      expectUnderTheBox();
    });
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
      render(<JournalEditor {...DRAFT_PROPS} />);
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /remove/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("with a photo, Edit opens the caption box", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      const caption = screen.getByRole("textbox", { name: "Caption" });
      expect(caption).toHaveValue("Hello world");
      expect(caption).toHaveAttribute("placeholder", "Say something about it (optional)");
    });

    it("clearing the caption saves it empty and never removes the entry", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      await user.clear(screen.getByRole("textbox", { name: "Caption" }));
      await user.click(screen.getByRole("button", { name: "Save" }));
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
      await waitFor(() => expect(screen.queryByText("Hello world")).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Add a caption" })).toBeInTheDocument();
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

      await user.click(screen.getByRole("button", { name: "Edit" }));
      const textarea = screen.getByRole("textbox", { name: "Caption" });
      await user.type(textarea, " more");
      await user.click(screen.getByRole("button", { name: "Save" }));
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

  // Spec K: a visible "n / 1500" counter, server-enforced on new/changed text
  // (lib/journal-window.ts JOURNAL_NOTE_MAX). The client mirrors the same
  // rule (journalBodyExceedsLimit) so Save is disabled before the round trip.
  describe("1500-char counter (Task 7 / spec K)", () => {
    it("updates the counter as you type", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      await user.click(screen.getByRole("button", { name: "Add a caption" }));

      const textarea = screen.getByRole("textbox", { name: "Caption" });
      await user.type(textarea, "Hello");

      expect(counter().textContent).toContain("5 / 1500");
    });

    it("turns the counter destructive and disables Save once new text exceeds 1500 characters", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      await user.click(screen.getByRole("button", { name: "Add a caption" }));

      const textarea = screen.getByRole("textbox", { name: "Caption" });
      await user.click(textarea);
      fireEvent.change(textarea, { target: { value: "a".repeat(1501) } });

      const status = counter();
      expect(status.textContent).toContain("1501 / 1500");
      expect(status.querySelector(".text-destructive")).not.toBeNull();

      const saveButton = screen.getByRole("button", { name: /^save$/i });
      expect(saveButton).toBeDisabled();
      expect(
        screen.getByText(/shorten to under 1500 to edit/i),
      ).toBeInTheDocument();
    });

    it("does not autosave on blur while new text is over the limit", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      await user.click(screen.getByRole("button", { name: "Add a caption" }));
      const textarea = screen.getByRole("textbox", { name: "Caption" });
      fireEvent.change(textarea, { target: { value: "a".repeat(1501) } });
      fireEvent.blur(textarea);

      expect(saveJournalEntry).not.toHaveBeenCalled();
    });

    it("re-enables Save once the over-limit text is shortened back under the cap", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      await user.click(screen.getByRole("button", { name: "Add a caption" }));
      const textarea = screen.getByRole("textbox", { name: "Caption" });
      fireEvent.change(textarea, { target: { value: "a".repeat(1501) } });
      fireEvent.change(textarea, { target: { value: "a".repeat(400) } });

      expect(screen.getByRole("button", { name: /^save$/i })).not.toBeDisabled();
      expect(screen.queryByText(/shorten to under 1500 to edit/i)).not.toBeInTheDocument();
    });

    it("keeps a legacy note already over 1500 chars fully visible and editable, with a shorten-to-edit note, but does not block on the unchanged text", async () => {
      const user = userEvent.setup();
      const longBody = "x".repeat(1600);
      render(<JournalEditor {...BASE_PROPS} initialBody={longBody} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));

      const textarea = screen.getByRole("textbox", { name: "Caption" }) as HTMLTextAreaElement;
      // Full legacy text is present, not truncated.
      expect(textarea.value).toHaveLength(1600);
      expect(counter().textContent).toContain("1600 / 1500");
      // Unchanged from what's stored — no unsaved changes, so no destructive
      // Save-blocking state; the shorten note reflects the length regardless.
      expect(screen.getByText(/shorten to under 1500 to edit/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    });

    it("a stored caption of 600 characters edits freely", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody={"a".repeat(600)} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));

      expect(screen.queryByText(/shorten to under/i)).toBeNull();
      expect(counter().textContent).toContain("600 / 1500");
      expect(counter().querySelector(".text-destructive")).toBeNull();
    });

    it("refuses to save a legacy over-limit entry that was edited but is still over the limit", async () => {
      const user = userEvent.setup();
      const longBody = "x".repeat(1600);
      render(<JournalEditor {...BASE_PROPS} initialBody={longBody} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));

      const textarea = screen.getByRole("textbox", { name: "Caption" });
      fireEvent.change(textarea, { target: { value: "y".repeat(1550) } });

      expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();
    });

    it("separates the save status from the counter", async () => {
      const user = userEvent.setup();
      render(<JournalEditor {...BASE_PROPS} initialBody="" />);
      await user.click(screen.getByRole("button", { name: "Add a caption" }));
      expect(counter().textContent).toBe("Saved · 0 / 1500");
      await user.type(screen.getByRole("textbox", { name: "Caption" }), "Hi");
      expect(counter().textContent).toBe("Unsaved changes · 2 / 1500");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Hi")).toBeInTheDocument();
      expect(screen.queryByText(/ \/ 1500/)).toBeNull();
    });
  });

  describe("the posted photo (Task 7 / spec K)", () => {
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
      expect(row.classList.contains("items-center")).toBe(true);
    });

    it("reads the viewer as 'You' in the strip", () => {
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      expect(within(polaroid).getByText(/^You$/)).toBeInTheDocument();
      expect(polaroid.textContent).not.toMatch(/saved|ago/);
    });

    it("puts the caption after the polaroid, 3 rows to start, in a container-query root", async () => {
      const user = userEvent.setup();
      const { container } = render(<JournalEditor {...BASE_PROPS} />);
      await user.click(screen.getByRole("button", { name: "Edit" }));
      const polaroid = container.querySelector('[data-slot="journal-polaroid"]') as HTMLElement;
      const caption = screen.getByRole("textbox", { name: "Caption" });
      expect(polaroid.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(caption).toHaveAttribute("rows", "3");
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
      const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
      expect(container.querySelector('[data-slot="journal-polaroid"]')).toBeNull();
      expect(screen.queryByRole("button", { name: /View photo/ })).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
    });
  });

  describe("'Keep off Share links' switch (spec L)", () => {
    it("is not offered before there is a photo", () => {
      render(<JournalEditor {...DRAFT_PROPS} />);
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

  it("keeps the typed text and names the connection when a Save fails offline", async () => {
    const user = userEvent.setup();
    vi.mocked(saveJournalEntry).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<JournalEditor {...BASE_PROPS} />);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const textarea = screen.getByRole("textbox", { name: "Caption" });
    await user.clear(textarea);
    await user.type(textarea, "Ate at the station");
    goOffline();
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(textarea).toHaveValue("Ate at the station");
  });

  it("posts offline into the Outbox, with no connection error", async () => {
    const user = userEvent.setup();
    const { container } = render(<JournalEditor {...DRAFT_PROPS} />);
    goOffline();
    await user.upload(fileInput(container), new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" }));
    await user.click(screen.getByRole("button", { name: "Post" }));

    expect(await screen.findByText("Waiting for signal")).toBeInTheDocument();
    expect(screen.queryByText(OFFLINE_MESSAGE)).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});
