import { describe, it, expect, vi, beforeEach } from "vitest";

const { snackFindManyMock, snackCountMock, stopFindManyMock, attachmentFindManyMock, visibilityMock } = vi.hoisted(() => ({
  snackFindManyMock: vi.fn(),
  snackCountMock: vi.fn(),
  stopFindManyMock: vi.fn(),
  attachmentFindManyMock: vi.fn(),
  visibilityMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    snack: { findMany: snackFindManyMock, count: snackCountMock },
    stop: { findMany: stopFindManyMock },
    attachment: { findMany: attachmentFindManyMock },
  },
}));
vi.mock("@/lib/surprise-visibility", () => ({ loadSurpriseVisibility: visibilityMock }));

const { loadSnacks, countSnacksWaiting } = await import("./snack-loader");

const user = (id: string, name: string) => ({ id, name, image: null, displayName: null });
const cam = user("cam", "Cam");
const xanni = user("xanni", "Xanni");

const row = (overrides: Record<string, unknown> = {}) => ({
  id: "s1",
  date: "2026-12-12",
  name: "Sachertorte",
  where: "Hotel Sacher",
  stopId: null,
  createdAt: new Date("2026-12-12T10:00:00Z"),
  addedBy: cam,
  verdicts: [],
  ...overrides,
});

const stop = (id: string, name: string, arriveDate: string, departDate: string, sortOrder: number) => ({
  id,
  name,
  arriveDate,
  departDate,
  sortOrder,
});

