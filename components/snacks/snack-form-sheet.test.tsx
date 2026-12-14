import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SnackView } from "@/lib/snacks";
import type { OutboxItem } from "@/lib/outbox/types";
import { CLIENT_ID } from "@/lib/outbox/client-id";
import { UNREADABLE_PHOTO } from "@/lib/outbox/types";
import { PhotoNotKeptError } from "@/lib/outbox/store";
import { NOT_KEPT_ON_PHONE } from "@/components/snacks/snack-offline";
import { PHOTO_GETTING_READY, PICKED_PHOTO_UNREADABLE } from "@/components/outbox/ready-photo";

const outbox = vi.hoisted(() => ({
  userId: "u1",
  items: [] as OutboxItem[],
  enqueue: vi.fn(),
  update: vi.fn(),
  discard: vi.fn(),
  retry: vi.fn(),
  sendNow: vi.fn(),
  pruneSeen: vi.fn(),
}));
vi.mock("@/components/outbox/outbox-context", () => ({ useOutbox: () => ({ ...outbox }) }));

vi.mock("@/server/actions/snacks", () => ({
  createSnack: vi.fn(),
  updateSnack: vi.fn(),
  deleteSnack: vi.fn(),
  saveVerdict: vi.fn(),
  deleteVerdict: vi.fn(),
}));
vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}));
vi.mock("@/lib/image-compress", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/image-compress")>();
  return { ...real, compressImage: vi.fn(async (f: File) => f), compressJournalSmall: vi.fn(async () => null) };
});

import { createSnack, updateSnack, deleteSnack, saveVerdict } from "@/server/actions/snacks";
import { compressImage, compressJournalSmall, oversizeUploadMessage } from "@/lib/image-compress";
import { uploadAttachment, deleteAttachment } from "@/server/actions/attachments";
import { Toaster } from "@/components/ui/toaster";
import { SnackFormSheet } from "./snack-form-sheet";

const DATE = "2026-12-05";
const VIENNA = { id: "st1", name: "Vienna" };
const SALZBURG = { id: "st2", name: "Salzburg" };

function renderAdd(props: Partial<React.ComponentProps<typeof SnackFormSheet>> = {}) {
  const onOpenChange = vi.fn();
  render(
    <>
      <SnackFormSheet
        tripId="t1"
        open
        onOpenChange={onOpenChange}
        date={DATE}
        dates={[DATE]}
        stopOptionsByDate={{ [DATE]: [] }}
        {...props}
      />
      <Toaster />
    </>,
  );
  return { onOpenChange };
}

const photoFile = () => new File(["x"], "pretzel.jpg", { type: "image/jpeg" });

const EXISTING: SnackView = {
  id: "s1",
  date: DATE,
  name: "Pretzel",
  where: "Naschmarkt",
  stop: null,
  stopOptions: [],
  photo: null,
  addedBy: { id: "u1", name: "Cam", image: null },
  createdAt: "2026-12-05T10:00:00.000Z",
  verdicts: [],
  myVerdict: null,
  waitingOnMe: true,
  qualifies: false,
  combined: null,
  spread: null,
};

type SnackItem = Extract<OutboxItem, { kind: "snack" }>;

const WAITING: SnackItem = {
  kind: "snack",
  id: "cwaiting00000000000000000",
  userId: "u1",
  tripId: "t1",
  createdAt: 1,
  status: "waiting",
  error: null,
  attempts: 0,
  nextAttemptAt: 0,
  snack: { date: DATE, name: "Strudel", where: "Café", stopId: null },
  photo: { id: "cphoto0000000000000000000", file: new Blob(["x"]), small: null, name: "strudel.webp", type: "image/webp" },
  verdict: { score: 6, comment: "ok" },
};

const enqueued = () => vi.mocked(outbox.enqueue).mock.calls[0]?.[0] as SnackItem;

function goOffline() {
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
}

