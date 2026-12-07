import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { OutboxItem } from "@/lib/outbox/types";
import type { TodaysJournalData } from "@/lib/journal-loader";
import type { AttachmentView } from "@/lib/attachment-view";

const editorProps = vi.hoisted(() => vi.fn());
vi.mock("@/components/trip/journal-editor", () => ({
  JournalEditor: (props: Record<string, unknown>) => {
    editorProps(props);
    return <div data-testid="journal-editor" />;
  },
}));

import { OutboxContext, type Outbox } from "@/components/outbox/outbox-context";
import { JournalStrip } from "./journal-strip";

const DATE = "2026-12-07";

const photo = (id: string, uploadedById: string): AttachmentView => ({
  id,
  filename: `${id}.jpg`,
  mime: "image/jpeg",
  size: 1,
  url: `/api/attachments/${id}`,
  uploadedById,
  createdAt: new Date("2026-12-07T10:00:00Z"),
});

const XANNI = { id: "u2", name: "Xanni", image: null };

const other = { traveller: XANNI, body: "Lake day", updatedAt: new Date("2026-12-07T11:00:00Z"), photo: photo("p2", "u2") };

const waitingEntry = (id: string, status: OutboxItem["status"] = "waiting"): OutboxItem => ({
  kind: "journal",
  id,
  userId: "u1",
  tripId: "t1",
  createdAt: 1,
  status,
  error: null,
  attempts: 0,
  nextAttemptAt: 0,
  date: DATE,
  caption: "Waiting caption",
  hiddenFromShares: false,
  photo: { id: "ph", file: new Blob(["x"], { type: "image/jpeg" }), small: null, name: "a.jpg", type: "image/jpeg" },
});

let outbox: Outbox;

function renderStrip(data: Partial<TodaysJournalData>, items: OutboxItem[] = []) {
  outbox = { userId: "u1", items, enqueue: vi.fn(), update: vi.fn(), discard: vi.fn(), retry: vi.fn(), pruneSeen: vi.fn() };
  return render(
    <OutboxContext.Provider value={outbox}>
      <JournalStrip tripId="t1" date={DATE} userId="u1" mine={null} minePhoto={null} others={[]} {...data} />
    </OutboxContext.Provider>,
  );
}

beforeEach(() => {
  editorProps.mockClear();
  globalThis.URL.createObjectURL ??= vi.fn(() => "blob:x");
  globalThis.URL.revokeObjectURL ??= vi.fn();
});

describe("JournalStrip", () => {
  it("offers Add your photo of the day when I have none", async () => {
    renderStrip({ others: [other] });
    await userEvent.click(screen.getByRole("button", { name: "Add your photo of the day" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByTestId("journal-editor")).toBeInTheDocument();
    expect(editorProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ tripId: "t1", userId: "u1", date: DATE, entryId: null, photo: null }),
    );
  });

  it("shows two polaroids side by side", () => {
    const { container } = renderStrip({
      mine: { id: "e1", body: "Mine", updatedAt: null, hiddenFromShares: false },
      minePhoto: photo("p1", "u1"),
      others: [other],
    });
    const row = container.querySelector('[data-slot="journal-strip"]')!;
    const tiles = [...row.children] as HTMLElement[];
    expect(tiles).toHaveLength(2);
    expect(row.className).toMatch(/\bflex-nowrap\b/);
    expect(tiles.map((t) => t.className.match(/max-w-\[\d+px\]/)?.[0])).toEqual(["max-w-[150px]", "max-w-[150px]"]);
    expect(tiles[0].className).toMatch(/-rotate-2/);
    expect(tiles[1].className).toMatch(/(^|\s)rotate-2/);
    expect(tiles[1].className).toMatch(/-ml-3/);
    expect(within(tiles[0]).getByRole("button").getAttribute("aria-label")).toBe("Open your photo of the day");
    expect(within(tiles[1]).getByRole("button").getAttribute("aria-label")).toBe("Open Xanni’s photo of the day");
    expect(screen.queryByRole("button", { name: "Add your photo of the day" })).toBeNull();
  });

  it("centres a single polaroid", () => {
    const { container } = renderStrip({}, [waitingEntry("cw1")]);
    const row = container.querySelector('[data-slot="journal-strip"]')!;
    expect(row.className).toMatch(/\bjustify-center\b/);
    expect(row.children).toHaveLength(1);
    expect(row.children[0].className).toMatch(/max-w-\[240px\]/);
  });

  it("opens my polaroid in the editor sheet and another's to view", async () => {
    renderStrip({
      mine: { id: "e1", body: "Mine", updatedAt: null, hiddenFromShares: true },
      minePhoto: photo("p1", "u1"),
      others: [other],
    });
    await userEvent.click(screen.getByRole("button", { name: "Open your photo of the day" }));
    expect(within(screen.getByRole("dialog")).getByTestId("journal-editor")).toBeInTheDocument();
    expect(editorProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ entryId: "e1", initialBody: "Mine", hiddenFromShares: true, photo: expect.objectContaining({ id: "p1" }) }),
    );
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    editorProps.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Open Xanni’s photo of the day" }));
    const view = screen.getByRole("dialog");
    expect(within(view).getByText("Lake day")).toBeInTheDocument();
    expect(within(view).queryByTestId("journal-editor")).toBeNull();
    expect(editorProps).not.toHaveBeenCalled();
  });

  it("shows my waiting entry with its chip", async () => {
    renderStrip({ others: [other] }, [waitingEntry("cw1")]);
    const mine = screen.getByRole("button", { name: "Open your photo of the day, Waiting for signal" });
    expect(within(mine.closest("[data-strip-tile]") as HTMLElement).getByText("Waiting for signal")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add your photo of the day" })).toBeNull();
    const tiles = [...document.querySelector('[data-slot="journal-strip"]')!.children];
    expect(tiles[0].contains(mine)).toBe(true);
    await userEvent.click(mine);
    expect(editorProps).toHaveBeenLastCalledWith(expect.objectContaining({ entryId: null, photo: null }));
  });

  it("says in its name when my entry couldn't send", () => {
    renderStrip({}, [{ ...waitingEntry("cw1", "failed"), error: "Too big" }]);
    expect(screen.getByRole("button", { name: "Open your photo of the day, Couldn't send" })).toBeInTheDocument();
  });

  it("keeps a sent entry until the server's entry carries its id, then prunes it", () => {
    renderStrip({}, [waitingEntry("cw1", "sent")]);
    expect(screen.getByRole("button", { name: "Open your photo of the day" })).toBeInTheDocument();
    expect(outbox.pruneSeen).not.toHaveBeenCalled();

    renderStrip(
      { mine: { id: "cw1", body: "", updatedAt: null, hiddenFromShares: false }, minePhoto: photo("p1", "u1") },
      [waitingEntry("cw1", "sent")],
    );
    expect(outbox.pruneSeen).toHaveBeenLastCalledWith(["cw1"]);
  });
});
