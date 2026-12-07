import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { viewVerdicts, type RawVerdict, type SnackView } from "@/lib/snacks";

vi.mock("@/server/actions/snacks", () => ({
  createSnack: vi.fn(),
  updateSnack: vi.fn(),
  deleteSnack: vi.fn(),
  saveVerdict: vi.fn().mockResolvedValue({ success: true }),
  deleteVerdict: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}));

import { saveVerdict, deleteVerdict } from "@/server/actions/snacks";
import { SnackCard } from "./snack-card";

const ME = { id: "u1", name: "Cam", image: null };
const XANNI = { id: "u2", name: "Xanni", image: null };

function makeSnack(raw: RawVerdict[], overrides: Partial<SnackView> = {}): SnackView {
  return {
    id: "s1",
    date: "2026-12-05",
    name: "Glühwein",
    where: "",
    stop: null,
    stopOptions: [],
    photo: null,
    addedBy: ME,
    createdAt: "2026-12-05T10:00:00.000Z",
    ...viewVerdicts(raw, ME.id),
    ...overrides,
  };
}

function renderCard(snack: SnackView) {
  return render(<SnackCard tripId="t1" snack={snack} dates={[snack.date]} stopOptionsByDate={{ [snack.date]: [] }} />);
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { value, configurable: true });
}