describe("snack loader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    snackFindManyMock.mockResolvedValue([]);
    stopFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    visibilityMock.mockResolvedValue({ hiddenStopIds: [] });
  });

  it("gives a viewer who has not scored no score or comment for the other Traveller", async () => {
    snackFindManyMock.mockResolvedValue([
      row({ verdicts: [{ score: 9, comment: "life-changing", createdAt: new Date(), author: xanni }] }),
    ]);

    const [snack] = await loadSnacks("t1", "cam");

    expect(snack.verdicts).toStrictEqual([
      { author: { id: "xanni", name: "Xanni", image: null }, mine: false, hidden: true },
    ]);
    expect(JSON.stringify(snack)).not.toMatch(/life-changing|"score"/);
  });

  it("orders each Snack's Verdicts by createdAt, never by score", async () => {
    await loadSnacks("t1", "cam");

    expect(snackFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          verdicts: expect.objectContaining({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
        }),
      }),
    );
  });

  it("gives the newest SNACK Attachment as the photo and null when there is none", async () => {
    snackFindManyMock.mockResolvedValue([row({ id: "s1" }), row({ id: "s2" })]);
    attachmentFindManyMock.mockResolvedValue([
      { id: "new", url: "/api/attachments/new", targetId: "s1", createdAt: new Date("2026-12-13") },
      { id: "old", url: "/api/attachments/old", targetId: "s1", createdAt: new Date("2026-12-12") },
    ]);

    const [s1, s2] = await loadSnacks("t1", "cam");

    expect(attachmentFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tripId: "t1", targetType: "SNACK", targetId: { in: ["s1", "s2"] } },
        orderBy: { createdAt: "desc" },
      }),
    );
    expect(s1.photo).toEqual({
      id: "new",
      url: "/api/attachments/new",
      smallUrl: "/api/attachments/new?size=sm",
    });
    expect(s2.photo).toBeNull();
  });

  it("derives the Stop from the day and honours a chosen Stop on a Changeover day", async () => {
    stopFindManyMock.mockResolvedValue([
      stop("salzburg", "Salzburg", "2026-12-10", "2026-12-14", 0),
      stop("vienna", "Vienna", "2026-12-14", "2026-12-18", 1),
    ]);
    snackFindManyMock.mockResolvedValue([
      row({ id: "a", date: "2026-12-12" }),
      row({ id: "b", date: "2026-12-14" }),
      row({ id: "c", date: "2026-12-14", stopId: "salzburg" }),
    ]);

    const [a, b, c] = await loadSnacks("t1", "cam");

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "t1", forkId: null, arriveDate: { not: null } } }),
    );
    expect(a.stop).toEqual({ id: "salzburg", name: "Salzburg" });
    expect(a.stopOptions).toEqual([]);
    expect(b.stop).toEqual({ id: "vienna", name: "Vienna" });
    expect(b.stopOptions).toEqual([
      { id: "salzburg", name: "Salzburg", isDefault: false },
      { id: "vienna", name: "Vienna", isDefault: true },
    ]);
    expect(c.stop).toEqual({ id: "salzburg", name: "Salzburg" });
  });

  it("uses a passed stopContext and does not read the Stops or the Surprise visibility itself", async () => {
    snackFindManyMock.mockResolvedValue([row({ id: "a", date: "2026-12-14" })]);

    const [a] = await loadSnacks("t1", "cam", {
      stopContext: {
        stops: [
          stop("salzburg", "Salzburg", "2026-12-10", "2026-12-14", 0),
          stop("vienna", "Vienna", "2026-12-14", "2026-12-18", 1),
        ],
        hiddenStopIds: ["salzburg"],
      },
    });

    expect(stopFindManyMock).not.toHaveBeenCalled();
    expect(visibilityMock).not.toHaveBeenCalled();
    expect(a.stop).toEqual({ id: "vienna", name: "Vienna" });
    expect(a.stopOptions).toEqual([]);
  });

  it("limits to the dates asked for", async () => {
    await loadSnacks("t1", "cam", { dates: ["2026-12-12", "2026-12-13"] });
    expect(snackFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "t1", date: { in: ["2026-12-12", "2026-12-13"] } } }),
    );

    await loadSnacks("t1", "cam");
    expect(snackFindManyMock).toHaveBeenLastCalledWith(expect.objectContaining({ where: { tripId: "t1" } }));
  });

  it("counts Snacks the viewer has no Verdict on", async () => {
    snackCountMock.mockResolvedValue(3);

    await expect(countSnacksWaiting("t1", "cam")).resolves.toBe(3);
    expect(snackCountMock).toHaveBeenCalledWith({
      where: { tripId: "t1", verdicts: { none: { authorId: "cam" } } },
    });
  });

  it("shows a Snack whose adder's account is gone with addedBy null", async () => {
    snackFindManyMock.mockResolvedValue([row({ addedBy: null })]);
    const [snack] = await loadSnacks("t1", "cam");
    expect(snack.addedBy).toBeNull();
  });

  it("names the adder with the Journal's display name", async () => {
    snackFindManyMock.mockResolvedValue([
      row({ addedBy: { id: "cam", name: "Cameron W", image: null, displayName: "Cam" } }),
    ]);
    const [snack] = await loadSnacks("t1", "cam");
    expect(snack.addedBy).toEqual({ id: "cam", name: "Cam", image: null });
  });

  it("shows no Stop and no Stop options when the day's Stop is a Surprise hidden from the viewer", async () => {
    visibilityMock.mockResolvedValue({ hiddenStopIds: ["vienna"] });
    stopFindManyMock.mockResolvedValue([
      stop("salzburg", "Salzburg", "2026-12-10", "2026-12-14", 0),
      stop("vienna", "Vienna", "2026-12-14", "2026-12-18", 1),
    ]);
    snackFindManyMock.mockResolvedValue([
      row({ id: "a", date: "2026-12-16" }),
      row({ id: "b", date: "2026-12-14" }),
      row({ id: "c", date: "2026-12-14", stopId: "vienna" }),
      row({ id: "d", date: "2026-12-12" }),
    ]);

    const [a, b, c, d] = await loadSnacks("t1", "cam");

    expect(visibilityMock).toHaveBeenCalledWith("t1", "cam");
    for (const hidden of [a, b, c]) {
      expect(hidden.stop).toBeNull();
      expect(hidden.stopOptions).toEqual([]);
    }
    expect(JSON.stringify([a, b, c])).not.toContain("Vienna");
    expect(d.stop).toEqual({ id: "salzburg", name: "Salzburg" });
  });
});
