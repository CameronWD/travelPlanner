import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { viewVerdicts, type SnackView } from "@/lib/snacks";
import type { OutboxItem } from "@/lib/outbox/types";

const { loadTodaysJournalMock, loadSnacksMock } = vi.hoisted(() => ({
  loadTodaysJournalMock: vi.fn(),
  loadSnacksMock: vi.fn(),
}));
vi.mock("@/lib/journal-loader", () => ({ loadTodaysJournal: loadTodaysJournalMock }));
vi.mock("@/lib/snack-loader", () => ({ loadSnacks: loadSnacksMock }));
vi.mock("@/components/trip/journal-editor", () => ({ JournalEditor: () => <div data-testid="journal-editor" /> }));
vi.mock("@/server/actions/snacks", () => ({
  createSnack: vi.fn(),
  updateSnack: vi.fn(),
  deleteSnack: vi.fn(),
  saveVerdict: vi.fn(),
  deleteVerdict: vi.fn(),
}));
vi.mock("@/server/actions/attachments", () => ({ uploadAttachment: vi.fn(), deleteAttachment: vi.fn() }));
const { useWaitingMock } = vi.hoisted(() => ({ useWaitingMock: vi.fn() }));
vi.mock("@/components/trip/waiting/waiting-context", () => ({ useWaiting: useWaitingMock }));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import { OutboxContext, type Outbox } from "@/components/outbox/outbox-context";
import { TodaysJournalSnacks } from "./todays-journal-snacks";

const DATE = "2026-12-07";
const ME = { id: "u1", name: "Cam", image: null };

const snack = (id: string, name: string): SnackView => ({
  id, date: DATE, name, where: "", stop: null, stopOptions: [], photo: null, addedBy: ME,
  createdAt: "2026-12-07T10:00:00.000Z", ...viewVerdicts([], ME.id),
});

const waiting = (id: string, name: string): OutboxItem => ({
  kind: "snack", id, userId: "u1", tripId: "t1", createdAt: 1, status: "waiting", error: null, attempts: 0, nextAttemptAt: 0,
  snack: { date: DATE, name, where: "", stopId: null }, photo: null, verdict: null,
});

async function renderBlock(items: OutboxItem[] = [], waitingCount = 2) {
  const outbox: Outbox = { userId: "u1", items, enqueue: vi.fn(), update: vi.fn(), discard: vi.fn(), retry: vi.fn(), sendNow: vi.fn(), pruneSeen: vi.fn() };
  const tree = await TodaysJournalSnacks({ tripId: "t1", slug: "vienna", userId: "u1", date: DATE, stopOptions: [], waiting: waitingCount });
  return render(<OutboxContext.Provider value={outbox}>{tree}</OutboxContext.Provider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  useWaitingMock.mockReturnValue({ snacks: 0, journalDays: 0 });
  loadTodaysJournalMock.mockResolvedValue({ mine: null, minePhoto: null, others: [] });
  loadSnacksMock.mockResolvedValue([]);
});

describe("TodaysJournalSnacks", () => {
  it("lists today's Snacks under the Journal with the Add a snack pill", async () => {
    loadSnacksMock.mockResolvedValue([snack("a", "Bretzel"), snack("b", "Strudel")]);
    const { container } = await renderBlock();

    expect(loadTodaysJournalMock).toHaveBeenCalledWith("t1", DATE, "u1");
    expect(loadSnacksMock).toHaveBeenCalledWith("t1", "u1", { dates: [DATE] });

    const block = within(container.querySelector('[data-testid="todays-journal-snacks"]') as HTMLElement);
    const journal = block.getByRole("button", { name: "Add your photo of the day" });
    const snacks = block.getByRole("region", { name: "Snacks" });
    const pill = block.getByRole("button", { name: "Add a snack" });
    expect(within(snacks).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Bretzel", "Strudel"]);
    expect(journal.compareDocumentPosition(snacks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(snacks.compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.getByRole("link", { name: "2 waiting on you" }).getAttribute("href")).toContain("/snacks");
  });

  it("lists waiting Snacks first", async () => {
    loadSnacksMock.mockResolvedValue([snack("a", "Bretzel")]);
    await renderBlock([waiting("cw1", "Glühwein")]);
    const snacks = screen.getByRole("region", { name: "Snacks" });
    expect(within(snacks).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Glühwein", "Bretzel"]);
  });

  it("keeps the Add a snack pill on a day with no Snacks", async () => {
    await renderBlock([], 0);
    expect(screen.queryByRole("region", { name: "Snacks" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add a snack" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /waiting on you/ })).toBeNull();
  });

  it("offers the Journal days to catch up on the journal card", async () => {
    useWaitingMock.mockReturnValue({ snacks: 0, journalDays: 2 });
    await renderBlock();
    expect(screen.getByRole("link", { name: "2 days to catch up" }).getAttribute("href")).toContain("/journal");
  });
});