describe("SnackFormSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createSnack).mockResolvedValue({ success: true, id: "s9" });
    vi.mocked(updateSnack).mockResolvedValue({ success: true });
    vi.mocked(deleteSnack).mockResolvedValue({ success: true });
    vi.mocked(saveVerdict).mockResolvedValue({ success: true });
    vi.mocked(uploadAttachment).mockResolvedValue({ success: true, id: "a1" });
    vi.mocked(deleteAttachment).mockResolvedValue({ success: true });
    outbox.items = [];
    outbox.enqueue.mockResolvedValue(undefined);
    outbox.update.mockResolvedValue(undefined);
    outbox.discard.mockResolvedValue(undefined);
  });
  afterEach(() => {
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });

  it("adding closes at once and puts the Snack in the Outbox", async () => {
    const small = new File(["s"], "pretzel-sm.webp", { type: "image/webp" });
    const compressed = new File(["c"], "pretzel.webp", { type: "image/webp" });
    vi.mocked(compressImage).mockResolvedValueOnce(compressed);
    vi.mocked(compressJournalSmall).mockResolvedValueOnce(small);
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.upload(screen.getByLabelText("Choose a photo"), photoFile());
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
    await user.type(screen.getByRole("textbox", { name: "Where (optional)" }), "Naschmarkt");
    await user.click(screen.getByRole("radio", { name: "7" }));
    await user.type(screen.getByRole("textbox", { name: "Comment (optional)" }), "salty");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));

    expect(createSnack).not.toHaveBeenCalled();
    expect(uploadAttachment).not.toHaveBeenCalled();
    expect(saveVerdict).not.toHaveBeenCalled();
    const item = enqueued();
    expect(item).toMatchObject({
      kind: "snack",
      userId: "u1",
      tripId: "t1",
      status: "waiting",
      error: null,
      attempts: 0,
      nextAttemptAt: 0,
      snack: { date: DATE, name: "Pretzel", where: "Naschmarkt", stopId: null },
      verdict: { score: 7, comment: "salty" },
    });
    expect(item.id).toMatch(CLIENT_ID);
    expect(item.photo).toMatchObject({ id: expect.stringMatching(CLIENT_ID), name: "pretzel.webp", type: "image/webp" });
    expect(item.photo!.file.size).toBe(compressed.size);
    expect(item.photo!.small?.size).toBe(small.size);
    expect(item.photo!.id).not.toBe(item.id);
  });

  it("adds a Snack with Skipped as the verdict", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Glühwein");
    await user.click(screen.getByRole("button", { name: "Skipped" }));
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(enqueued()).toMatchObject({ snack: { name: "Glühwein" }, verdict: { score: null, comment: "" } });
  });

  it("adds while offline", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Glühwein");
    goOffline();
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(enqueued()).toMatchObject({ snack: { date: DATE, name: "Glühwein", where: "", stopId: null }, photo: null, verdict: null });
    expect(screen.queryByText(/offline/)).not.toBeInTheDocument();
    expect(createSnack).not.toHaveBeenCalled();
  });

  it("keeps the sheet open and says so when the phone can't keep the Snack", async () => {
    outbox.enqueue.mockRejectedValueOnce(new DOMException("full", "QuotaExceededError"));
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    expect(await screen.findByText("Couldn't save this on your phone. Try again.")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("says the photo didn't save and keeps the sheet open", async () => {
    outbox.enqueue.mockRejectedValueOnce(new PhotoNotKeptError());
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.upload(screen.getByLabelText("Choose a photo"), photoFile());
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    expect(await screen.findByText("That photo didn’t save on this phone. Pick it again.")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  describe("a waiting Snack whose photo can't be read", () => {
    const unreadable: SnackItem = {
      ...WAITING,
      status: "failed",
      error: UNREADABLE_PHOTO,
      photo: { ...WAITING.photo!, file: new Blob([]), small: null },
    };

    it("keeps it unless it is removed", async () => {
      outbox.items = [unreadable];
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ pending: unreadable });
      expect(document.querySelector("img")).toBeNull();
      expect(screen.getByText(UNREADABLE_PHOTO)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      const saved = outbox.update.mock.calls[0][0] as SnackItem;
      expect(saved.photo).toBe(unreadable.photo);
      expect(outbox.retry).toHaveBeenCalledWith(unreadable.id);
    });

    it("says so and keeps the sheet open when the stored photo can't be kept as it is", async () => {
      outbox.items = [unreadable];
      outbox.update.mockRejectedValueOnce(new Error(UNREADABLE_PHOTO));
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ pending: unreadable });
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText(NOT_KEPT_ON_PHONE)).toBeInTheDocument();
      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("removing it sends the Snack without it", async () => {
      outbox.items = [unreadable];
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ pending: unreadable });
      await user.click(screen.getByRole("button", { name: "Remove photo" }));
      expect(screen.queryByText(UNREADABLE_PHOTO)).toBeNull();
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(outbox.update).toHaveBeenCalledWith(expect.objectContaining({ id: unreadable.id, photo: null }));
      expect(outbox.retry).toHaveBeenCalledWith(unreadable.id);
    });

    it("takes a new one", async () => {
      outbox.items = [unreadable];
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ pending: unreadable });
      await user.upload(screen.getByLabelText("Choose a photo"), photoFile());
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      const saved = outbox.update.mock.calls[0][0] as SnackItem;
      expect(saved.photo?.id).not.toBe(unreadable.photo!.id);
      expect(saved.photo!.file.size).toBeGreaterThan(0);
      expect(outbox.retry).toHaveBeenCalledWith(unreadable.id);
    });
  });

  it("edits a waiting Snack's copy", async () => {
    outbox.items = [WAITING];
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({ pending: WAITING });
    expect(screen.getByRole("dialog", { name: "Edit snack" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "6" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("textbox", { name: "Comment (optional)" })).toHaveValue("ok");
    expect(document.querySelector("img")?.getAttribute("src")).toMatch(/^blob:/);
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Apfelstrudel");
    await user.click(screen.getByRole("radio", { name: "8" }));
    goOffline();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(outbox.update).toHaveBeenCalledWith({
      ...WAITING,
      snack: { ...WAITING.snack, name: "Apfelstrudel" },
      verdict: { score: 8, comment: "ok" },
    });
    expect(outbox.enqueue).not.toHaveBeenCalled();
    expect(updateSnack).not.toHaveBeenCalled();
  });

  it("deletes a waiting Snack after asking", async () => {
    outbox.items = [WAITING];
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({ pending: WAITING });
    await user.click(screen.getByRole("button", { name: "Delete snack" }));
    const confirm = await screen.findByRole("dialog", { name: "Delete this snack?" });
    expect(outbox.discard).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(outbox.discard).toHaveBeenCalledWith(WAITING.id));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(deleteSnack).not.toHaveBeenCalled();
  });

  it("sends a corrected Snack again after the server refused it", async () => {
    const failed: SnackItem = { ...WAITING, status: "failed", error: "You already have that." };
    outbox.items = [failed];
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({ pending: failed });
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(outbox.retry).toHaveBeenCalledWith(failed.id);
    expect(outbox.update.mock.invocationCallOrder[0]).toBeLessThan(outbox.retry.mock.invocationCallOrder[0]);
  });

  it("keeps a waiting Snack's Skipped when saved again", async () => {
    const didnt: SnackItem = { ...WAITING, verdict: { score: null, comment: "" } };
    outbox.items = [didnt];
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({ pending: didnt });
    expect(screen.getByRole("button", { name: "Skipped" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(outbox.update).toHaveBeenCalledWith(expect.objectContaining({ id: didnt.id, verdict: { score: null, comment: "" } }));
  });

  it("does not retry a waiting Snack after editing it", async () => {
    outbox.items = [WAITING];
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({ pending: WAITING });
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(outbox.retry).not.toHaveBeenCalled();
  });

  it("won't change a waiting Snack while it is sending", () => {
    outbox.items = [{ ...WAITING, status: "sending" }];
    renderAdd({ pending: WAITING });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete snack" })).toBeDisabled();
  });

  it("keeps the stored day in the picker when editing a Snack whose day is outside the Trip dates", () => {
    renderAdd({ snack: EXISTING, date: "2026-12-06", dates: ["2026-12-06", "2026-12-07"] });
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe(DATE);
    expect(select.options).toHaveLength(3);
  });

  it("offers the Stop choice only on a day with two Stops", async () => {
    const user = userEvent.setup();
    const first = render(
      <SnackFormSheet tripId="t1" open onOpenChange={() => {}} date={DATE} dates={[DATE]} stopOptionsByDate={{ [DATE]: [VIENNA] }} />,
    );
    expect(screen.queryByRole("radiogroup", { name: "Stop" })).not.toBeInTheDocument();
    first.unmount();

    renderAdd({ stopOptionsByDate: { [DATE]: [VIENNA, SALZBURG] } });
    const choice = screen.getByRole("radiogroup", { name: "Stop" });
    expect(within(choice).getByRole("radio", { name: "Salzburg" })).toBeInTheDocument();
    await user.click(within(choice).getByRole("radio", { name: "Vienna" }));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Mozartkugel");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    await waitFor(() => expect(enqueued()?.snack).toEqual({ date: DATE, name: "Mozartkugel", where: "", stopId: "st1" }));
  });

  it("counts the comment toward 200 and blocks the 201st character", async () => {
    const user = userEvent.setup();
    renderAdd();
    const comment = screen.getByRole("textbox", { name: "Comment (optional)" });
    expect(screen.getByText("0/200")).toBeInTheDocument();
    await user.click(comment);
    await user.paste("a".repeat(201));
    expect(comment).toHaveValue("a".repeat(200));
    expect(screen.getByText("200/200")).toBeInTheDocument();
  });

  it("asks before deleting, then deletes", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({ snack: EXISTING });
    await user.click(screen.getByRole("button", { name: "Delete snack" }));
    const confirm = await screen.findByRole("dialog", { name: "Delete this snack?" });
    expect(within(confirm).getByText("Its verdicts and photo go with it.")).toBeInTheDocument();
    expect(deleteSnack).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteSnack).toHaveBeenCalledWith("t1", "s1"));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("shows each refusal beside its field and a gone Snack at the top", async () => {
    vi.mocked(updateSnack).mockResolvedValue({ success: false, errors: { _: ["That snack is gone."] } });
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({ snack: EXISTING });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("That snack is gone.")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();

    vi.mocked(updateSnack).mockResolvedValue({ success: false, errors: { name: ["Too long."] } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Too long.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAttribute("aria-invalid", "true");
  });

  it("does not send a Stop when an unchanged day's Stop is hidden from the form", async () => {
    const user = userEvent.setup();
    renderAdd({ snack: EXISTING });
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateSnack).toHaveBeenCalled());
    expect(updateSnack).toHaveBeenCalledWith("t1", "s1", { date: DATE, name: "Pretzel", where: "Naschmarkt", stopId: undefined });
  });

  it("says so offline instead of deleting", async () => {
    const user = userEvent.setup();
    renderAdd({ snack: EXISTING });
    goOffline();
    await user.click(screen.getByRole("button", { name: "Delete snack" }));
    expect(await screen.findByText("You're offline. Delete this snack when you're connected.")).toBeInTheDocument();
    expect(deleteSnack).not.toHaveBeenCalled();
  });

  it("edits a Snack, moving it to another day and removing its photo", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd({
      snack: { ...EXISTING, photo: { id: "a7", url: "/api/attachments/a7", smallUrl: "/api/attachments/a7?size=sm" } },
      dates: ["2026-12-04", DATE],
      stopOptionsByDate: { "2026-12-04": [], [DATE]: [] },
    });
    expect(screen.queryByRole("radiogroup", { name: "Score out of 10" })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Day" }), "2026-12-04");
    await user.click(screen.getByRole("button", { name: "Remove photo" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(updateSnack).toHaveBeenCalledWith("t1", "s1", { date: "2026-12-04", name: "Pretzel", where: "Naschmarkt", stopId: null });
    expect(deleteAttachment).toHaveBeenCalledWith("a7");
  });

  it("offers the Day when adding on a Trip with several arrived days, defaulting to the day given", async () => {
    const user = userEvent.setup();
    renderAdd({ dates: ["2026-12-04", DATE], stopOptionsByDate: { "2026-12-04": [], [DATE]: [] } });
    const day = screen.getByRole("combobox", { name: "Day" });
    expect(day).toHaveValue(DATE);
    await user.selectOptions(day, "2026-12-04");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Kaiserschmarrn");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    await waitFor(() => expect(enqueued()?.snack).toEqual({ date: "2026-12-04", name: "Kaiserschmarrn", where: "", stopId: null }));
  });

  it("defaults to the arriving Stop when three Stops cover the day", () => {
    renderAdd({
      stopOptionsByDate: { [DATE]: [{ ...VIENNA, isDefault: false }, { id: "st3", name: "Graz", isDefault: true }, { ...SALZBURG, isDefault: false }] },
    });
    const choice = screen.getByRole("radiogroup", { name: "Stop" });
    expect(within(choice).getByRole("radio", { name: "Graz" })).toBeChecked();
  });

  it("editing a sent Snack offline still refuses", async () => {
    const user = userEvent.setup();
    renderAdd({ snack: EXISTING });
    goOffline();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("You're offline. This snack can't be saved right now.")).toBeInTheDocument();
    expect(screen.queryByText(/Add this snack/)).not.toBeInTheDocument();
    expect(updateSnack).not.toHaveBeenCalled();
    expect(outbox.update).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it("hides the Day picker when there is only one day to choose", () => {
    renderAdd({ snack: EXISTING });
    expect(screen.queryByRole("combobox", { name: "Day" })).not.toBeInTheDocument();
  });

  describe("a photo is checked when it is picked", () => {
    const pending = () => {
      let finish!: (f: File) => void;
      const promise = new Promise<File>((r) => { finish = r; });
      return { promise, finish };
    };
    const webp = (name: string, body = "w") => new File([body], name, { type: "image/webp" });
    const choose = () => screen.getByLabelText("Choose a photo");
    const preview = () => document.querySelector("img");

    async function pickReady(user: ReturnType<typeof userEvent.setup>, name: string, body = "w") {
      vi.mocked(compressImage).mockResolvedValueOnce(webp(name, body));
      await user.upload(choose(), photoFile());
      await waitFor(() => expect(preview()).not.toBeNull());
    }

    it("shows Getting photo ready… and holds Save until the photo is ready", async () => {
      const user = userEvent.setup();
      const check = pending();
      vi.mocked(compressImage).mockReturnValueOnce(check.promise);
      renderAdd();
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
      await user.upload(choose(), photoFile());

      expect(screen.getByText(PHOTO_GETTING_READY)).toHaveAttribute("role", "status");
      expect(preview()).toBeNull();
      expect(screen.getByRole("button", { name: "Add snack" })).toBeDisabled();

      check.finish(webp("a.webp"));
      await waitFor(() => expect(preview()).not.toBeNull());
      expect(screen.queryByText(PHOTO_GETTING_READY)).toBeNull();
      expect(screen.getByRole("button", { name: "Add snack" })).toBeEnabled();
    });

    it("says so at pick time when the photo can't be read, and adds the Snack without it", async () => {
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("heic"));
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd();
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
      await user.upload(choose(), photoFile());
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      expect(preview()).toBeNull();
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Pretzel");

      await user.click(screen.getByRole("button", { name: "Add snack" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(enqueued()).toMatchObject({ snack: { name: "Pretzel" }, photo: null });
    });

    it("shows the too-big message at pick time", async () => {
      const huge = new File([new Uint8Array(5 * 1024 * 1024)], "huge.heic", { type: "image/heic" });
      vi.mocked(compressImage).mockResolvedValueOnce(huge);
      const user = userEvent.setup();
      renderAdd();
      await user.upload(choose(), photoFile());
      expect(await screen.findByText(oversizeUploadMessage(huge)!)).toBeInTheDocument();
      expect(preview()).toBeNull();
      expect(outbox.enqueue).not.toHaveBeenCalled();
    });

    it("keeps the first photo when a second pick is refused, and adds the first", async () => {
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd();
      await pickReady(user, "first.webp", "first");
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("heic"));
      await user.upload(choose(), photoFile());
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      expect(preview()).not.toBeNull();

      await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
      await user.click(screen.getByRole("button", { name: "Add snack" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(enqueued().photo?.name).toBe("first.webp");
      expect(enqueued().photo?.file.size).toBe(5);
    });

    it("adds the prepared photo and compresses once in total", async () => {
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd();
      await pickReady(user, "ready.webp", "ready");
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
      await user.click(screen.getByRole("button", { name: "Add snack" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(enqueued().photo).toMatchObject({ name: "ready.webp", type: "image/webp" });
      expect(enqueued().photo?.file.size).toBe(5);
      expect(compressImage).toHaveBeenCalledTimes(1);
    });

    it("Remove photo during a check leaves no preview and no error once it resolves", async () => {
      const user = userEvent.setup();
      const check = pending();
      vi.mocked(compressImage).mockReturnValueOnce(check.promise);
      renderAdd();
      await user.upload(choose(), photoFile());
      await user.click(screen.getByRole("button", { name: "Remove photo" }));
      expect(screen.queryByText(PHOTO_GETTING_READY)).toBeNull();
      check.finish(webp("late.webp"));
      await new Promise((r) => setTimeout(r, 20));
      expect(preview()).toBeNull();
      expect(screen.queryByText(PICKED_PHOTO_UNREADABLE)).toBeNull();
    });

    it("editing a posted Snack uploads the prepared photo, compressing once in total", async () => {
      const small = new File(["sm"], "ready-sm.webp", { type: "image/webp" });
      vi.mocked(compressImage).mockResolvedValueOnce(webp("ready.webp", "ready"));
      vi.mocked(compressJournalSmall).mockResolvedValueOnce(small);
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ snack: EXISTING });
      await user.upload(choose(), photoFile());
      await waitFor(() => expect(preview()).not.toBeNull());
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      const fd = vi.mocked(uploadAttachment).mock.calls[0][0] as FormData;
      expect((fd.get("file") as File).name).toBe("ready.webp");
      expect((fd.get("file") as File).size).toBe(5);
      expect((fd.get("small") as File).size).toBe(2);
      expect(compressImage).toHaveBeenCalledTimes(1);
    });

    it("editing a posted Snack with a photo keeps it showing when a pick is refused", async () => {
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("heic"));
      const user = userEvent.setup();
      renderAdd({ snack: { ...EXISTING, photo: { id: "a7", url: "/api/attachments/a7", smallUrl: "/api/attachments/a7?size=sm" } } });
      await user.upload(choose(), photoFile());
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      expect(preview()?.getAttribute("src")).toBe("/api/attachments/a7?size=sm");
    });

    const POSTED = { ...EXISTING, photo: { id: "a7", url: "/api/attachments/a7", smallUrl: "/api/attachments/a7?size=sm" } };

    it("Remove photo then a refused pick keeps the posted photo removed, and Save deletes it", async () => {
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("heic"));
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ snack: POSTED });
      await user.click(screen.getByRole("button", { name: "Remove photo" }));
      await user.upload(choose(), photoFile());
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      expect(preview()).toBeNull();
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(deleteAttachment).toHaveBeenCalledWith("a7");
      expect(uploadAttachment).not.toHaveBeenCalled();
    });

    it("Remove photo then a good pick uploads the new photo", async () => {
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ snack: POSTED });
      await user.click(screen.getByRole("button", { name: "Remove photo" }));
      await pickReady(user, "new.webp", "new");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      const fd = vi.mocked(uploadAttachment).mock.calls[0][0] as FormData;
      expect((fd.get("file") as File).name).toBe("new.webp");
      expect(deleteAttachment).not.toHaveBeenCalled();
    });

    it("a waiting Snack: Remove photo then a refused pick saves with no photo", async () => {
      outbox.items = [WAITING];
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("heic"));
      const user = userEvent.setup();
      const { onOpenChange } = renderAdd({ pending: WAITING });
      await user.click(screen.getByRole("button", { name: "Remove photo" }));
      await user.upload(choose(), photoFile());
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(vi.mocked(outbox.update).mock.calls[0][0]).toMatchObject({ photo: null });
    });

    it("Remove photo clears a refusal shown beside the existing photo", async () => {
      vi.mocked(compressImage).mockRejectedValueOnce(new Error("heic"));
      const user = userEvent.setup();
      renderAdd({ snack: POSTED });
      await user.upload(choose(), photoFile());
      expect(await screen.findByText(PICKED_PHOTO_UNREADABLE)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Remove photo" }));
      expect(screen.queryByText(PICKED_PHOTO_UNREADABLE)).toBeNull();
    });

    it("does not show the unreadable stored-photo line while a re-pick is being checked", async () => {
      const unreadable: SnackItem = { ...WAITING, status: "failed", error: UNREADABLE_PHOTO, photo: { ...WAITING.photo!, file: new Blob([]), small: null } };
      outbox.items = [unreadable];
      const user = userEvent.setup();
      const check = pending();
      vi.mocked(compressImage).mockReturnValueOnce(check.promise);
      renderAdd({ pending: unreadable });
      expect(screen.getByText(UNREADABLE_PHOTO)).toBeInTheDocument();
      await user.upload(choose(), photoFile());
      expect(screen.getByText(PHOTO_GETTING_READY)).toBeInTheDocument();
      expect(screen.queryByText(UNREADABLE_PHOTO)).toBeNull();
    });
  });
});
