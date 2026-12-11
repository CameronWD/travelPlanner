import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));

// journal/page.tsx is an async server component with DB calls.
// We test the reading-width wrapper via an exported constant, plus (ARCH-DAT-6
// fix round 1, Finding 2) the multi-entry-per-date read path — a regression
// test pinning that every Traveller's entry for a date renders, not just one.

const {
  requireTripAccessMock,
  journalEntryFindManyMock,
  loadJournalWindowMock,
} = vi.hoisted(() => ({
  requireTripAccessMock: vi.fn(),
  journalEntryFindManyMock: vi.fn(),
  loadJournalWindowMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    journalEntry: { findMany: journalEntryFindManyMock },
  },
}));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: vi.fn(async () => ({ name: "Christmas in Europe", members: [] })) }));
vi.mock("@/components/trip/trip-header-trailing", () => ({ TripHeaderTrailing: () => <div data-testid="trip-header-trailing" /> }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: requireTripAccessMock }));
vi.mock("@/lib/journal-window-loader", () => ({ journalWindowFromShell: loadJournalWindowMock }));
vi.mock("@/lib/dates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dates")>();
  return { ...actual, formatLongDate: (d: string) => d, formatDayLabel: (d: string) => d };
});
vi.mock("@/lib/relative-time", () => ({ relativeTime: () => "just now" }));
// The editor is a heavy "use client" component with its own server-action
// imports — mocked here so this suite stays a page-level test, not a
// re-test of JournalEditor's own behaviour (covered by journal-editor.test.tsx).
// Renders its own `photo` (if any) as a real <img>, alt-texted by filename,
// so fix round 1's "viewer's photo renders exactly once" regression test
// can find it exactly the way the real PhotoSlot would.
vi.mock("@/components/trip/journal-editor", () => ({
  JournalEditor: ({ initialBody, photo, tilt, entryId, date }: { initialBody: string; photo: { filename: string } | null; tilt?: string; entryId: string | null; date: string }) => (
    <div data-testid="journal-editor" data-tilt={tilt} data-entry={entryId ?? ""} data-date={date}>
      {initialBody}
      {/* eslint-disable-next-line @next/next/no-img-element -- test double for the editor's own <img> */}
      {photo ? <img alt={photo.filename} src="" /> : null}
    </div>
  ),
}));
vi.mock("@/components/ui/empty-state", () => ({
  EmptyState: ({ title, description }: { title: string; description: string }) => (
    <div data-testid="empty-state">
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  ),
}));

const { JOURNAL_READING_WIDTH_CLASS } = await import("./page");
const JournalPage = (await import("./page")).default;

describe("Journal reading-width cap", () => {
  it("entries column carries max-w-3xl below md and sits its two day columns side by side from md", () => {
    expect(JOURNAL_READING_WIDTH_CLASS).toContain("max-w-3xl");
    expect(JOURNAL_READING_WIDTH_CLASS).toContain("md:max-w-none");
    expect(JOURNAL_READING_WIDTH_CLASS).toContain("md:flex-row");
    expect(JOURNAL_READING_WIDTH_CLASS).not.toContain("md:columns-2");
  });
});

const photoOf = (id: string, uploadedById: string, filename = `${id}.jpg`) => ({
  id,
  filename,
  mime: "image/jpeg",
  size: 1,
  url: `/api/attachments/${id}`,
  uploadedById,
  createdAt: new Date("2026-01-05T09:00:00Z"),
});

describe("Journal page — final review #1 / #10", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({ user: { id: "me" }, membership: {} });
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
  });

  it("counts an entry with no caption", async () => {
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-them",
        date: "2026-01-05",
        body: "",
        hiddenFromShares: false,
        updatedAt: new Date("2026-01-05T21:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("t1", "them"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByText("1 entry")).toBeInTheDocument();
    expect(screen.getByAltText("t1.jpg")).toBeInTheDocument();
  });
});

