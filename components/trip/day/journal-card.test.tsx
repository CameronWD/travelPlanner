import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type * as React from "react";
import { JournalCard } from "@/components/trip/day/journal-card";
import { OutboxProvider } from "@/components/outbox/outbox-provider";
import { createMemoryOutboxStore, type OutboxStore } from "@/lib/outbox/store";
import type { OutboxItem, SendResult } from "@/lib/outbox/types";
import type { DayViewData } from "@/lib/day-view-loader";

const editor = vi.hoisted(() => ({ real: false }));
vi.mock("@/components/trip/journal-editor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/trip/journal-editor")>();
  return {
    JournalEditor: (props: React.ComponentProps<typeof actual.JournalEditor>) =>
      editor.real ? (
        <actual.JournalEditor {...props} />
      ) : (
        <div data-testid="editor" data-cap={props.cap} data-tilt={props.tilt}>
          {props.date}
          {props.photo ? null : <label>Add your photo of the day</label>}
        </div>
      ),
  };
});
vi.mock("@/server/actions/journal", () => ({
  saveJournalEntry: vi.fn(),
  deleteJournalEntry: vi.fn(),
  setJournalShareHidden: vi.fn(),
}));
const send = vi.fn<(item: OutboxItem) => Promise<SendResult>>();
vi.mock("@/components/outbox/send", () => ({ sendOutboxItem: (item: OutboxItem) => send(item) }));

const ALEX = { id: "u2", name: "Alex", image: null };
const ALEX_PHOTO = { id: "p2", filename: "snow.jpg", mime: "image/jpeg", size: 1, url: "/snow.jpg", uploadedById: "u2", createdAt: new Date() };

