import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SnackView } from "@/lib/snacks";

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
  });
  afterEach(() => {
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });

  it("adds a Snack with only a name", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Glühwein");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(createSnack).toHaveBeenCalledWith("t1", { date: DATE, name: "Glühwein", where: "", stopId: null });
    expect(uploadAttachment).not.toHaveBeenCalled();
    expect(saveVerdict).not.toHaveBeenCalled();
  });

  it("uploads the photo and gives the Verdict after the Snack is made", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.upload(screen.getByLabelText("Choose a photo"), photoFile());
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
    await user.type(screen.getByRole("textbox", { name: "Where (optional)" }), "Naschmarkt");
    await user.click(screen.getByRole("radio", { name: "7" }));
    await user.type(screen.getByRole("textbox", { name: "Comment (optional)" }), "salty");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));

    expect(createSnack).toHaveBeenCalledWith("t1", { date: DATE, name: "Pretzel", where: "Naschmarkt", stopId: null });
    const fd = vi.mocked(uploadAttachment).mock.calls[0][0];
    expect(fd.get("tripId")).toBe("t1");
    expect(fd.get("targetType")).toBe("SNACK");
    expect(fd.get("targetId")).toBe("s9");
    expect(fd.get("file")).toBeInstanceOf(File);
    expect(saveVerdict).toHaveBeenCalledWith("t1", "s9", { score: 7, comment: "salty" });

    const created = vi.mocked(createSnack).mock.invocationCallOrder[0];
    const uploaded = vi.mocked(uploadAttachment).mock.invocationCallOrder[0];
    const judged = vi.mocked(saveVerdict).mock.invocationCallOrder[0];
    expect(created).toBeLessThan(uploaded);
    expect(uploaded).toBeLessThan(judged);
  });

  it("keeps the Snack and says so when the photo fails", async () => {
    vi.mocked(uploadAttachment).mockResolvedValue({ success: false, errors: { _: ["Storage is full."] } });
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.upload(screen.getByLabelText("Take a photo"), photoFile());
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    expect(await screen.findByText("Snack added, but the photo didn't upload. Open it to try again.")).toBeInTheDocument();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(createSnack).toHaveBeenCalledTimes(1);
  });

  it("refuses to submit offline and calls nothing", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderAdd();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Pretzel");
    goOffline();
    await user.click(screen.getByRole("button", { name: "Add snack" }));
    expect(await screen.findByText("You're offline. Add this snack when you're connected.")).toBeInTheDocument();
    expect(createSnack).not.toHaveBeenCalled();
    expect(uploadAttachment).not.toHaveBeenCalled();
    expect(saveVerdict).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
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
    await waitFor(() =>
      expect(createSnack).toHaveBeenCalledWith("t1", { date: DATE, name: "Mozartkugel", where: "", stopId: "st1" }),
    );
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
    await waitFor(() =>
      expect(createSnack).toHaveBeenCalledWith("t1", { date: "2026-12-04", name: "Kaiserschmarrn", where: "", stopId: null }),
    );
  });

  it("defaults to the arriving Stop when three Stops cover the day", () => {
    renderAdd({
      stopOptionsByDate: { [DATE]: [{ ...VIENNA, isDefault: false }, { id: "st3", name: "Graz", isDefault: true }, { ...SALZBURG, isDefault: false }] },
    });
    const choice = screen.getByRole("radiogroup", { name: "Stop" });
    expect(within(choice).getByRole("radio", { name: "Graz" })).toBeChecked();
  });

  it("words the offline message for editing, not adding", async () => {
    const user = userEvent.setup();
    renderAdd({ snack: EXISTING });
    goOffline();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("You're offline. This snack can't be saved right now.")).toBeInTheDocument();
    expect(screen.queryByText(/Add this snack/)).not.toBeInTheDocument();
    expect(updateSnack).not.toHaveBeenCalled();
  });

  it("hides the Day picker when there is only one day to choose", () => {
    renderAdd({ snack: EXISTING });
    expect(screen.queryByRole("combobox", { name: "Day" })).not.toBeInTheDocument();
  });
});