describe("Journal page — every Traveller's entry per date (ARCH-DAT-6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({ user: { id: "me" }, membership: {} });
  });

  it("renders both Travellers' entries for a shared date — the caller's own editable, the other read-only and attributed", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-me",
        date: "2026-01-05",
        body: "My account of the day",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-entry-me", "me"),
      },
      {
        id: "entry-them",
        date: "2026-01-05",
        body: "Their account of the day",
        updatedAt: new Date("2026-01-05T21:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("p-entry-them", "them"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    // Both bodies present — a Map<date, entry> keyed by date (the pre-fix
    // shape) would silently drop one of these in favour of the other.
    expect(screen.getByText("My account of the day")).toBeInTheDocument();
    expect(screen.getByText("Their account of the day")).toBeInTheDocument();

    // The caller's own entry renders through the editable JournalEditor;
    // the other Traveller's stays read-only, attributed.
    expect(screen.getByTestId("journal-editor").textContent).toBe("My account of the day");
    expect(screen.getByText(/Alex/)).toBeInTheDocument();

    // "2 entries" — the entry count reflects both, not a collapsed one.
    expect(screen.getByText("2 entries")).toBeInTheDocument();
  });

  it("gives the two slots of a day opposite tilts", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: "2026-01-05", endDate: "2030-01-01", today: "2026-01-05" });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-them",
        date: "2026-01-05",
        body: "Their note",
        updatedAt: new Date("2026-01-05T21:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("p-them", "them", "theirs.jpg"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByTestId("journal-editor")).toHaveAttribute("data-tilt", "right");
    const frame = screen.getByAltText("theirs.jpg").closest('[data-slot="journal-polaroid"]') as HTMLElement;
    expect(frame.style.transform).toBe("rotate(-1.5deg)");
  });

  it("keeps entries for different dates on their own date headings", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-06",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-day1",
        date: "2026-01-05",
        body: "Day one notes",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-entry-day1", "me"),
      },
      {
        id: "entry-day2",
        date: "2026-01-06",
        body: "Day two notes",
        updatedAt: new Date("2026-01-06T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-entry-day2", "me"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByText("Day one notes")).toBeInTheDocument();
    expect(screen.getByText("Day two notes")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /2026-01-0[56]/ })).toHaveLength(2);
  });

  it("orders days newest-arrived-first", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-06",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-day1",
        date: "2026-01-05",
        body: "Day one notes",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("p-entry-day1", "them"),
      },
      {
        id: "entry-day2",
        date: "2026-01-06",
        body: "Day two notes",
        updatedAt: new Date("2026-01-06T20:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("p-entry-day2", "them"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["2026-01-06", "2026-01-05"]);
  });

  // Fix round 1, Finding 1: spec §K — a day shows every Traveller's entry
  // side by side. The viewer's own photo must render exactly once (through
  // their own editable card), and a co-Traveller's photo must sit inside
  // *their* card, not the viewer's.
  it("renders the viewer's photo exactly once, and a co-Traveller's photo inside their own card", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-them",
        date: "2026-01-05",
        body: "Their account of the day",
        updatedAt: new Date("2026-01-05T21:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("photo-them", "them", "theirs.jpg"),
      },
      {
        id: "entry-me",
        date: "2026-01-05",
        body: "",
        updatedAt: new Date("2026-01-05T22:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("photo-me", "me", "mine.jpg"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getAllByAltText("mine.jpg")).toHaveLength(1);
    expect(screen.getAllByAltText("theirs.jpg")).toHaveLength(1);

    // The viewer's photo sits inside their own editable card...
    const editor = screen.getByTestId("journal-editor");
    expect(within(editor).getByAltText("mine.jpg")).toBeInTheDocument();
    // ...never inside the editor (the old shared strip is gone).
    expect(within(editor).queryByAltText("theirs.jpg")).toBeNull();
  });

  it("gives a co-Traveller's entry with no caption their own attributed card", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-them",
        date: "2026-01-05",
        body: "",
        updatedAt: new Date("2026-01-05T21:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("photo-them", "them", "theirs.jpg"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByAltText("theirs.jpg")).toBeInTheDocument();
    expect(screen.getByText(/Alex/)).toBeInTheDocument();
  });
});

describe("Journal page — lets you write any arrived day (spec K ruling)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({ user: { id: "me" }, membership: {} });
    journalEntryFindManyMock.mockResolvedValue([]);
  });

  it("shows the viewer's own editable card for every arrived day, even ones with no entries yet", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-01",
      endDate: "2030-01-01",
      today: "2026-01-03",
    });

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    // Every one of the three arrived days (Jan 1, 2, 3) gets a heading and
    // a blank editable card — nobody has written anything yet.
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["2026-01-03", "2026-01-02", "2026-01-01"]);
    expect(screen.getAllByTestId("journal-editor")).toHaveLength(3);
    for (const editor of screen.getAllByTestId("journal-editor")) {
      expect(editor.textContent).toBe("");
    }
  });

  it("hands each of my editors that day's server entry, so my Outbox entry merges in", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: "2026-01-04", endDate: "2030-01-01", today: "2026-01-05" });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-me",
        date: "2026-01-05",
        body: "Mine",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-entry-me", "me"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    const editors = screen.getAllByTestId("journal-editor");
    expect(editors.map((e) => [e.dataset.date, e.dataset.entry])).toEqual([
      ["2026-01-05", "entry-me"],
      ["2026-01-04", ""],
    ]);
  });

  it("does not add an editable card for a date outside the writable window even if it carries legacy data", async () => {
    // Window covers only 2026-01-05; a legacy entry sits on 2026-01-01
    // (before the window's start — e.g. pre-dates window enforcement).
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "legacy-entry",
        date: "2026-01-01",
        body: "Legacy note",
        updatedAt: new Date("2026-01-01T20:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("p-legacy-entry", "them"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    // Both dates appear (the legacy one for reading, today's for writing),
    // but only the writable one gets an editor.
    expect(screen.getByRole("heading", { level: 3, name: "2026-01-05" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "2026-01-01" })).toBeInTheDocument();
    expect(screen.getAllByTestId("journal-editor")).toHaveLength(1);
    expect(screen.getByText("Legacy note")).toBeInTheDocument();
  });
});

