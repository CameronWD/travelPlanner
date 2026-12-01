import { describe, it, expect, vi, beforeEach } from "vitest";

const { entryFindMany, attachmentFindMany } = vi.hoisted(() => ({ entryFindMany: vi.fn(), attachmentFindMany: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: { journalEntry: { findMany: entryFindMany }, attachment: { findMany: attachmentFindMany } },
}));

import { loadShareJournal } from "./journal";

beforeEach(() => {
  vi.clearAllMocks();
  entryFindMany.mockResolvedValue([]);
});

describe("loadShareJournal", () => {
  it("reads visible entries once, hidden filtered in the where, each with its photoId and createdAt", async () => {
    const createdAt = new Date("2026-12-06T09:00:00Z");
    entryFindMany.mockResolvedValue([{ date: "2026-12-06", authorId: "u1", body: "", createdAt, author: {}, photoId: "p1", photo: { createdAt } }]);

    expect(await loadShareJournal("t1", ["2026-12-06"])).toEqual([{ date: "2026-12-06", authorId: "u1", body: "", createdAt, author: {}, photoId: "p1" }]);

    expect(entryFindMany).toHaveBeenCalledTimes(1);
    const arg = entryFindMany.mock.calls[0][0];
    expect(arg.where).toMatchObject({ tripId: "t1", date: { in: ["2026-12-06"] }, hiddenFromShares: false });
    expect(arg.select).toMatchObject({ photoId: true, createdAt: true, body: true });
    expect(attachmentFindMany).not.toHaveBeenCalled();
  });

  it("dates an entry by its photo when the photo was replaced later, so New and Last entry follow it", async () => {
    const entryAt = new Date("2026-12-06T09:00:00Z");
    const replacedAt = new Date("2026-12-07T18:00:00Z");
    entryFindMany.mockResolvedValue([
      { date: "2026-12-06", authorId: "u1", body: "", createdAt: entryAt, author: {}, photoId: "p2", photo: { createdAt: replacedAt } },
      { date: "2026-12-06", authorId: "u2", body: "", createdAt: replacedAt, author: {}, photoId: "p3", photo: { createdAt: entryAt } },
    ]);
    const rows = await loadShareJournal("t1", ["2026-12-06"]);
    expect(rows.map((r) => r.createdAt)).toEqual([replacedAt, replacedAt]);
    expect(entryFindMany.mock.calls[0][0].select.photo).toEqual({ select: { createdAt: true } });
  });

  it("only selects entries whose photo is an image", async () => {
    await loadShareJournal("t1", ["2026-12-06"]);
    expect(entryFindMany.mock.calls[0][0].where.photo).toEqual({ mime: { startsWith: "image/" } });
  });
});
