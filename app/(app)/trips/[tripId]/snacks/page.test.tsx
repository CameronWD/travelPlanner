import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { viewVerdicts, type SnackStopRef, type SnackView } from "@/lib/snacks";

const { requireTripAccessMock, loadJournalWindowMock, loadSnacksMock, readSnackStopContextMock, sheetProps } = vi.hoisted(() => ({
  requireTripAccessMock: vi.fn(),
  loadJournalWindowMock: vi.fn(),
  loadSnacksMock: vi.fn(),
  readSnackStopContextMock: vi.fn(),
  sheetProps: [] as { stopOptionsByDate: Record<string, SnackStopRef[]>; dates: readonly string[] }[],
}));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: requireTripAccessMock }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: vi.fn(async () => ({ name: "Christmas in Europe", members: [] })) }));
vi.mock("@/components/trip/trip-header-trailing", () => ({ TripHeaderTrailing: () => <div data-testid="trip-header-trailing" /> }));
vi.mock("@/lib/journal-window-loader", () => ({ journalWindowFromShell: loadJournalWindowMock }));
vi.mock("@/lib/snack-loader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/snack-loader")>();
  return { ...actual, loadSnacks: loadSnacksMock, readSnackStopContext: readSnackStopContextMock };
});
const outboxStub = { userId: "u1", items: [], enqueue: vi.fn(), update: vi.fn(), discard: vi.fn(), retry: vi.fn(), sendNow: vi.fn(), pruneSeen: vi.fn() };
vi.mock("@/components/outbox/outbox-context", () => ({ useOutbox: () => outboxStub }));
vi.mock("@/components/snacks/snack-card", () => ({
  SnackCard: ({ snack }: { snack: SnackView }) => <article data-testid="snack">{snack.name}</article>,
}));
vi.mock("@/components/snacks/snack-form-sheet", () => ({
  SnackFormSheet: (props: { stopOptionsByDate: Record<string, SnackStopRef[]>; dates: readonly string[] }) => {
    sheetProps.push(props);
    return null;
  },
}));
vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const SnacksPage = (await import("./page")).default;

const ME = { id: "me", name: "Cam", image: null };
const XANNI = { id: "x", name: "Xanni", image: null };

function qualifying(id: string, mine: number, theirs: number): SnackView {
  return {
    id,
    date: "2026-12-05",
    name: `Snack ${id}`,
    where: "",
    stop: null,
    stopOptions: [],
    photo: null,
    addedBy: ME,
    createdAt: `2026-12-05T1${id}:00:00.000Z`,
    ...viewVerdicts(
      [
        { author: ME, score: mine, comment: "" },
        { author: XANNI, score: theirs, comment: "" },
      ],
      ME.id,
    ),
  };
}

async function renderPage() {
  render(await SnacksPage({ params: Promise.resolve({ tripId: "t1" }) }));
}

const STOPS = [
  { id: "berlin", name: "Berlin", arriveDate: "2026-12-01", departDate: "2026-12-04", sortOrder: 0 },
  { id: "prague", name: "Prague", arriveDate: "2026-12-04", departDate: "2026-12-08", sortOrder: 1 },
];

describe("Snacks page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sheetProps.length = 0;
    requireTripAccessMock.mockResolvedValue({ user: { id: ME.id }, membership: {} });
    loadJournalWindowMock.mockReturnValue({ startDate: "2026-12-03", endDate: "2026-12-20", today: "2026-12-05" });
    readSnackStopContextMock.mockResolvedValue({ stops: STOPS, hiddenStopIds: [] });
    loadSnacksMock.mockResolvedValue([]);
  });

  it("shows no highlights until three Snacks qualify", async () => {
    loadSnacksMock.mockResolvedValue([qualifying("1", 8, 9), qualifying("2", 3, 4)]);
    await renderPage();
    expect(screen.queryByText("Best so far")).not.toBeInTheDocument();

    loadSnacksMock.mockResolvedValue([qualifying("1", 8, 9), qualifying("2", 3, 4), qualifying("3", 2, 9)]);
    await renderPage();
    expect(screen.getByText("Best so far")).toBeInTheDocument();
  });

  it("offers no add button before the Trip's first day", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: "2026-12-10", endDate: "2026-12-20", today: "2026-12-05" });
    await renderPage();
    expect(screen.queryByRole("button", { name: "Add a snack" })).not.toBeInTheDocument();
    expect(screen.getByText("Snacks open on the first day of the trip.")).toBeInTheDocument();
  });

  it("reads the Snacks and their Stop options through the viewer's Surprise visibility", async () => {
    await renderPage();
    const context = await readSnackStopContextMock.mock.results[0].value;
    expect(readSnackStopContextMock).toHaveBeenCalledWith("t1", ME.id);
    expect(loadSnacksMock).toHaveBeenCalledWith("t1", ME.id, { stopContext: context });
    expect(sheetProps[0].dates).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(sheetProps[0].stopOptionsByDate["2026-12-04"]).toEqual([
      { id: "berlin", name: "Berlin", isDefault: false },
      { id: "prague", name: "Prague", isDefault: true },
    ]);

    sheetProps.length = 0;
    readSnackStopContextMock.mockResolvedValue({ stops: STOPS, hiddenStopIds: ["prague"] });
    await renderPage();
    expect(sheetProps[0].stopOptionsByDate["2026-12-04"]).toEqual([]);
    expect(JSON.stringify(sheetProps)).not.toContain("Prague");
  });

  it("adds to the Trip's last day once the Trip has ended", async () => {
    loadJournalWindowMock.mockReturnValue({ startDate: "2026-12-01", endDate: "2026-12-03", today: "2026-12-05" });
    await renderPage();
    expect(screen.getAllByRole("button", { name: "Add a snack" }).length).toBeGreaterThan(0);
    expect(sheetProps[0]).toMatchObject({ date: "2026-12-03" });
  });
});