describe("Journal page — before day 1 (spec K)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({ user: { id: "me" }, membership: {} });
    journalEntryFindManyMock.mockResolvedValue([]);
  });

  it("shows 'Opens on day 1' before the Trip's first day has arrived", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-06-01",
      endDate: "2026-06-10",
      today: "2026-05-20",
    });

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Opens on day 1: 2026-06-01" }),
    ).toBeInTheDocument();
  });

  it("shows the viewer's own editable card, not the day-1 gate or the generic empty state, once the Trip has started with nothing written yet", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-06-01",
      endDate: "2026-06-10",
      today: "2026-06-01",
    });

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.queryByText(/Opens on day 1/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "No journal entries yet" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "2026-06-01" })).toBeInTheDocument();
    expect(screen.getByTestId("journal-editor").textContent).toBe("");
  });

  it("shows the generic empty state (not the day-1 gate) for a date-less Trip", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: null, endDate: null, today: "2026-06-01" });

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.queryByText(/Opens on day 1/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No journal entries yet" })).toBeInTheDocument();
  });
});

describe("Journal page header (Task 6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({ user: { id: "me" }, membership: {} });
  });

  it("renders the h1 Journal with the entry count meta on the populated page", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-1",
        date: "2026-01-05",
        body: "Day one notes",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-entry-1", "me"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByRole("heading", { level: 1, name: "Journal" })).toBeInTheDocument();
    expect(screen.getByText("1 entry")).toBeInTheDocument();
  });

  it("still renders the h1 Journal on the 'opens on day 1' empty state", async () => {
    journalEntryFindManyMock.mockResolvedValue([]);
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-06-01",
      endDate: "2026-06-10",
      today: "2026-05-20",
    });

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByRole("heading", { level: 1, name: "Journal" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Opens on day 1: 2026-06-01" }),
    ).toBeInTheDocument();
  });

  it("still renders the h1 Journal on the generic 'no entries' empty state", async () => {
    journalEntryFindManyMock.mockResolvedValue([]);
    loadJournalWindowMock.mockReturnValue({ startDate: null, endDate: null, today: "2026-06-01" });

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByRole("heading", { level: 1, name: "Journal" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No journal entries yet" })).toBeInTheDocument();
  });
});

