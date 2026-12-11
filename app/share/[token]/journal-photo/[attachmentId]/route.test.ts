import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// Task 20 (spec L / ADR 0051 amendment): a link-scoped Journal photo route —
// NO auth (Share links are public bearer URLs), and every one of these
// checks must 404 rather than leak a private attachment through by guessing
// its id:
//   1. the link doesn't exist, is revoked/rotated (token no longer matches),
//      or its includeJournal dial is off
//   2. the attachment isn't a JOURNAL photo of THIS link's trip
//   3. the day hasn't arrived yet (Trip-local "today", canWriteJournal)
//   4. the attachment is not the photo of a visible JournalEntry on that
//      trip and date (ADR 0081: an entry is its photo)

const {
  shareFindFirstMock,
  attachmentFindUniqueMock,
  journalEntryFindFirstMock,
  loadJournalWindowMock,
  serveAttachmentMock,
  shareShowsSnackPhotoMock,
} = vi.hoisted(() => ({
  shareFindFirstMock: vi.fn(),
  attachmentFindUniqueMock: vi.fn(),
  journalEntryFindFirstMock: vi.fn(),
  loadJournalWindowMock: vi.fn(),
  serveAttachmentMock: vi.fn(),
  shareShowsSnackPhotoMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    shareLink: { findFirst: shareFindFirstMock },
    attachment: { findUnique: attachmentFindUniqueMock },
    journalEntry: { findFirst: journalEntryFindFirstMock },
  },
}));
vi.mock("@/lib/journal-window-loader", () => ({
  loadJournalWindow: loadJournalWindowMock,
}));
vi.mock("@/lib/attachment-serve", () => ({
  serveAttachment: serveAttachmentMock,
}));
vi.mock("@/lib/share/snacks", () => ({
  shareShowsSnackPhoto: shareShowsSnackPhotoMock,
}));

import { GET } from "./route";

const TOKEN = "7hq2mx9kwp4d";
const TRIP_ID = "trip-1";
const ATTACHMENT_ID = "att-1";

function req(query = "") {
  return new NextRequest(`http://test.local/share/${TOKEN}/journal-photo/${ATTACHMENT_ID}${query}`);
}

function callGET(query = "") {
  return GET(req(query), { params: Promise.resolve({ token: TOKEN, attachmentId: ATTACHMENT_ID }) });
}

// The row lib/share/lookup.ts's findShareLink selects (it reads db.shareLink
// itself, so the db-level mock and its where-assertion still apply).
const shareLink = (over: Partial<Record<string, unknown>> = {}) => ({
  id: "link-1",
  includeJournal: true,
  trip: { id: TRIP_ID },
  ...over,
});

const attachment = (over: Partial<Record<string, unknown>> = {}) => ({
  id: ATTACHMENT_ID,
  tripId: TRIP_ID,
  targetType: "JOURNAL",
  targetId: "2026-09-27",
  filename: "photo.jpg",
  mime: "image/jpeg",
  storageKey: "trips/trip-1/photo.jpg",
  smallKey: "trips/trip-1/photo.jpg-sm",
  ...over,
});

const entry = (over: Partial<Record<string, unknown>> = {}) => ({
  id: "entry-1",
  photoId: ATTACHMENT_ID,
  tripId: TRIP_ID,
  date: "2026-09-27",
  hiddenFromShares: false,
  ...over,
});

// Models Postgres: the entry rows that match every key of the query's where.
function journalEntries(...rows: ReturnType<typeof entry>[]) {
  journalEntryFindFirstMock.mockImplementation(({ where }: { where: Record<string, unknown> }) =>
    Promise.resolve(
      rows.find((r) => Object.entries(where).every(([k, v]) => r[k as keyof typeof r] === v)) ?? null,
    ),
  );
}

// Trip-local "today" is 2026-09-27, trip runs 2026-09-20..2026-09-30, so
// 2026-09-27 has arrived and 2026-09-28 has not.
const WINDOW = { startDate: "2026-09-20", endDate: "2026-09-30", today: "2026-09-27" };

