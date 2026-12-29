import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

// ---------------------------------------------------------------------------
// Hoisted mocks
// ---------------------------------------------------------------------------

const {
  requireTripAccessMock,
  revalidateTripMock,
  notFoundMock,
  journalFindUniqueMock,
  journalUpdateMock,
  journalUpdateManyMock,
  attachmentDeleteMock,
  scheduleBlobDeletionMock,
  recordActivityMock,
  tripFindUniqueMock,
  todayISOInZoneMock,
  currentTripTimezoneMock,
} = vi.hoisted(() => ({
  requireTripAccessMock: vi.fn().mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "member" },
  }),
  revalidateTripMock: vi.fn(),
  notFoundMock: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  journalFindUniqueMock: vi.fn(),
  journalUpdateMock: vi.fn().mockResolvedValue({}),
  journalUpdateManyMock: vi.fn().mockResolvedValue({ count: 1 }),
  attachmentDeleteMock: vi.fn().mockResolvedValue({}),
  scheduleBlobDeletionMock: vi.fn().mockResolvedValue(undefined),
  recordActivityMock: vi.fn().mockResolvedValue(undefined),
  tripFindUniqueMock: vi.fn(),
  todayISOInZoneMock: vi.fn(),
  currentTripTimezoneMock: vi.fn().mockReturnValue("UTC"),
}));

vi.mock("@/lib/guards", () => ({ requireTripAccess: requireTripAccessMock }));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: revalidateTripMock }));
vi.mock("next/navigation", () => ({ notFound: notFoundMock }));
vi.mock("@/lib/blob-retention", () => ({ scheduleBlobDeletion: scheduleBlobDeletionMock }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: recordActivityMock }));
vi.mock("@/lib/tz", () => ({
  todayISOInZone: todayISOInZoneMock,
  currentTripTimezone: currentTripTimezoneMock,
}));
vi.mock("@/lib/db", () => ({
  db: {
    journalEntry: {
      findUnique: journalFindUniqueMock,
      update: journalUpdateMock,
      updateMany: journalUpdateManyMock,
    },
    attachment: {
      delete: attachmentDeleteMock,
    },
    trip: {
      findUnique: tripFindUniqueMock,
    },
  },
}));

import * as journalActions from "./journal";
import { saveJournalEntry, deleteJournalEntry, setJournalShareHidden } from "./journal";
import { JOURNAL_NOTE_MAX } from "@/lib/journal-window";

const TRIP_ID = "trip-1";
const DATE = "2026-07-15";
const TODAY = "2026-07-15";
const PHOTO = { id: "photo-1", filename: "day.png", storageKey: "trips/trip-1/photo-1-day.png" };
const WHERE_MINE = { tripId_date_authorId: { tripId: TRIP_ID, date: DATE, authorId: "user-1" } };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mockTrip(overrides: Partial<{ startDate: string | null; endDate: string | null }> = {}) {
  tripFindUniqueMock.mockResolvedValue({
    startDate: "2026-07-01",
    endDate: "2026-07-31",
    stops: [],
    ...overrides,
  });
}

beforeEach(() => {
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "member" },
  });
  journalFindUniqueMock.mockResolvedValue({ body: "", photo: PHOTO });
  journalUpdateMock.mockResolvedValue({});
  journalUpdateManyMock.mockResolvedValue({ count: 1 });
  attachmentDeleteMock.mockResolvedValue({});
  scheduleBlobDeletionMock.mockResolvedValue(undefined);
  recordActivityMock.mockResolvedValue(undefined);
  todayISOInZoneMock.mockReturnValue(TODAY);
  currentTripTimezoneMock.mockReturnValue("UTC");
  mockTrip();
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// saveJournalEntry
// ---------------------------------------------------------------------------