describe("JournalCard", () => {
  it("future date: 'Opens on the day' and the honest copy, no editor", () => {
    render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: false, mine: null, others: [] }} />);
    expect(screen.getByRole("heading", { name: "Journal" })).toBeInTheDocument();
    expect(screen.getByText("Opens on the day")).toBeInTheDocument();
    expect(screen.getByText("Come back on Sat 12 Dec to add your photo of the day.")).toBeInTheDocument();
    expect(screen.queryByTestId("editor")).toBeNull();
  });
  it("future date: no entries container, so no blank gap under the copy", () => {
    render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: false, mine: null, others: [] }} />);
    const card = screen.getByRole("heading", { name: "Journal" }).closest("section")!;
    expect(card.querySelector("[data-journal-entry]")).toBeNull();
    expect(card.children).toHaveLength(2);
  });
  it("sizes like the Day plan card beside it", () => {
    render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: false, mine: null, others: [] }} />);
    const card = screen.getByRole("heading", { name: "Journal" }).closest("section")!;
    expect(card.className).toContain("p-4");
    expect(card.className).toContain("md:px-6");
  });
  it("on the day: the editor, and co-travellers' entries after it", () => {
    render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: true, mine: { entryId: null, authorId: "u1", body: "", updatedAt: null, photo: null, hiddenFromShares: false }, others: [{ authorId: "u2", body: "Snow!", updatedAt: new Date(), author: ALEX, photos: [ALEX_PHOTO] }] }} />);
    expect(screen.getByTestId("editor")).toHaveTextContent("2026-12-12");
    expect(screen.getByText("Snow!")).toBeInTheDocument();
    expect(screen.queryByText("Opens on the day")).toBeNull();
    expect(screen.getByTestId("editor").compareDocumentPosition(screen.getByText("Snow!")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("on the day with nothing written by anyone: the editor straight away, offering only 'Add your photo of the day'", () => {
    render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: true, mine: { entryId: null, authorId: "u1", body: "", updatedAt: null, photo: null, hiddenFromShares: false }, others: [] }} />);
    expect(screen.getByTestId("editor")).toHaveTextContent("2026-12-12");
    expect(screen.getAllByText(/add your photo/i)).toHaveLength(1);
    expect(screen.getByText("Add your photo of the day")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("the viewer's own entry (its photo) means the card is not empty: the editor shows directly", () => {
    const photo = { id: "p1", filename: "a.jpg", mime: "image/jpeg", size: 1, url: "/a.jpg", uploadedById: "u1", createdAt: new Date() };
    render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: true, mine: { entryId: null, authorId: "u1", body: "", updatedAt: new Date(), photo, hiddenFromShares: false }, others: [] }} />);
    expect(screen.getByTestId("editor")).toBeInTheDocument();
  });
  it("a co-Traveller's entry means the card is not empty: the editor shows directly", () => {
    render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: true, mine: { entryId: null, authorId: "u1", body: "", updatedAt: null, photo: null, hiddenFromShares: false }, others: [{ authorId: "u2", body: "Snow!", updatedAt: new Date(), author: ALEX, photos: [ALEX_PHOTO] }] }} />);
    expect(screen.getByTestId("editor")).toBeInTheDocument();
  });

  describe("one column per Traveller from lg", () => {
    const mine = { entryId: null, authorId: "u1", body: "", updatedAt: null, photo: null, hiddenFromShares: false };
    const other = (id: string, name: string, body: string) => ({ authorId: id, body, updatedAt: new Date(), author: { id, name, image: null }, photos: [{ ...ALEX_PHOTO, id: `p-${id}`, filename: `${id}.jpg` }] });
    const renderOn = (others: ReturnType<typeof other>[]) =>
      render(<JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: true, mine, others }} />);

    it("the entries sit in a row that wraps from lg", () => {
      renderOn([other("u2", "Alex", "Snow!")]);
      const row = screen.getByTestId("editor").closest("[data-journal-entry]")!.parentElement!;
      expect(row.className).toContain("flex-col");
      expect(row.className).toContain("lg:flex-row");
      expect(row.className).toContain("lg:flex-wrap");
      expect(row.contains(screen.getByAltText("u2.jpg"))).toBe(true);
    });
    it("the editor comes first, then the other Travellers", () => {
      renderOn([other("u2", "Alex", "Snow!"), other("u3", "Bea", "Ice!")]);
      const row = screen.getByTestId("editor").closest("[data-journal-entry]")!.parentElement!;
      expect(row.firstElementChild).toContainElement(screen.getByTestId("editor"));
      expect(screen.getByText("Snow!").compareDocumentPosition(screen.getByText("Ice!")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    it("every entry keeps a 360px floor and can shrink", () => {
      renderOn([other("u2", "Alex", "Snow!"), other("u3", "Bea", "Ice!"), other("u4", "Cy", "Wind!")]);
      const entries = screen.getByTestId("editor").closest("[data-journal-entry]")!.parentElement!.children;
      expect(entries).toHaveLength(4);
      for (const e of Array.from(entries)) {
        expect(e.className).toContain("min-w-0");
        expect(e.className).toContain("lg:min-w-[360px]");
        expect(e.className).toContain("lg:flex-1");
      }
    });
    it("photos are capped at 300px with a note and 360px without", () => {
      renderOn([other("u2", "Alex", "Snow!"), other("u3", "Bea", "")]);
      expect(screen.getByAltText("u2.jpg")).toHaveStyle({ maxHeight: "300px" });
      expect(screen.getByAltText("u3.jpg")).toHaveStyle({ maxHeight: "360px" });
      expect(screen.getByTestId("editor")).toHaveAttribute("data-cap", "300");
    });
    it("stacks two Travellers' entries, centred, with alternating tilt", () => {
      renderOn([other("u2", "Alex", ""), other("u3", "Bea", "")]);
      const frame = (id: string) => screen.getByAltText(`${id}.jpg`).closest<HTMLElement>('[data-slot="journal-polaroid"]')!;
      const row = frame("u2").closest("[data-journal-entry]")!.parentElement!;
      expect(row.className).toContain("flex-col");
      for (const id of ["u2", "u3"]) {
        const row = frame(id).parentElement!.parentElement!;
        expect(row.className).toContain("justify-center");
        expect(row.className).toContain("items-center");
      }
      expect(frame("u2").style.transform).toBe("rotate(-1.5deg)");
      expect(frame("u3").style.transform).toBe("rotate(1.5deg)");
    });
    it("tilt alternates by position", () => {
      renderOn([other("u2", "Alex", "Snow!"), other("u3", "Bea", "Ice!")]);
      const rot = (id: string) => screen.getByAltText(`${id}.jpg`).closest<HTMLElement>('[data-slot="journal-polaroid"]')!.style.transform;
      expect(screen.getByTestId("editor")).toHaveAttribute("data-tilt", "right");
      expect(rot("u2")).not.toBe(rot("u3"));
      expect(rot("u2")).toMatch(/^rotate\(-/);
    });
  });

  describe("my Outbox entry", () => {
    const ENTRY_ID = "centry0000000000000000001";
    const SERVER_PHOTO = { id: "p1", filename: "mine.jpg", mime: "image/jpeg", size: 1, url: "/mine.jpg", uploadedById: "u1", createdAt: new Date() };
    let store: OutboxStore;

    const item = (status: OutboxItem["status"]): OutboxItem => ({
      kind: "journal",
      id: ENTRY_ID,
      userId: "u1",
      tripId: "t1",
      createdAt: 1,
      status,
      error: null,
      attempts: 0,
      nextAttemptAt: Date.now() + 60_000,
      date: "2026-12-12",
      caption: "Market at dusk",
      hiddenFromShares: false,
      photo: { id: "cphoto0000000000000000001", file: new Blob(["x"], { type: "image/jpeg" }), small: null, name: "a.jpg", type: "image/jpeg" },
    });

    const card = (mine: NonNullable<DayViewData["journal"]["mine"]>) => (
      <OutboxProvider userId="u1" tripId="t1" store={store}>
        <JournalCard tripId="t1" date="2026-12-12" dateLabel="Sat 12 Dec" journal={{ open: true, mine, others: [] }} />
      </OutboxProvider>
    );
    const noEntry = { entryId: null, authorId: "u1", body: "", updatedAt: null, photo: null, hiddenFromShares: false };
    const serverEntry = { entryId: ENTRY_ID, authorId: "u1", body: "Market at dusk", updatedAt: new Date(), photo: SERVER_PHOTO, hiddenFromShares: false };

    beforeEach(() => {
      editor.real = true;
      store = createMemoryOutboxStore();
      send.mockReset();
      send.mockRejectedValue(new TypeError("Failed to fetch"));
      URL.createObjectURL = vi.fn(() => "blob:waiting");
      URL.revokeObjectURL = vi.fn();
    });
    afterEach(() => {
      editor.real = false;
    });

    it("shows my waiting entry and hides it once the server has it", async () => {
      await store.put(item("waiting"));
      const { rerender } = render(card(noEntry));

      expect(await screen.findByText("Waiting for signal")).toBeInTheDocument();
      expect(screen.getByAltText("Your photo").getAttribute("src")).toBe("blob:waiting");
      expect(screen.getByText("Market at dusk")).toBeInTheDocument();
      expect(screen.queryByText("Add your photo of the day")).toBeNull();

      rerender(card(serverEntry));
      expect(screen.getByAltText("mine.jpg")).toBeInTheDocument();
      expect(screen.queryByAltText("Your photo")).toBeNull();
      expect(screen.queryByText("Waiting for signal")).toBeNull();
    });

    it("keeps a sent entry showing until the server lists it, then lets the phone's copy go", async () => {
      send.mockResolvedValue({ ok: true });
      await store.put({ ...item("waiting"), nextAttemptAt: 0 });
      const { rerender } = render(card(noEntry));

      await waitFor(async () => expect((await store.listFor("u1", "t1"))[0]).toMatchObject({ status: "sent" }));
      expect(await screen.findByAltText("Your photo")).toBeInTheDocument();
      expect(screen.queryByText("Add your photo of the day")).toBeNull();

      rerender(card(serverEntry));
      expect(screen.getByAltText("mine.jpg")).toBeInTheDocument();
      await waitFor(async () => expect(await store.listFor("u1", "t1")).toEqual([]));
    });
  });
});