describe("SnackCard", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => setOnline(true));

  it("says so offline instead of giving a verdict", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("radio", { name: "8" }));
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    expect(await screen.findByText("You're offline. Your verdict can't be saved right now.")).toBeInTheDocument();
    expect(saveVerdict).not.toHaveBeenCalled();
  });

  it("says so offline instead of removing a verdict", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Remove my verdict" }));
    expect(await screen.findByText("You're offline. Remove your verdict when you're connected.")).toBeInTheDocument();
    expect(deleteVerdict).not.toHaveBeenCalled();
  });

  it("says so offline instead of updating a verdict", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Update verdict" }));
    expect(await screen.findByText("You're offline. Your verdict can't be saved right now.")).toBeInTheDocument();
    expect(saveVerdict).not.toHaveBeenCalled();
  });

  it("says the other Traveller has scored without showing their score", () => {
    renderCard(makeSnack([{ author: XANNI, score: 9, comment: "Best of the trip" }]));
    expect(screen.getByText("Xanni has scored this")).toBeInTheDocument();
    expect(screen.queryByLabelText("Score 9")).not.toBeInTheDocument();
    expect(screen.queryByText("Best of the trip")).not.toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Score out of 10" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give verdict" })).toBeDisabled();
  });

  it("shows both Verdicts and the combined score once the viewer has scored", () => {
    renderCard(
      makeSnack([
        { author: ME, score: 8, comment: "good" },
        { author: XANNI, score: 9, comment: "Best of the trip" },
      ]),
    );
    expect(screen.getByLabelText("Score 8")).toBeInTheDocument();
    expect(screen.getByLabelText("Score 9")).toBeInTheDocument();
    expect(screen.getByLabelText("Score 8.5")).toBeInTheDocument();
    expect(screen.getByText("good")).toBeInTheDocument();
    expect(screen.getByText("Best of the trip")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Change" })).toHaveLength(1);
  });

  it("sends the tapped score and comment as the viewer's Verdict", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("radio", { name: "8" }));
    await user.type(screen.getByRole("textbox", { name: "Comment (optional)" }), "good");
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    await waitFor(() => expect(saveVerdict).toHaveBeenCalledWith("t1", "s1", { score: 8, comment: "good" }));
  });

  it("shows a refused score beside the buttons and a refused comment beside the comment", async () => {
    vi.mocked(saveVerdict).mockResolvedValueOnce({ success: false, errors: { score: ["Pick a score from 1 to 10."] } });
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("radio", { name: "8" }));
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    const scoreError = await screen.findByText("Pick a score from 1 to 10.");
    expect(screen.getByRole("radiogroup", { name: "Score out of 10" }).compareDocumentPosition(scoreError) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scoreError.compareDocumentPosition(screen.getByRole("textbox", { name: "Comment (optional)" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    vi.mocked(saveVerdict).mockResolvedValueOnce({ success: false, errors: { comment: ["Too long."] } });
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    const commentError = await screen.findByText("Too long.");
    expect(screen.queryByText("Pick a score from 1 to 10.")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Comment (optional)" }).compareDocumentPosition(commentError) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    vi.mocked(saveVerdict).mockResolvedValueOnce({ success: false, errors: { _: ["That snack is gone."] } });
    await user.click(screen.getByRole("button", { name: "Give verdict" }));
    expect(await screen.findByText("That snack is gone.")).toBeInTheDocument();
    expect(screen.queryByText("Too long.")).not.toBeInTheDocument();
  });

  it("removes the viewer's Verdict", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([{ author: ME, score: 6, comment: "fine" }]));
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("radio", { name: "6" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("textbox", { name: "Comment (optional)" })).toHaveValue("fine");
    await user.click(screen.getByRole("button", { name: "Remove my verdict" }));
    await waitFor(() => expect(deleteVerdict).toHaveBeenCalledWith("t1", "s1"));
  });

  it("labels the button Update verdict when changing one, and lets a Traveller's name wrap", async () => {
    const user = userEvent.setup();
    renderCard(
      makeSnack([
        { author: ME, score: 6, comment: "fine" },
        { author: XANNI, score: 7, comment: "" },
      ]),
    );
    const name = screen.getByText("Xanni");
    expect(name).toHaveClass("min-w-0", "break-words");
    expect(name).not.toHaveClass("flex-1", "truncate");
    const group = name.parentElement!;
    expect(group).toHaveClass("grow", "basis-auto", "min-w-0");
    expect(group.parentElement).toHaveClass("flex-wrap");
    expect(group.children).toHaveLength(2);
    expect(group.parentElement!.children).toHaveLength(2);
    expect(within(group).queryByText("7")).not.toBeInTheDocument();
    expect(within(group.parentElement!).getByText("7")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("button", { name: "Update verdict" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Give verdict" })).not.toBeInTheDocument();
  });

  it("shows where and Stop together, and neither when both are missing", () => {
    const first = renderCard(makeSnack([], { where: "Naschmarkt", stop: { id: "st1", name: "Vienna" } }));
    expect(screen.getByText("Naschmarkt · Vienna")).toBeInTheDocument();
    first.unmount();

    const second = renderCard(makeSnack([], { where: "", stop: { id: "st1", name: "Vienna" } }));
    expect(screen.getByText("Vienna")).toBeInTheDocument();
    expect(screen.queryByText(/·/)).not.toBeInTheDocument();
    second.unmount();

    const { container } = renderCard(makeSnack([], { where: "", stop: null }));
    expect(container.querySelector("[data-snack-meta]")).toBeNull();
  });

  it("renders a 60-character unbroken name without a horizontal scrollbar class", () => {
    const name = "G".repeat(60);
    const { container } = renderCard(makeSnack([], { name }));
    const heading = screen.getByRole("heading", { name });
    expect(heading).toHaveClass("break-words");
    expect(heading).toHaveClass("min-w-0");
    let el: HTMLElement | null = heading;
    while (el && el.parentElement && el.parentElement !== container) {
      const parent: HTMLElement = el.parentElement;
      expect(parent.className).not.toMatch(/overflow-x-(auto|scroll)/);
      const rowFlex = /(^|\s)flex(\s|$)/.test(parent.className) && !/(^|\s)flex-col(\s|$)/.test(parent.className);
      if (rowFlex) expect(el).toHaveClass("min-w-0");
      el = parent;
    }
  });

  it("opens the edit sheet from the card's menu", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([]));
    await user.click(screen.getByRole("button", { name: "More for Glühwein" }));
    await user.click(await screen.findByText("Edit"));
    const sheet = await screen.findByRole("dialog", { name: "Edit snack" });
    expect(within(sheet).getByRole("textbox", { name: "Name" })).toHaveValue("Glühwein");
  });

  it("opens the full-size photo from the thumbnail", async () => {
    const user = userEvent.setup();
    renderCard(makeSnack([], { photo: { id: "a1", url: "/api/attachments/a1", smallUrl: "/api/attachments/a1?size=sm" } }));
    const thumb = screen.getByRole("button", { name: "View Glühwein photo" });
    expect(thumb.querySelector("img")).toHaveAttribute("src", "/api/attachments/a1?size=sm");
    await user.click(thumb);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector("img")).toHaveAttribute("src", "/api/attachments/a1");
  });
});