describe("Journal page — Playground kit shape (Task 13)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({ user: { id: "me" }, membership: {} });
  });

  it("renders each date as a kit Card whose title is a heading linking to the day", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-1",
        date: "2026-01-05",
        body: "Day one notes",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-entry-1", "me"),
      },
    ]);

    const { container } = render(
      await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }),
    );

    const heading = screen.getByRole("heading", { level: 3, name: "2026-01-05" });
    expect(heading.querySelector("a")?.getAttribute("href")).toBe("/trips/trip-1/day/2026-01-05");
    const card = heading.closest("[data-slot='journal-day']");
    expect(card).toBeTruthy();
    expect(card?.className).toMatch(/border-2/);
    expect(card?.className).toMatch(/shadow-hard-\d/);
    // The entry inside the day card is not a second nested Card.
    expect(card?.querySelectorAll(".shadow-hard-2, .shadow-hard-3")).toHaveLength(0);
    expect(container.querySelector(".md\\:columns-2")).toBeNull();
    expect(container.querySelector(".break-inside-avoid")).toBeNull();
  });

  describe("two columns split on the server", () => {
    const entryFor = (date: string) => ({
      id: `entry-${date}`,
      date,
      body: `Note ${date}`,
      updatedAt: new Date(`${date}T20:00:00Z`),
      authorId: "them",
      author: { id: "them", name: "Alex", image: null },
      photo: photoOf(`p-${date}`, "them"),
    });
    const dayHeadings = (column: Element) =>
      Array.from(column.querySelectorAll("[data-slot='journal-day'] h3")).map((h) => h.textContent);

    it("puts the newest ceil(n/2) days in the left column and the rest in the right, in order", async () => {
      loadJournalWindowMock.mockReturnValue({ startDate: "2026-01-01", endDate: "2030-01-01", today: "2026-01-05" });
      journalEntryFindManyMock.mockResolvedValue(
        ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05"].map(entryFor),
      );

      const { container } = render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

      const columns = container.querySelectorAll("[data-slot='journal-column']");
      expect(columns).toHaveLength(2);
      expect(dayHeadings(columns[0])).toEqual(["2026-01-05", "2026-01-04", "2026-01-03"]);
      expect(dayHeadings(columns[1])).toEqual(["2026-01-02", "2026-01-01"]);
      for (const column of columns) {
        expect(column.classList.contains("md:flex-1")).toBe(true);
        expect(column.classList.contains("md:gap-gutter")).toBe(true);
        expect(column.classList.contains("min-w-0")).toBe(true);
      }
      expect(container.querySelectorAll("[data-slot='journal-day']")).toHaveLength(5);
    });

    it("leaves the right column empty for one day", async () => {
      loadJournalWindowMock.mockReturnValue({ startDate: "2026-01-05", endDate: "2030-01-01", today: "2026-01-05" });
      journalEntryFindManyMock.mockResolvedValue([entryFor("2026-01-05")]);

      const { container } = render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

      const columns = container.querySelectorAll("[data-slot='journal-column']");
      expect(dayHeadings(columns[0])).toEqual(["2026-01-05"]);
      expect(columns[1]?.children.length ?? 0).toBe(0);
    });
  });

  it("lets a day with one rendered entry span its card, and keeps two columns for two", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: "2026-01-05", endDate: "2030-01-01", today: "2026-01-06" });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-me",
        date: "2026-01-05",
        body: "Mine",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-me", "me"),
      },
      {
        id: "entry-them",
        date: "2026-01-05",
        body: "Theirs",
        updatedAt: new Date("2026-01-05T21:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("p-them", "them"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    const gridOf = (date: string) =>
      screen.getByRole("heading", { level: 3, name: date }).closest("[data-slot='journal-day']")?.querySelector(".grid") as HTMLElement;
    expect(gridOf("2026-01-06").classList.contains("sm:grid-cols-2")).toBe(false);
    expect(gridOf("2026-01-06").classList.contains("grid-cols-1")).toBe(true);
    expect(gridOf("2026-01-05").classList.contains("sm:grid-cols-2")).toBe(true);
  });

  it("gives every photo alt text and counts entries in the kit summary line", async () => {
    loadJournalWindowMock.mockReturnValue({
      startDate: "2026-01-05",
      endDate: "2030-01-01",
      today: "2026-01-05",
    });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-them",
        date: "2026-01-05",
        body: "",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "them",
        author: { id: "them", name: "Alex", image: null },
        photo: photoOf("p1", "them", "igloo.jpg"),
      },
      {
        id: "entry-third",
        date: "2026-01-05",
        body: "",
        updatedAt: new Date("2026-01-05T20:05:00Z"),
        authorId: "third",
        author: { id: "third", name: "Sam", image: null },
        photo: photoOf("p2", "third", "aurora.jpg"),
      },
    ]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByAltText("igloo.jpg")).toBeInTheDocument();
    expect(screen.getByAltText("aurora.jpg")).toBeInTheDocument();
    expect(screen.getByText("2 entries")).toBeInTheDocument();
  });

  it("renders the kit EmptyState when there are no entries (date-less Trip)", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: null, endDate: null, today: "2026-01-05" });
    journalEntryFindManyMock.mockResolvedValue([]);

    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No journal entries yet" })).toBeInTheDocument();
  });
});

describe("Journal page: a date heading (perf batch 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({ user: { id: "me" }, membership: {} });
  });

  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: "2026-01-05", endDate: "2030-01-01", today: "2026-01-05" });
    journalEntryFindManyMock.mockResolvedValue([
      {
        id: "entry-1",
        date: "2026-01-05",
        body: "Day one notes",
        updatedAt: new Date("2026-01-05T20:00:00Z"),
        authorId: "me",
        author: { id: "me", name: "Cam", image: null },
        photo: photoOf("p-entry-1", "me"),
      },
    ]);
    render(await JournalPage({ params: Promise.resolve({ tripId: "trip-1" }) }));
    const link = within(screen.getByRole("heading", { level: 3, name: "2026-01-05" })).getByRole("link");
    expect(link).toHaveAttribute("data-prefetch", "false");
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith("/trips/trip-1/day/2026-01-05");
  });
});
