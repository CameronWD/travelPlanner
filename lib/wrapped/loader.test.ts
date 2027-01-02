import { describe, it, expect, vi, beforeEach } from "vitest";

import { buildWrapped } from "./build";

const mocks = vi.hoisted(() => ({
  trip: vi.fn(),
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
    trip: { findFirst: mocks.trip },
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

const { loadWrappedInput, toWrappedPerson } = await import("./loader");

const user = (id: string, name: string) => ({ id, name, image: null, displayName: null });

const trip = (overrides: Record<string, unknown> = {}) => ({
  name: "Christmas markets",
  startDate: "2026-12-01",
  endDate: "2026-12-25",
  homeName: "Brisbane",
  homeLat: -27.47,
  homeLng: 153.02,
  ...overrides,
});

const stop = (id: string, name: string, arriveDate: string | null, departDate: string | null, sortOrder: number) => ({
  id,
  name,
  arriveDate,
  departDate,
  sortOrder,
  lat: 47 + sortOrder,
  lng: 13 + sortOrder,
});

const salzburg = stop("salzburg", "Salzburg", "2026-12-10", "2026-12-14", 0);
const vienna = stop("vienna", "Vienna", "2026-12-14", "2026-12-18", 1);

const snack = (overrides: Record<string, unknown> = {}) => ({
  id: "s1",
  date: "2026-12-12",
  name: "Sachertorte",
  stopId: null,
  createdAt: new Date("2026-12-12T10:00:00Z"),
  verdicts: [{ authorId: "cam", score: 8, comment: "rich" }],
  ...overrides,
});

const entry = (date: string, authorId: string, mime: string, url: string) => ({
  date,
  authorId,
  body: `${authorId} on ${date}`,
  photo: { mime, url },
});

describe("loadWrappedInput", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.trip.mockResolvedValue(trip());
    for (const m of [mocks.members, mocks.stops, mocks.transports, mocks.entries, mocks.snacks, mocks.attachments, mocks.items]) {
      m.mockResolvedValue([]);
    }
    mocks.visibility.mockResolvedValue({ hiddenStopIds: [], where: { item: {} } });
  });

  it("gives null for a Trip with no startDate", async () => {
    mocks.trip.mockResolvedValue(trip({ startDate: null }));
    await expect(loadWrappedInput("t1", "cam")).resolves.toBeNull();
  });

  it("gives null for a deleted or missing Trip", async () => {
    mocks.trip.mockResolvedValue(null);
    await expect(loadWrappedInput("t1", "cam")).resolves.toBeNull();
    expect(mocks.trip).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "t1", deletedAt: null } }));
  });

  it("gives the Trip for a Traveller, ending on its startDate when it has no endDate", async () => {
    mocks.trip.mockResolvedValue(trip({ endDate: null }));

    const input = await loadWrappedInput("t1", "cam");

    expect(input?.audience).toBe("traveller");
    expect(input?.trip).toEqual({ name: "Christmas markets", startDate: "2026-12-01", endDate: "2026-12-01", homeName: "Brisbane" });
  });

  it("gives people in join order", async () => {
    mocks.members.mockResolvedValue([{ user: user("xanni", "xanni Smith") }, { user: user("cam", "Cam") }]);
    mocks.entries.mockResolvedValue([
      entry("2026-12-12", "cam", "image/jpeg", "/a"),
      entry("2026-12-13", "xanni", "image/jpeg", "/b"),
    ]);

    const input = await loadWrappedInput("t1", "cam");

    expect(mocks.members).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "t1" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    );
    expect(input?.people).toEqual([
      { id: "xanni", name: "xanni", initial: "X" },
      { id: "cam", name: "Cam", initial: "C" },
    ]);
  });

  it("gives every viewer the same people, whatever that viewer has given a Verdict on", async () => {
    mocks.members.mockResolvedValue(["cam", "xanni", "jo"].map((id) => ({ user: user(id, id) })));
    mocks.entries.mockResolvedValue([entry("2026-12-12", "cam", "image/jpeg", "/a")]);
    mocks.snacks.mockResolvedValue([
      snack({ id: "shared", verdicts: [{ authorId: "cam", score: 8, comment: "" }, { authorId: "xanni", score: 7, comment: "" }] }),
      snack({ id: "jos", verdicts: [{ authorId: "jo", score: 3, comment: "" }] }),
    ]);

    for (const viewer of ["cam", "xanni", "jo"]) {
      const input = await loadWrappedInput("t1", viewer);
      expect(input?.people.map((p) => p.id)).toEqual(["cam", "xanni", "jo"]);
      expect(buildWrapped(input!).people).toEqual(input!.people);
    }
  });

  it("counts a Traveller whose only entry is kept off Share links", async () => {
    mocks.members.mockResolvedValue([{ user: user("cam", "Cam") }]);
    mocks.entries.mockImplementation(async ({ where }: { where: { hiddenFromShares?: boolean } }) =>
      where.hiddenFromShares === false ? [] : [entry("2026-12-12", "cam", "image/jpeg", "/a")],
    );

    const input = await loadWrappedInput("t1", "xanni");

    expect(input?.people.map((p) => p.id)).toEqual(["cam"]);
  });

  it("leaves out a member with nothing recorded, only a Skipped Verdict or only a file that is not an image", async () => {
    mocks.members.mockResolvedValue(["cam", "idle", "skipper", "filer"].map((id) => ({ user: user(id, id) })));
    mocks.entries.mockResolvedValue([entry("2026-12-12", "filer", "application/pdf", "/a")]);
    mocks.snacks.mockResolvedValue([
      snack({ verdicts: [{ authorId: "cam", score: 8, comment: "" }, { authorId: "skipper", score: null, comment: "" }] }),
    ]);

    const input = await loadWrappedInput("t1", "cam");

    expect(input?.people.map((p) => p.id)).toEqual(["cam"]);
  });

  it("gives dated Stops in plan order, toned by sortOrder, without hidden ones", async () => {
    mocks.stops.mockResolvedValue([
      stop("later", "Later", "2026-12-20", "2026-12-22", 0),
      stop("rough", "Rough", null, null, 1),
      stop("hidden", "Hidden", "2026-12-18", "2026-12-20", 2),
      stop("earlier", "Earlier", "2026-12-01", "2026-12-05", 3),
    ]);
    mocks.visibility.mockResolvedValue({ hiddenStopIds: ["hidden"], where: { item: {} } });

    const input = await loadWrappedInput("t1", "cam");

    expect(mocks.visibility).toHaveBeenCalledWith("t1", "cam");
    expect(mocks.stops).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { sortOrder: "asc" } }));
    expect(input?.stops).toEqual([
      { id: "earlier", name: "Earlier", arriveDate: "2026-12-01", departDate: "2026-12-05", tone: "lilac" },
      { id: "later", name: "Later", arriveDate: "2026-12-20", departDate: "2026-12-22", tone: "sky" },
    ]);
  });

  it("gives a Home-departing leg the Trip's Home point, and resolves an undated Stop", async () => {
    mocks.stops.mockResolvedValue([salzburg, stop("rough", "Rough", null, null, 5)]);
    const depAt = new Date("2026-12-01T00:00:00Z");
    const arrAt = new Date("2026-12-02T00:00:00Z");
    mocks.transports.mockResolvedValue([
      { mode: "FLIGHT", fromStopId: null, toStopId: "salzburg", depIsHome: true, arrIsHome: false, depAt, arrAt },
      { mode: "TRAIN", fromStopId: "salzburg", toStopId: "rough", depIsHome: false, arrIsHome: false, depAt: null, arrAt: null },
    ]);

    const input = await loadWrappedInput("t1", "cam");

    expect(input?.legs).toEqual([
      {
        mode: "FLIGHT", fromStopId: null, toStopId: "salzburg",
        from: { lat: -27.47, lng: 153.02 }, to: { lat: 47, lng: 13 }, depAt, arrAt,
      },
      {
        mode: "TRAIN", fromStopId: "salzburg", toStopId: "rough",
        from: { lat: 47, lng: 13 }, to: { lat: 52, lng: 18 }, depAt: null, arrAt: null,
      },
    ]);
  });

  it("leaves out a Journal entry whose photo is not an image", async () => {
    mocks.entries.mockResolvedValue([
      entry("2026-12-12", "cam", "image/jpeg", "/api/attachments/a"),
      entry("2026-12-13", "cam", "application/pdf", "/api/attachments/b"),
    ]);

    const input = await loadWrappedInput("t1", "cam");

    expect(input?.journal).toEqual([
      {
        date: "2026-12-12",
        authorId: "cam",
        caption: "cam on 2026-12-12",
        photo: { url: "/api/attachments/a", smallUrl: "/api/attachments/a?size=sm" },
      },
    ]);
  });

  it("keeps only Snacks the viewer has a Verdict on, a Skipped one included", async () => {
    mocks.snacks.mockResolvedValue([
      snack({ id: "mine" }),
      snack({ id: "skipped", verdicts: [{ authorId: "cam", score: null, comment: "" }] }),
      snack({ id: "theirs", verdicts: [{ authorId: "xanni", score: 2, comment: "no" }] }),
      snack({ id: "none", verdicts: [] }),
    ]);
    mocks.attachments.mockResolvedValue([
      { url: "/api/attachments/new", targetId: "mine" },
      { url: "/api/attachments/old", targetId: "mine" },
    ]);

    const input = await loadWrappedInput("t1", "cam");

    expect(input?.snacks.map((s) => s.id)).toEqual(["mine", "skipped"]);
    expect(input?.snacks[0]).toEqual({
      id: "mine",
      date: "2026-12-12",
      name: "Sachertorte",
      stopId: null,
      createdAt: "2026-12-12T10:00:00.000Z",
      photo: { url: "/api/attachments/new", smallUrl: "/api/attachments/new?size=sm" },
      verdicts: [{ authorId: "cam", score: 8, comment: "rich" }],
    });
    expect(input?.snacks[1].photo).toBeNull();
  });

  it("gives a Snack on a hidden Surprise Stop no Stop, even on a Changeover day", async () => {
    mocks.visibility.mockResolvedValue({ hiddenStopIds: ["vienna"], where: { item: {} } });
    mocks.stops.mockResolvedValue([salzburg, vienna]);
    mocks.snacks.mockResolvedValue([
      snack({ id: "inside", date: "2026-12-16" }),
      snack({ id: "changeover", date: "2026-12-14" }),
      snack({ id: "chosen", date: "2026-12-14", stopId: "salzburg" }),
    ]);

    const input = await loadWrappedInput("t1", "cam");

    expect(input?.snacks.map((s) => s.stopId)).toEqual([null, null, "salzburg"]);
    expect(input?.stops.map((s) => s.id)).toEqual(["salzburg"]);
  });

  it("reads only dated Items, not Skipped, that the viewer's Surprise filter allows", async () => {
    const surpriseFilter = { AND: [{ id: { notIn: ["secret"] } }] };
    mocks.visibility.mockResolvedValue({ hiddenStopIds: [], where: { item: surpriseFilter } });
    const row = { date: "2026-12-12", title: "Market", startTime: "10:00", category: "ACTIVITY" };
    mocks.items.mockImplementation(async ({ where }: { where: { skipped?: boolean } }) =>
      [
        { ...row, skipped: false },
        { ...row, title: "Skipped market", skipped: true },
      ]
        .filter((i) => where.skipped === undefined || i.skipped === where.skipped)
        .map(({ date, title, startTime, category }) => ({ date, title, startTime, category })),
    );

    const input = await loadWrappedInput("t1", "cam");

    expect(mocks.items).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "t1", date: { not: null }, skipped: false, ...surpriseFilter } }),
    );
    expect(input?.items).toEqual([row]);
  });
});

describe("toWrappedPerson", () => {
  it("uses the first word of the display name", () => {
    expect(toWrappedPerson({ id: "c", name: "Cameron W", image: null, displayName: "cam the man" })).toEqual({
      id: "c",
      name: "cam",
      initial: "C",
    });
  });
});
