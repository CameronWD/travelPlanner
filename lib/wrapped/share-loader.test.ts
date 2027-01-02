import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  members: vi.fn(),
  stops: vi.fn(),
  transports: vi.fn(),
  entries: vi.fn(),
  snacks: vi.fn(),
  attachments: vi.fn(),
  items: vi.fn(),
  visibility: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    tripMember: { findMany: mocks.members },
    stop: { findMany: mocks.stops },
    transport: { findMany: mocks.transports },
    journalEntry: { findMany: mocks.entries },
    snack: { findMany: mocks.snacks },
    attachment: { findMany: mocks.attachments },
    item: { findMany: mocks.items },
  },
}));
vi.mock("@/lib/surprise-visibility", () => ({ loadSurpriseVisibility: mocks.visibility }));

const { loadShareWrappedInput } = await import("./share-loader");

const link = (overrides: Record<string, unknown> = {}, trip: Record<string, unknown> = {}) => ({
  token: "tok",
  includeTransport: true,
  includeDailyPlans: true,
  showTravellers: true,
  trip: {
    id: "t1",
    name: "Christmas markets",
    startDate: "2026-12-01" as string | null,
    endDate: "2026-12-25" as string | null,
    homeName: "Brisbane",
    homeLat: -27.47,
    homeLng: 153.02,
    ...trip,
  },
  ...overrides,
});

const user = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  image: null,
  displayName: null,
  photoKey: null,
  photoUpdatedAt: null,
  photoFocalX: null,
  photoFocalY: null,
  ...extra,
});
const cam = user("cam", "Cameron Williams", { displayName: "Cam W", email: "private@example.com" });
const xanni = user("xanni", "xanni Smith");

const stop = (id: string, arriveDate: string | null, departDate: string | null, sortOrder: number) => ({
  id,
  name: id,
  country: null,
  placeId: null,
  lat: 47 + sortOrder,
  lng: 13 + sortOrder,
  timezone: "Europe/Vienna",
  arriveDate,
  departDate,
  nights: null,
  sortOrder,
});
const salzburg = stop("salzburg", "2026-12-10", "2026-12-14", 0);
const vienna = stop("vienna", "2026-12-14", "2026-12-18", 1);

const entry = (date: string, photoId: string, extra: Record<string, unknown> = {}) => ({
  date,
  authorId: "cam",
  body: `caption ${photoId}`,
  createdAt: new Date(`${date}T10:00:00Z`),
  author: cam,
  photoId,
  photo: { createdAt: new Date(`${date}T10:00:00Z`) },
  hiddenFromShares: false,
  ...extra,
});

const verdict = (author: ReturnType<typeof user>, score: number | null = 8) => ({ score, comment: "c", author });
const snack = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  date: "2026-12-12",
  name: `Snack ${id}`,
  where: "",
  stopId: null,
  createdAt: new Date("2026-12-12T10:00:00Z"),
  verdicts: [verdict(cam), verdict(xanni, null)],
  ...overrides,
});

const item = (title: string, extra: Record<string, unknown> = {}) => ({
  date: "2026-12-12",
  title,
  startTime: "10:00",
  category: "ACTIVITY",
  skipped: false,
  hiddenFromShares: false,
  ...extra,
});

type Where = { hiddenFromShares?: boolean; skipped?: boolean; date?: { in?: string[] } };
const matching = <R extends { date: string; hiddenFromShares: boolean; skipped?: boolean }>(rows: R[], where: Where) =>
  rows.filter(
    (r) =>
      (where.hiddenFromShares === undefined || r.hiddenFromShares === where.hiddenFromShares) &&
      (where.skipped === undefined || r.skipped === where.skipped) &&
      (!where.date?.in || where.date.in.includes(r.date)),
  );

const journalRows = (...rows: ReturnType<typeof entry>[]) =>
  mocks.entries.mockImplementation(async ({ where }: { where: Where }) =>
    matching(rows, where).sort((a, b) => b.date.localeCompare(a.date)),
  );
const itemRows = (...rows: ReturnType<typeof item>[]) =>
  mocks.items.mockImplementation(async ({ where }: { where: Where }) =>
    matching(rows, where).map(({ date, title, startTime, category }) => ({ date, title, startTime, category })),
  );

