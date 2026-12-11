import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  snackFindMany: vi.fn(),
  attachmentFindMany: vi.fn(),
  memberFindMany: vi.fn(),
  stopFindMany: vi.fn(),
  visibility: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: {
    snack: { findMany: m.snackFindMany },
    attachment: { findMany: m.attachmentFindMany },
    tripMember: { findMany: m.memberFindMany },
    stop: { findMany: m.stopFindMany },
  },
}));
vi.mock("@/lib/surprise-visibility", () => ({ loadSurpriseVisibility: m.visibility }));

import { loadShareSnacks, shareShowsSnackPhoto } from "./snacks";

const user = (id: string, extra = {}) => ({ id, name: `N${id}`, image: null, displayName: null, photoKey: null, photoUpdatedAt: null, photoFocalX: null, photoFocalY: null, ...extra });
const row = (id: string, authors: ReturnType<typeof user>[]) => ({
  id,
  date: "2026-12-01",
  name: `Snack ${id}`,
  where: "",
  stopId: null,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  verdicts: authors.map((author) => ({ score: 8, comment: "c", author })),
});

beforeEach(() => {
  vi.clearAllMocks();
  m.snackFindMany.mockResolvedValue([]);
  m.attachmentFindMany.mockResolvedValue([]);
  m.memberFindMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
  m.stopFindMany.mockResolvedValue([{ id: "s1", name: "Rome", arriveDate: "2026-12-01", departDate: "2026-12-03", sortOrder: 1 }]);
  m.visibility.mockResolvedValue({ hiddenStopIds: [] });
});

describe("loadShareSnacks", () => {
  it("queries the Trip's members from TripMember and the Surprise visibility as the anonymous viewer", async () => {
    await loadShareSnacks("t1", "tok", { showPhoto: true });
    expect(m.memberFindMany.mock.calls[0][0].where).toEqual({ tripId: "t1" });
    expect(m.memberFindMany.mock.calls[0][0].orderBy).toEqual({ createdAt: "asc" });
    expect(m.visibility).toHaveBeenCalledWith("t1", null);
    expect(m.snackFindMany.mock.calls[0][0].where).toEqual({ tripId: "t1" });
  });

  it("takes only the latest SNACK attachment of each Snack as its photo", async () => {
    m.snackFindMany.mockResolvedValue([row("a", [user("u1"), user("u2")])]);
    m.attachmentFindMany.mockResolvedValue([
      { id: "new", targetId: "a" },
      { id: "old", targetId: "a" },
    ]);
    const { snacks } = await loadShareSnacks("t1", "tok", { showPhoto: true });
    const arg = m.attachmentFindMany.mock.calls[0][0];
    expect(arg.where).toMatchObject({ tripId: "t1", targetType: "SNACK", targetId: { in: ["a"] } });
    expect(arg.orderBy).toEqual({ createdAt: "desc" });
    expect(snacks[0].photo?.id).toBe("new");
  });

  it("uses the Share traveller-photo route for avatars, never /api/avatars", async () => {
    const withPhoto = user("u1", { photoKey: "k", photoUpdatedAt: new Date(5) });
    m.snackFindMany.mockResolvedValue([row("a", [withPhoto, user("u2", { image: "https://x/y.png" })])]);
    const { snacks } = await loadShareSnacks("t1", "tok", { showPhoto: true });
    expect(snacks[0].verdicts).toHaveLength(2);
    const json = JSON.stringify(snacks);
    expect(json).not.toContain("/api/avatars/");
    expect(json).toContain("/share/tok/traveller-photo/u1?v=5");
  });

  it("leaves avatars out when showPhoto is off", async () => {
    m.snackFindMany.mockResolvedValue([row("a", [user("u1", { photoKey: "k" }), user("u2", { image: "https://x/y.png" })])]);
    const { snacks } = await loadShareSnacks("t1", "tok", { showPhoto: false });
    expect(snacks[0].verdicts.map((v) => v.author.image)).toEqual([null, null]);
  });

  it("returns chips alongside the Snacks", async () => {
    m.snackFindMany.mockResolvedValue([row("a", [user("u1"), user("u2")])]);
    const { chips } = await loadShareSnacks("t1", "tok", { showPhoto: false });
    expect(chips).toEqual([{ key: "s1", label: "Rome", count: 1 }]);
  });
});

describe("shareShowsSnackPhoto", () => {
  const answered = () => row("a", [user("u1"), user("u2")]);
  beforeEach(() => {
    m.snackFindMany.mockResolvedValue([answered()]);
    m.attachmentFindMany.mockResolvedValue([{ id: "new", targetId: "a" }, { id: "old", targetId: "a" }]);
  });

  it("looks up only that Snack", async () => {
    await shareShowsSnackPhoto("t1", "new", "a");
    expect(m.snackFindMany.mock.calls[0][0].where).toEqual({ tripId: "t1", id: "a" });
  });

  it("is true for a shown Snack's newest photo", async () => {
    expect(await shareShowsSnackPhoto("t1", "new", "a")).toBe(true);
  });

  it("is false for a replaced older photo", async () => {
    expect(await shareShowsSnackPhoto("t1", "old", "a")).toBe(false);
  });

  it("is false until every Traveller has answered", async () => {
    m.snackFindMany.mockResolvedValue([row("a", [user("u1")])]);
    expect(await shareShowsSnackPhoto("t1", "new", "a")).toBe(false);
  });

  it("is false for a Snack inside a live Surprise", async () => {
    m.visibility.mockResolvedValue({ hiddenStopIds: ["s1"] });
    m.snackFindMany.mockResolvedValue([{ ...answered(), stopId: "s1" }]);
    expect(await shareShowsSnackPhoto("t1", "new", "a")).toBe(false);
  });

  it("is false when the Snack is not on this Trip", async () => {
    m.snackFindMany.mockResolvedValue([]);
    expect(await shareShowsSnackPhoto("t1", "new", "a")).toBe(false);
  });
});

describe("loadShareSnacks with ctx", () => {
  const stops = [{ id: "s1", name: "Rome", arriveDate: "2026-12-01", departDate: "2026-12-03", sortOrder: 1 }];

  it("reads no Stop and no visibility, and returns the same snacks and chips", async () => {
    m.snackFindMany.mockResolvedValue([row("a", [user("u1"), user("u2")])]);
    const without = await loadShareSnacks("t1", "tok", { showPhoto: false });
    m.stopFindMany.mockClear();
    m.visibility.mockClear();
    m.memberFindMany.mockClear();
    const withCtx = await loadShareSnacks("t1", "tok", { showPhoto: false }, { stops, hiddenStopIds: [] });
    expect(m.stopFindMany).not.toHaveBeenCalled();
    expect(m.visibility).not.toHaveBeenCalled();
    expect(m.memberFindMany).toHaveBeenCalled();
    expect(withCtx).toEqual(without);
  });

  it("still hides a Snack inside a Surprise named by ctx", async () => {
    m.snackFindMany.mockResolvedValue([{ ...row("a", [user("u1"), user("u2")]), stopId: "s1" }]);
    const { snacks } = await loadShareSnacks("t1", "tok", { showPhoto: false }, { stops, hiddenStopIds: ["s1"] });
    expect(snacks).toEqual([]);
  });
});