describe("saveJournalEntry", () => {
  it("is access-checked — calls requireTripAccess with tripId", async () => {
    await saveJournalEntry(TRIP_ID, DATE, "Hello world");
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, journalUpdateMock);
  });

  it("updates the caller's own entry by (tripId, date, authorId)", async () => {
    await saveJournalEntry(TRIP_ID, DATE, "A wonderful day in Paris.");
    expect(journalFindUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ where: WHERE_MINE }));
    expect(journalUpdateMock).toHaveBeenCalledWith({
      where: WHERE_MINE,
      data: { body: "A wonderful day in Paris." },
    });
  });

  it("ARCH-DAT-6: two Travellers captioning the same day each update only their own entry", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      membership: { role: "member" },
    });
    await saveJournalEntry(TRIP_ID, DATE, "Cam's account of the day");
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-2" },
      membership: { role: "member" },
    });
    await saveJournalEntry(TRIP_ID, DATE, "Alex's account of the day");

    expect(journalUpdateMock.mock.calls.map((c) => c[0].where)).toEqual([
      { tripId_date_authorId: { tripId: TRIP_ID, date: DATE, authorId: "user-1" } },
      { tripId_date_authorId: { tripId: TRIP_ID, date: DATE, authorId: "user-2" } },
    ]);
  });

  it("refuses a caption with no entry: the photo comes first (ADR 0081)", async () => {
    journalFindUniqueMock.mockResolvedValue(null);
    const result = await saveJournalEntry(TRIP_ID, DATE, "Words only");
    expect(result).toEqual({
      success: false,
      errors: { _: ["Add your photo first."] },
      code: "JOURNAL_NO_PHOTO",
    });
    expect(journalUpdateMock).not.toHaveBeenCalled();
  });

  it("returns { success: true } on successful save", async () => {
    const result = await saveJournalEntry(TRIP_ID, DATE, "Great day!");
    expect(result).toEqual({ success: true });
  });

  it("revalidates the trip's journal scope", async () => {
    await saveJournalEntry(TRIP_ID, DATE, "Some entry");
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal");
  });

  it("returns validation errors for invalid date format", async () => {
    const result = await saveJournalEntry(TRIP_ID, "15-07-2026", "Some entry");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.date).toBeDefined();
      expect(result.errors.date.length).toBeGreaterThan(0);
    }
    expect(journalUpdateMock).not.toHaveBeenCalled();
  });

  it("is access-checked — throws when user is not a trip member", async () => {
    requireTripAccessMock.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(saveJournalEntry(TRIP_ID, DATE, "Entry")).rejects.toThrow(
      "NOT_FOUND",
    );
    expect(journalUpdateMock).not.toHaveBeenCalled();
  });

  it("trims the body before saving", async () => {
    await saveJournalEntry(TRIP_ID, DATE, "  Trimmed content  ");
    expect(journalUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { body: "Trimmed content" } }),
    );
  });

  // -------------------------------------------------------------------------
  // Window (spec K / ADR 0058)
  // -------------------------------------------------------------------------

  describe("the writability window", () => {
    it("refuses a date that hasn't arrived yet (future relative to the Trip's local today)", async () => {
      todayISOInZoneMock.mockReturnValue("2026-07-15");
      const result = await saveJournalEntry(TRIP_ID, "2026-07-20", "Too soon");
      expect(result.success).toBe(false);
      expect(journalUpdateMock).not.toHaveBeenCalled();
    });

    it("refuses a date-less Trip entirely", async () => {
      mockTrip({ startDate: null, endDate: null });
      const result = await saveJournalEntry(TRIP_ID, DATE, "No dates yet");
      expect(result.success).toBe(false);
      expect(journalUpdateMock).not.toHaveBeenCalled();
    });

    it("stays open after the Trip has ended", async () => {
      mockTrip({ startDate: "2026-07-01", endDate: "2026-07-10" });
      todayISOInZoneMock.mockReturnValue("2026-09-01");
      const result = await saveJournalEntry(TRIP_ID, "2026-07-05", "Catching up on a missed day");
      expect(result.success).toBe(true);
      expect(journalUpdateMock).toHaveBeenCalled();
    });

    it("accepts a trip-local 'today' one calendar day ahead of UTC (far-east zone) — window uses the trip's zone, not raw UTC", async () => {
      // The trip is currently at a far-east stop whose calendar has already
      // turned over to 2026-07-16 while UTC would still say 2026-07-15.
      // currentTripTimezone → the far-east zone; todayISOInZone → the day
      // AFTER the UTC date when called with it. The window must follow the
      // trip's own zone exactly as the Home page's
      // `todayISOInZone(currentTripTimezone(...))` does, not re-derive
      // "today" from the wall clock or from UTC.
      currentTripTimezoneMock.mockReturnValue("Pacific/Auckland");
      todayISOInZoneMock.mockImplementation((tz: string) =>
        tz === "Pacific/Auckland" ? "2026-07-16" : "2026-07-15",
      );
      mockTrip({ startDate: "2026-07-01", endDate: "2026-07-31" });

      const accepted = await saveJournalEntry(
        TRIP_ID,
        "2026-07-16",
        "Already tomorrow in Auckland",
      );
      expect(accepted.success).toBe(true);
      expect(todayISOInZoneMock).toHaveBeenCalledWith("Pacific/Auckland");

      journalUpdateMock.mockClear();
      const refused = await saveJournalEntry(
        TRIP_ID,
        "2026-07-17",
        "Still ahead even in Auckland",
      );
      expect(refused.success).toBe(false);
      expect(journalUpdateMock).not.toHaveBeenCalled();
    });

    it("loads the dated stops to compute the trip's current timezone", async () => {
      await saveJournalEntry(TRIP_ID, DATE, "Entry");
      expect(tripFindUniqueMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: TRIP_ID } }),
      );
    });
  });

  // -------------------------------------------------------------------------
  // Length (spec K)
  // -------------------------------------------------------------------------

  describe("the length rule", () => {
    it(`refuses ${JOURNAL_NOTE_MAX + 1} new chars`, async () => {
      const result = await saveJournalEntry(TRIP_ID, DATE, "x".repeat(JOURNAL_NOTE_MAX + 1));
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors.body).toEqual(["Journal entry must be 1500 characters or fewer"]);
      }
      expect(journalUpdateMock).not.toHaveBeenCalled();
    });

    it(`accepts exactly ${JOURNAL_NOTE_MAX} new chars`, async () => {
      const result = await saveJournalEntry(TRIP_ID, DATE, "x".repeat(JOURNAL_NOTE_MAX));
      expect(result.success).toBe(true);
      expect(journalUpdateMock).toHaveBeenCalled();
    });

    it("saves a caption of exactly 1500 characters", async () => {
      journalFindUniqueMock.mockResolvedValue({ body: "Market at dusk" });
      const body = "a".repeat(1500);
      const result = await saveJournalEntry(TRIP_ID, DATE, body);
      expect(result.success).toBe(true);
      expect(journalUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: { body } }),
      );
    });

    it("accepts an existing 1900-char entry saved unchanged", async () => {
      const legacy = "y".repeat(1900);
      journalFindUniqueMock.mockResolvedValue({ body: legacy });
      const result = await saveJournalEntry(TRIP_ID, DATE, legacy);
      expect(result.success).toBe(true);
      expect(journalUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: { body: legacy } }),
      );
    });

    it("refuses an existing 1900-char entry edited but still over the cap", async () => {
      const legacy = "y".repeat(1900);
      const edited = legacy.slice(0, -1) + "z";
      journalFindUniqueMock.mockResolvedValue({ body: legacy });
      const result = await saveJournalEntry(TRIP_ID, DATE, edited);
      expect(result.success).toBe(false);
      expect(journalUpdateMock).not.toHaveBeenCalled();
    });

    it("accepts an existing 1900-char entry shortened under the cap", async () => {
      const legacy = "y".repeat(1900);
      const shortened = "z".repeat(200);
      journalFindUniqueMock.mockResolvedValue({ body: legacy });
      const result = await saveJournalEntry(TRIP_ID, DATE, shortened);
      expect(result.success).toBe(true);
      expect(journalUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: { body: shortened } }),
      );
    });
  });

  // -------------------------------------------------------------------------
  // Empty body clears the caption, never the entry (ADR 0081)
  // -------------------------------------------------------------------------

  describe("an empty body", () => {
    it("clears the caption and keeps the entry", async () => {
      journalFindUniqueMock.mockResolvedValue({ body: "Old caption" });
      const result = await saveJournalEntry(TRIP_ID, DATE, "   ");
      expect(journalUpdateMock).toHaveBeenCalledWith({ where: WHERE_MINE, data: { body: "" } });
      expect(attachmentDeleteMock).not.toHaveBeenCalled();
      expect(result).toEqual({ success: true });
    });

    it("with no entry is refused like any caption", async () => {
      journalFindUniqueMock.mockResolvedValue(null);
      const result = await saveJournalEntry(TRIP_ID, DATE, "");
      expect(result).toMatchObject({ success: false, code: "JOURNAL_NO_PHOTO" });
      expect(journalUpdateMock).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // opts.hiddenFromShares
  // -------------------------------------------------------------------------

  describe("opts.hiddenFromShares", () => {
    it("is passed through to the update when provided", async () => {
      await saveJournalEntry(TRIP_ID, DATE, "Entry", { hiddenFromShares: true });
      expect(journalUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({ data: { body: "Entry", hiddenFromShares: true } }),
      );
    });

    it("is omitted from the update when not provided, leaving the entry's hiddenFromShares untouched", async () => {
      await saveJournalEntry(TRIP_ID, DATE, "Entry");
      expect(journalUpdateMock.mock.calls[0][0].data).not.toHaveProperty("hiddenFromShares");
    });
  });
});

// ---------------------------------------------------------------------------
// deleteJournalEntry
// ---------------------------------------------------------------------------

describe("deleteJournalEntry", () => {
  it("is access-checked — calls requireTripAccess with tripId", async () => {
    await deleteJournalEntry(TRIP_ID, DATE);
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, attachmentDeleteMock);
  });

  it("deletes the entry's photo (the entry cascades) and schedules its blob", async () => {
    await deleteJournalEntry(TRIP_ID, DATE);
    expect(scheduleBlobDeletionMock).toHaveBeenCalledWith([PHOTO.storageKey]);
    expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: PHOTO.id } });
  });

  it("records the same activity deleteAttachment does", async () => {
    await deleteJournalEntry(TRIP_ID, DATE);
    expect(recordActivityMock).toHaveBeenCalledWith({
      tripId: TRIP_ID,
      verb: "DELETED",
      entityType: "ATTACHMENT",
      entityId: PHOTO.id,
      entityLabel: PHOTO.filename,
      changes: { excerpt: PHOTO.filename },
      surpriseOf: null,
    });
  });

  it("ARCH-DAT-6: looks up only the caller's own entry", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-2" },
      membership: { role: "member" },
    });
    await deleteJournalEntry(TRIP_ID, DATE);
    expect(journalFindUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tripId_date_authorId: { tripId: TRIP_ID, date: DATE, authorId: "user-2" } },
      }),
    );
  });

  it("does nothing when the caller has no entry", async () => {
    journalFindUniqueMock.mockResolvedValue(null);
    const result = await deleteJournalEntry(TRIP_ID, DATE);
    expect(result).toEqual({ success: true });
    expect(attachmentDeleteMock).not.toHaveBeenCalled();
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("returns { success: true } after deletion", async () => {
    const result = await deleteJournalEntry(TRIP_ID, DATE);
    expect(result).toEqual({ success: true });
  });

  it("revalidates the trip's journal scope", async () => {
    await deleteJournalEntry(TRIP_ID, DATE);
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal");
  });

  it("is access-checked — throws when user is not a trip member", async () => {
    requireTripAccessMock.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(deleteJournalEntry(TRIP_ID, DATE)).rejects.toThrow("NOT_FOUND");
    expect(attachmentDeleteMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// setJournalShareHidden
// ---------------------------------------------------------------------------

describe("setJournalShareHidden", () => {
  it("is access-checked — calls requireTripAccess with tripId", async () => {
    await setJournalShareHidden(TRIP_ID, DATE, true);
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, journalUpdateManyMock);
  });

  it("updates the caller's own entry", async () => {
    await setJournalShareHidden(TRIP_ID, DATE, true);
    expect(journalUpdateManyMock).toHaveBeenCalledWith({
      where: { tripId: TRIP_ID, date: DATE, authorId: "user-1" },
      data: { hiddenFromShares: true },
    });
  });

  it("can clear the switch back to false", async () => {
    await setJournalShareHidden(TRIP_ID, DATE, false);
    expect(journalUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { hiddenFromShares: false } }),
    );
  });

  it("refuses with no entry: the photo comes first (ADR 0081)", async () => {
    journalUpdateManyMock.mockResolvedValue({ count: 0 });
    const result = await setJournalShareHidden(TRIP_ID, DATE, true);
    expect(result).toMatchObject({ success: false, code: "JOURNAL_NO_PHOTO" });
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });

  it("revalidates the trip's journal scope", async () => {
    await setJournalShareHidden(TRIP_ID, DATE, true);
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal");
  });

  it("is access-checked — throws when user is not a trip member", async () => {
    requireTripAccessMock.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(setJournalShareHidden(TRIP_ID, DATE, true)).rejects.toThrow("NOT_FOUND");
    expect(journalUpdateManyMock).not.toHaveBeenCalled();
  });

  // Final review #10: date shape and the writability window are checked
  // exactly like saveJournalEntry.
  it("refuses a malformed date without writing", async () => {
    const result = await setJournalShareHidden(TRIP_ID, "not-a-date", true);
    expect(result.success).toBe(false);
    expect(journalUpdateManyMock).not.toHaveBeenCalled();
  });

  it("refuses a day that hasn't arrived yet without writing", async () => {
    const result = await setJournalShareHidden(TRIP_ID, "2026-07-20", true);
    expect(result.success).toBe(false);
    expect(journalUpdateManyMock).not.toHaveBeenCalled();
  });

  it("refuses a date outside the Trip without writing", async () => {
    const result = await setJournalShareHidden(TRIP_ID, "2026-06-01", true);
    expect(result.success).toBe(false);
    expect(journalUpdateManyMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// loadJournalWindow — moved OFF this module (fix round 2, security)
// ---------------------------------------------------------------------------
//
// Every export of a "use server" module (this file has that directive at
// its top) becomes a callable Server Action, whether or not any client code
// imports it. loadJournalWindow performed no access check of its own — it
// trusted already-access-checked callers (saveJournalEntry above,
// server/actions/attachments.ts uploadAttachment, the Journal page) — so
// leaving it exported here would have let a client read any trip's
// start/end dates and reference timezone by id, no membership required. It
// now lives in lib/journal-window-loader.ts, a plain module with no
// "use server" directive, unreachable from the client at all.
describe("loadJournalWindow is NOT exported from this 'use server' module", () => {
  it("guards against it coming back as a Server Action", () => {
    expect((journalActions as Record<string, unknown>).loadJournalWindow).toBeUndefined();
  });
});
