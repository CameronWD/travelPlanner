import { describe, it, expect, vi, beforeEach } from "vitest";

const { journalEntryFindManyMock, attachmentFindManyMock } = vi.hoisted(() => ({
  journalEntryFindManyMock: vi.fn(),
  attachmentFindManyMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    journalEntry: { findMany: journalEntryFindManyMock },
    attachment: { findMany: attachmentFindManyMock },
  },
}));

const { loadTodaysJournal } = await import("./journal-loader");

const photo = (id: string, uploadedById: string) => ({
  id,
  filename: `${id}.jpg`,
  mime: "image/jpeg",
  size: 1,
  url: `/api/attachments/${id}`,
  uploadedById,
  createdAt: new Date("2026-06-01T09:00:00Z"),
});

const entry = (authorId: string, name: string, body: string) => ({
  id: `entry-${authorId}`,
  body,
  updatedAt: new Date("2026-06-01T10:00:00Z"),
  authorId,
  hiddenFromShares: false,
  author: { id: authorId, name, image: null },
  photo: photo(`photo-${authorId}`, authorId),
});

describe("loadTodaysJournal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads the day's entries with their photos, and never Attachments on their own", async () => {
    journalEntryFindManyMock.mockResolvedValue([]);

    await loadTodaysJournal("trip-1", "2026-06-01", "me");

    expect(journalEntryFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tripId: "trip-1", date: "2026-06-01" },
        select: expect.objectContaining({ id: true, photo: expect.anything() }),
      }),
    );
    expect(attachmentFindManyMock).not.toHaveBeenCalled();
  });

  it("returns null mine/minePhoto and an empty others list when nobody has written today", async () => {
    journalEntryFindManyMock.mockResolvedValue([]);

    const result = await loadTodaysJournal("trip-1", "2026-06-01", "me");

    expect(result).toEqual({ mine: null, minePhoto: null, others: [], userId: "me" });
  });

  it("splits my own entry/photo out from everyone else's", async () => {
    const mine = entry("me", "Cam", "My day");
    journalEntryFindManyMock.mockResolvedValue([mine, entry("them", "Alex", "Their day")]);

    const result = await loadTodaysJournal("trip-1", "2026-06-01", "me");

    expect(result.mine).toEqual({ id: "entry-me", body: "My day", updatedAt: mine.updatedAt, hiddenFromShares: false });
    expect(result.minePhoto?.id).toBe("photo-me");
    expect(result.others).toEqual([
      { traveller: { id: "them", name: "Alex", image: null }, body: "Their day", updatedAt: new Date("2026-06-01T10:00:00Z"), photo: photo("photo-them", "them") },
    ]);
  });

  it("surfaces a co-Traveller's entry with no caption, with its photo", async () => {
    journalEntryFindManyMock.mockResolvedValue([entry("them", "Alex", "")]);

    const result = await loadTodaysJournal("trip-1", "2026-06-01", "me");

    expect(result.mine).toBeNull();
    expect(result.minePhoto).toBeNull();
    expect(result.others).toEqual([
      { traveller: { id: "them", name: "Alex", image: null }, body: "", updatedAt: new Date("2026-06-01T10:00:00Z"), photo: expect.objectContaining({ id: "photo-them" }) },
    ]);
  });
});
