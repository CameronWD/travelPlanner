import { describe, it, expect, vi, beforeEach } from "vitest";

const { entryFindMany, attachmentFindMany } = vi.hoisted(() => ({ entryFindMany: vi.fn(), attachmentFindMany: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: { journalEntry: { findMany: entryFindMany }, attachment: { findMany: attachmentFindMany } },
}));

import { loadShareJournal } from "./journal";

beforeEach(() => {
  vi.clearAllMocks();
  attachmentFindMany.mockResolvedValue([]);
});

describe("loadShareJournal", () => {
  it("filters hidden entries in the where and selects createdAt", async () => {
    entryFindMany.mockImplementation((a: { where: { hiddenFromShares: boolean } }) =>
      Promise.resolve(a.where.hiddenFromShares ? [{ date: "2026-12-06", authorId: "u2" }] : []),
    );
    await loadShareJournal("t1", ["2026-12-06"]);

    const calls = entryFindMany.mock.calls.map((c) => c[0]);
    const hidden = calls.find((a) => a.where.hiddenFromShares === true);
    const visible = calls.find((a) => a.where.hiddenFromShares === false);
    expect(visible.select.createdAt).toBe(true);
    expect(Object.keys(hidden.select)).not.toContain("body");

    const photoArg = attachmentFindMany.mock.calls[0][0];
    expect(photoArg.select.createdAt).toBe(true);
    expect(photoArg.where.NOT.OR).toEqual([{ targetId: "2026-12-06", uploadedById: "u2" }]);
  });

  it("adds no NOT clause when nothing is hidden", async () => {
    entryFindMany.mockResolvedValue([]);
    await loadShareJournal("t1", ["2026-12-06"]);
    expect(attachmentFindMany.mock.calls[0][0].where).not.toHaveProperty("NOT");
  });
});