beforeEach(() => {
  vi.clearAllMocks();
  shareFindFirstMock.mockResolvedValue(shareLink());
  attachmentFindUniqueMock.mockResolvedValue(attachment());
  journalEntries(entry());
  loadJournalWindowMock.mockResolvedValue(WINDOW);
  serveAttachmentMock.mockResolvedValue(new Response(null, { status: 302 }));
  shareShowsSnackPhotoMock.mockResolvedValue(false);
});

describe("GET /share/:token/journal-photo/:attachmentId", () => {
  it("404s when the link's includeJournal dial is off", async () => {
    shareFindFirstMock.mockResolvedValue(shareLink({ includeJournal: false }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s when the token doesn't match any link (revoked or rotated)", async () => {
    shareFindFirstMock.mockResolvedValue(null);
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  // ADR 0067 (Recently deleted): the link lookup itself excludes a Trip in
  // Recently deleted, same as an unknown token.
  it("looks the link up with a filter that excludes a Trip in Recently deleted", async () => {
    await callGET();
    expect(shareFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { token: TOKEN, trip: { deletedAt: null } } }),
    );
  });

  it("404s for a non-JOURNAL attachment (e.g. a ticket)", async () => {
    attachmentFindUniqueMock.mockResolvedValue(attachment({ targetType: "TRANSPORT" }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s when the attachment belongs to a different trip than the link", async () => {
    attachmentFindUniqueMock.mockResolvedValue(attachment({ tripId: "other-trip" }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s when the attachment doesn't exist", async () => {
    attachmentFindUniqueMock.mockResolvedValue(null);
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s for a non-image Journal upload (mime not starting with image/)", async () => {
    attachmentFindUniqueMock.mockResolvedValue(attachment({ mime: "application/pdf" }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s for a day that hasn't arrived yet (Trip-local today)", async () => {
    attachmentFindUniqueMock.mockResolvedValue(attachment({ targetId: "2026-09-28" }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s for a hidden entry's photo", async () => {
    journalEntries(entry({ hiddenFromShares: true }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s for a JOURNAL attachment that is no entry's photo", async () => {
    journalEntries(entry({ photoId: "another-photo" }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("404s when the photo's entry is on another trip or date", async () => {
    journalEntries(entry({ tripId: "other-trip" }), entry({ date: "2026-09-26" }));
    const res = await callGET();
    expect(res.status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("serves the photo when every check passes", async () => {
    const res = await callGET();
    expect(res.status).toBe(302);
    expect(serveAttachmentMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: ATTACHMENT_ID, storageKey: "trips/trip-1/photo.jpg" }),
      { cdnCache: true },
    );
  });

  it("serves the small copy as WebP on ?size=sm when there is one", async () => {
    await callGET("?size=sm");
    expect(serveAttachmentMock).toHaveBeenCalledWith(
      expect.objectContaining({ storageKey: "trips/trip-1/photo.jpg-sm", mime: "image/webp" }),
      { cdnCache: true },
    );
  });

  it("serves the original on ?size=sm when there is no small copy", async () => {
    attachmentFindUniqueMock.mockResolvedValue(attachment({ smallKey: null }));
    await callGET("?size=sm");
    expect(serveAttachmentMock).toHaveBeenCalledWith(
      expect.objectContaining({ storageKey: "trips/trip-1/photo.jpg", mime: "image/jpeg" }),
      { cdnCache: true },
    );
  });

  it("serves the original without ?size=sm even when a small copy exists", async () => {
    await callGET();
    expect(serveAttachmentMock).toHaveBeenCalledWith(
      expect.objectContaining({ storageKey: "trips/trip-1/photo.jpg" }),
      { cdnCache: true },
    );
  });

  it("still 404s on ?size=sm for a hidden entry, a revoked link and an un-arrived day", async () => {
    journalEntries(entry({ hiddenFromShares: true }));
    expect((await callGET("?size=sm")).status).toBe(404);
    journalEntries(entry());
    shareFindFirstMock.mockResolvedValue(null);
    expect((await callGET("?size=sm")).status).toBe(404);
    shareFindFirstMock.mockResolvedValue(shareLink());
    attachmentFindUniqueMock.mockResolvedValue(attachment({ targetId: "2026-09-28" }));
    expect((await callGET("?size=sm")).status).toBe(404);
    expect(serveAttachmentMock).not.toHaveBeenCalled();
  });

  it("every 404 carries Cache-Control: no-store", async () => {
    shareFindFirstMock.mockResolvedValue(null);
    const res = await callGET();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  describe("Snack photos", () => {
    const snackAttachment = (over: Partial<Record<string, unknown>> = {}) =>
      attachment({ targetType: "SNACK", targetId: "snack-1", storageKey: "trips/trip-1/snack.jpg", smallKey: "trips/trip-1/snack.jpg-sm", ...over });

    beforeEach(() => {
      attachmentFindUniqueMock.mockResolvedValue(snackAttachment());
      shareShowsSnackPhotoMock.mockResolvedValue(true);
    });

    it("serves a visible Snack's current photo, checking only that Snack", async () => {
      const res = await callGET();
      expect(res.status).toBe(302);
      expect(shareShowsSnackPhotoMock).toHaveBeenCalledWith(TRIP_ID, ATTACHMENT_ID, "snack-1");
      expect(serveAttachmentMock).toHaveBeenCalledWith(
        expect.objectContaining({ id: ATTACHMENT_ID, storageKey: "trips/trip-1/snack.jpg" }),
        { cdnCache: true },
      );
      expect(loadJournalWindowMock).not.toHaveBeenCalled();
    });

    it("serves the small copy on ?size=sm", async () => {
      await callGET("?size=sm");
      expect(serveAttachmentMock).toHaveBeenCalledWith(
        expect.objectContaining({ storageKey: "trips/trip-1/snack.jpg-sm", mime: "image/webp" }),
        { cdnCache: true },
      );
    });

    it("404s when the Journal dial is off", async () => {
      shareFindFirstMock.mockResolvedValue(shareLink({ includeJournal: false }));
      const res = await callGET();
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(serveAttachmentMock).not.toHaveBeenCalled();
    });

    it("404s when the Snack is not shown on the Share page", async () => {
      shareShowsSnackPhotoMock.mockResolvedValue(false);
      const res = await callGET();
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(serveAttachmentMock).not.toHaveBeenCalled();
    });

    it("404s for an older, replaced photo of a Snack", async () => {
      shareShowsSnackPhotoMock.mockResolvedValue(false);
      const res = await callGET();
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(serveAttachmentMock).not.toHaveBeenCalled();
    });

    it("404s for another trip's Snack photo", async () => {
      attachmentFindUniqueMock.mockResolvedValue(snackAttachment({ tripId: "other-trip" }));
      const res = await callGET();
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(serveAttachmentMock).not.toHaveBeenCalled();
    });

    it("404s for a non-image Snack attachment", async () => {
      attachmentFindUniqueMock.mockResolvedValue(snackAttachment({ mime: "application/pdf" }));
      const res = await callGET();
      expect(res.status).toBe(404);
      expect(serveAttachmentMock).not.toHaveBeenCalled();
    });
  });
});

describe("Server-Timing", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const first = async () => {
    shareFindFirstMock.mockResolvedValue(null);
    vi.resetModules();
    const { GET: fresh } = await import("./route");
    return fresh(req(), { params: Promise.resolve({ token: TOKEN, attachmentId: ATTACHMENT_ID }) });
  };

  it("is on the first response on a preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const header = (await first()).headers.get("Server-Timing");
    expect(header).toContain("route-module");
    expect(header).toContain("handler-end");
  });

  it("is absent when cold marks are off", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("PERF_COLD", "");
    const res = await first();
    expect(res.headers.get("Server-Timing")).toBeNull();
  });
});
