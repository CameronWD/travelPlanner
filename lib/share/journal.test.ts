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
    const rows = [{ date: "2026-12-06", authorId: "u1", body: "", createdAt: new Date(), author: {}, photoId: "p1" }];
    entryFindMany.mockResolvedValue(rows);

    expect(await loadShareJournal("t1", ["2026-12-06"])).toBe(rows);

    expect(entryFindMany).toHaveBeenCalledTimes(1);
    const arg = entryFindMany.mock.calls[0][0];
    expect(arg.where).toMatchObject({ tripId: "t1", date: { in: ["2026-12-06"] }, hiddenFromShares: false });
    expect(arg.select).toMatchObject({ photoId: true, createdAt: true, body: true });
    expect(attachmentFindMany).not.toHaveBeenCalled();
  });

  it("only selects entries whose photo is an image", async () => {
    await loadShareJournal("t1", ["2026-12-06"]);
    expect(entryFindMany.mock.calls[0][0].where.photo).toEqual({ mime: { startsWith: "image/" } });
  });
});