describe("loadShareWrappedInput", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const m of [mocks.stops, mocks.transports, mocks.entries, mocks.snacks, mocks.attachments, mocks.items]) {
      m.mockReset().mockResolvedValue([]);
    }
    mocks.members.mockResolvedValue([
      { userId: "xanni", user: xanni },
      { userId: "cam", user: cam },
    ]);
    mocks.visibility.mockResolvedValue({ hiddenStopIds: [], where: { item: {} } });
  });

  it("gives null for a Trip with no startDate, reading nothing", async () => {
    await expect(loadShareWrappedInput(link({}, { startDate: null }))).resolves.toBeNull();
    expect(mocks.stops).not.toHaveBeenCalled();
    expect(mocks.entries).not.toHaveBeenCalled();
  });

  it("gives the Trip for a Share link, ending on its startDate when it has no endDate", async () => {
    const input = await loadShareWrappedInput(link({}, { endDate: null }));

    expect(input?.audience).toBe("share");
    expect(input?.trip).toEqual({ name: "Christmas markets", startDate: "2026-12-01", endDate: "2026-12-01", homeName: "Brisbane" });
    expect(mocks.visibility).toHaveBeenCalledWith("t1", null);
  });

  it("names people as the link's other pages do, in join order, whatever showTravellers says", async () => {
    mocks.snacks.mockResolvedValue([snack("both", { verdicts: [verdict(cam, 8), verdict(xanni, 7)] })]);

    const input = await loadShareWrappedInput(link({ showTravellers: false }));

    expect(mocks.members).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "t1" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    );
    expect(input?.people).toEqual([
      { id: "xanni", name: "xanni", initial: "X" },
      { id: "cam", name: "Cam", initial: "C" },
    ]);
  });

  it("never falls back to an email for a name", async () => {
    const unnamed = user("n", "", { email: "private@example.com" });
    mocks.members.mockResolvedValue([{ userId: "n", user: unnamed }]);
    mocks.snacks.mockResolvedValue([snack("theirs", { verdicts: [verdict(unnamed)] })]);

    const input = await loadShareWrappedInput(link());

    expect(input?.people).toEqual([{ id: "n", name: "Traveller", initial: "T" }]);
  });

  it("does not name a person whose only entry is kept off Share links, or dated outside the Trip", async () => {
    journalRows(
      entry("2026-12-12", "p1"),
      entry("2026-12-13", "secret", { authorId: "xanni", author: xanni, hiddenFromShares: true }),
      entry("2027-01-01", "stranded", { authorId: "xanni", author: xanni }),
    );

    const input = await loadShareWrappedInput(link());

    expect(input?.people.map((p) => p.id)).toEqual(["cam"]);
    expect(JSON.stringify(input)).not.toContain("xanni");
  });

  it("does not name a person whose only scored Verdict is on a Snack the link does not show", async () => {
    journalRows(entry("2026-12-12", "p1"));
    mocks.snacks.mockResolvedValue([snack("theirs", { verdicts: [verdict(xanni, 3)] })]);

    const input = await loadShareWrappedInput(link());

    expect(input?.people.map((p) => p.id)).toEqual(["cam"]);
    expect(input?.snacks).toEqual([]);
  });

  it("names a person by a scored Verdict on a Snack the link shows, not by a Skipped one", async () => {
    mocks.snacks.mockResolvedValue([snack("both")]);

    const input = await loadShareWrappedInput(link());

    expect(input?.people.map((p) => p.id)).toEqual(["cam"]);
  });

  it("leaves out a member with nothing recorded", async () => {
    journalRows(entry("2026-12-12", "p1"));

    const input = await loadShareWrappedInput(link());

    expect(input?.people.map((p) => p.id)).toEqual(["cam"]);
  });

  it("gives dated Stops without a hidden Surprise Stop, nor its Changeover-day Snack", async () => {
    mocks.visibility.mockResolvedValue({ hiddenStopIds: ["vienna"], where: { item: {} } });
    mocks.stops.mockResolvedValue([salzburg, vienna, stop("rough", null, null, 2)]);
    mocks.snacks.mockResolvedValue([
      snack("inside", { date: "2026-12-16" }),
      snack("changeover", { date: "2026-12-14" }),
      snack("chosen", { date: "2026-12-14", stopId: "salzburg" }),
    ]);

    const input = await loadShareWrappedInput(link());

    expect(input?.stops).toEqual([
      { id: "salzburg", name: "salzburg", arriveDate: "2026-12-10", departDate: "2026-12-14", tone: "sky" },
    ]);
    expect(input?.snacks.map((s) => [s.id, s.stopId])).toEqual([["chosen", "salzburg"]]);
  });

  it("leaves out an entry kept off Share links, and gives the rest in date order with link-scoped URLs", async () => {
    journalRows(
      entry("2026-12-13", "p3"),
      entry("2026-12-12", "p1"),
      entry("2026-12-12", "secret", { hiddenFromShares: true }),
      entry("2027-01-01", "stranded"),
    );

    const input = await loadShareWrappedInput(link());

    expect(mocks.entries).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "t1", hiddenFromShares: false, photo: { mime: { startsWith: "image/" } } }),
      }),
    );
    expect(input?.journal).toEqual([
      {
        date: "2026-12-12",
        authorId: "cam",
        caption: "caption p1",
        photo: { url: "/share/tok/journal-photo/p1", smallUrl: "/share/tok/journal-photo/p1?size=sm" },
      },
      {
        date: "2026-12-13",
        authorId: "cam",
        caption: "caption p3",
        photo: { url: "/share/tok/journal-photo/p3", smallUrl: "/share/tok/journal-photo/p3?size=sm" },
      },
    ]);
  });

  it("gives Snacks every member has a Verdict on, and no other", async () => {
    mocks.stops.mockResolvedValue([salzburg]);
    mocks.snacks.mockResolvedValue([snack("both"), snack("one", { verdicts: [verdict(cam)] })]);
    mocks.attachments.mockResolvedValue([{ id: "a1", targetId: "both" }]);

    const input = await loadShareWrappedInput(link());

    expect(input?.snacks).toEqual([
      {
        id: "both",
        date: "2026-12-12",
        name: "Snack both",
        stopId: "salzburg",
        createdAt: "2026-12-12T10:00:00.000Z",
        photo: { url: "/share/tok/journal-photo/a1", smallUrl: "/share/tok/journal-photo/a1?size=sm" },
        verdicts: [
          { authorId: "xanni", score: null, comment: "c" },
          { authorId: "cam", score: 8, comment: "c" },
        ],
      },
    ]);
    expect(JSON.stringify(input)).not.toContain("/api/");
    expect(JSON.stringify(input)).not.toContain("private@example.com");
  });

  it("reads no Transport when the link leaves it off", async () => {
    const input = await loadShareWrappedInput(link({ includeTransport: false }));

    expect(input?.legs).toBeNull();
    expect(mocks.transports).not.toHaveBeenCalled();
  });

  it("gives legs with their ends when the link includes Transport", async () => {
    mocks.stops.mockResolvedValue([salzburg]);
    mocks.transports.mockResolvedValue([
      { mode: "FLIGHT", fromStopId: null, toStopId: "salzburg", depIsHome: true, arrIsHome: false, depAt: null, arrAt: null },
    ]);

    const input = await loadShareWrappedInput(link());

    expect(input?.legs).toEqual([
      {
        mode: "FLIGHT", fromStopId: null, toStopId: "salzburg",
        from: { lat: -27.47, lng: 153.02 }, to: { lat: 47, lng: 13 }, depAt: null, arrAt: null,
      },
    ]);
  });

  it("reads no Item when the link leaves Daily plans off", async () => {
    const input = await loadShareWrappedInput(link({ includeDailyPlans: false }));

    expect(input?.items).toBeNull();
    expect(mocks.items).not.toHaveBeenCalled();
  });

  it("leaves out hidden and Skipped Items, and applies the anonymous Surprise filter", async () => {
    const surpriseFilter = { AND: [{ id: { notIn: ["secret"] } }] };
    mocks.visibility.mockResolvedValue({ hiddenStopIds: [], where: { item: surpriseFilter } });
    itemRows(item("Market"), item("Hidden", { hiddenFromShares: true }), item("Skipped", { skipped: true }));

    const input = await loadShareWrappedInput(link());

    expect(mocks.items).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tripId: "t1", date: { not: null }, skipped: false, hiddenFromShares: false, ...surpriseFilter },
      }),
    );
    expect(input?.items).toEqual([{ date: "2026-12-12", title: "Market", startTime: "10:00", category: "ACTIVITY" }]);
  });
});
