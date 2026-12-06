import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

/**
 * Tests for attachments server actions.
 * Mocks: lib/db, lib/guards, lib/storage, lib/revalidate, next/navigation
 */

// ---------------------------------------------------------------------------
// Hoisted mocks
// ---------------------------------------------------------------------------

const {
  requireTripAccessMock,
  requireRowAccessMock,
  requireGlobeAccessMock,
  revalidateTripMock,
  revalidateGlobeMock,
  notFoundMock,
  attachmentFindUniqueMock,
  attachmentFindFirstMock,
  attachmentCreateMock,
  attachmentUpdateMock,
  attachmentDeleteMock,
  attachmentFindManyMock,
  attachmentDeleteManyMock,
  snackFindFirstMock,
  itemFindFirstMock,
  storageSaveMock,
  storageDeleteMock,
  storageCopyMock,
  scheduleBlobDeletionMock,
  transactionMock,
  recordActivityMock,
  reportErrorMock,
  loadJournalWindowMock,
  checkQuotaMock,
  journalFindUniqueMock,
  journalCreateMock,
  journalUpdateMock,
  activityUpdateManyMock,
} = vi.hoisted(() => {
  const attachmentDeleteMock = vi.fn();
  const attachmentDeleteManyMock = vi.fn();
  const attachmentUpdateMock = vi.fn();
  const activityUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const journalUpdateMock = vi.fn();
  // db.$transaction(cb) — invokes cb with a fake tx whose attachment.delete
  // is the SAME mock as the top-level one, so existing assertions on
  // attachmentDeleteMock keep working whether a call goes through db.* or
  // tx.* (I3, fix round 1: uploadAttachment's cleanup now runs inside a
  // transaction so the row-delete and the blob schedule commit atomically).
  const transactionMock = vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      attachment: { delete: attachmentDeleteMock, deleteMany: attachmentDeleteManyMock, update: attachmentUpdateMock },
      journalEntry: { update: journalUpdateMock },
      activity: { updateMany: activityUpdateManyMock },
    };
    return cb(tx);
  });
  return {
    requireTripAccessMock: vi.fn().mockResolvedValue({
      user: { id: "user-1" },
      membership: { role: "member" },
    }),
    // ARCH-TEN-9: uploadAttachment's STOP/ITEM/TRANSPORT/ACCOMMODATION target
    // check. Default: the target belongs to the same Trip uploadAttachment's
    // own requireTripAccess already validated (tests override via
    // mockResolvedValueOnce/mockRejectedValueOnce for the cross-trip and
    // Surprise cases).
    requireRowAccessMock: vi.fn(async (_kind: string, id: string) => ({
      row: { id, tripId: "trip-1" },
      user: { id: "user-1" },
      membership: { role: "member" },
      surpriseOf: null,
    })),
    requireGlobeAccessMock: vi.fn().mockResolvedValue({
      user: { id: "u1" },
      globe: { id: "g1" },
    }),
    revalidateTripMock: vi.fn(),
    revalidateGlobeMock: vi.fn(),
    notFoundMock: vi.fn(() => {
      throw new Error("NOT_FOUND");
    }),
    attachmentFindUniqueMock: vi.fn(),
    attachmentFindFirstMock: vi.fn().mockResolvedValue(null),
    attachmentCreateMock: vi.fn(),
    attachmentUpdateMock,
    attachmentDeleteMock,
    attachmentDeleteManyMock,
    attachmentFindManyMock: vi.fn().mockResolvedValue([]),
    snackFindFirstMock: vi.fn(),
    itemFindFirstMock: vi.fn(),
    storageSaveMock: vi.fn(),
    storageDeleteMock: vi.fn(),
    storageCopyMock: vi.fn(),
    scheduleBlobDeletionMock: vi.fn().mockResolvedValue(undefined),
    transactionMock,
    recordActivityMock: vi.fn().mockResolvedValue(undefined),
    reportErrorMock: vi.fn().mockResolvedValue(undefined),
    // Default window: wide open, "today" mid-trip — individual tests narrow
    // it to exercise the refusal path.
    loadJournalWindowMock: vi.fn().mockResolvedValue({
      startDate: "2026-07-01",
      endDate: "2026-07-31",
      today: "2026-07-15",
    }),
    checkQuotaMock: vi.fn().mockResolvedValue({ ok: true }),
    journalFindUniqueMock: vi.fn().mockResolvedValue(null),
    journalCreateMock: vi.fn(),
    journalUpdateMock,
    activityUpdateManyMock,
  };
});

vi.mock("@/lib/guards", () => ({ requireTripAccess: requireTripAccessMock, requireRowAccess: requireRowAccessMock }));
vi.mock("@/lib/globe", () => ({ requireGlobeAccess: requireGlobeAccessMock }));
vi.mock("@/lib/blob-retention", () => ({ scheduleBlobDeletion: scheduleBlobDeletionMock }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: recordActivityMock }));
const requireOutsideSurpriseMock = vi.hoisted(() => vi.fn().mockResolvedValue(null));
vi.mock("@/lib/surprise-guard", () => ({
  requireOutsideSurprise: requireOutsideSurpriseMock,
  surpriseRootFor: vi.fn().mockResolvedValue(null),
  surpriseRootForEntity: vi.fn().mockResolvedValue(null),
}));
// loadJournalWindow is lib/journal-window-loader.ts's DB-backed helper for
// computing the Trip's Journal writability window (spec K) — moved off
// server/actions/journal.ts (fix round 2, security: it did no access check
// of its own, so exporting it from a "use server" module exposed it as a
// client-callable Server Action). canWriteJournal itself is a pure function
// from lib/journal-window and is left real.
vi.mock("@/lib/journal-window-loader", () => ({ loadJournalWindow: loadJournalWindowMock }));
// ARCH-OBS-1: the storage-write catch reports to the error sink. Mocked
// entirely here — reportError's own behaviour is lib/error-sink.test.ts's job.
vi.mock("@/lib/error-sink", () => ({ reportError: reportErrorMock }));
vi.mock("@/lib/storage-quota", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage-quota")>()),
  checkQuota: checkQuotaMock,
}));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: revalidateTripMock, revalidateGlobe: revalidateGlobeMock }));
vi.mock("next/navigation", () => ({ notFound: notFoundMock }));
vi.mock("@/lib/db", () => ({
  db: {
    attachment: {
      findUnique: attachmentFindUniqueMock,
      findFirst: attachmentFindFirstMock,
      create: attachmentCreateMock,
      update: attachmentUpdateMock,
      delete: attachmentDeleteMock,
      deleteMany: attachmentDeleteManyMock,
      findMany: attachmentFindManyMock,
    },
    snack: { findFirst: snackFindFirstMock },
    item: { findFirst: itemFindFirstMock },
    journalEntry: { findUnique: journalFindUniqueMock, create: journalCreateMock, update: journalUpdateMock },
    activity: { updateMany: activityUpdateManyMock },
    $transaction: transactionMock,
  },
}));
vi.mock("@/lib/storage", async (importOriginal) => {
  // Keep pure helpers (generateKey, validateUpload, sanitiseFilename) real;
  // mock getStorage() to return controlled save/delete/read spies.
  const real = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...real,
    getStorage: vi.fn(() => ({
      save: storageSaveMock,
      delete: storageDeleteMock,
      copy: storageCopyMock,
      read: vi.fn().mockResolvedValue(null),
    })),
  };
});

import * as attachmentsActions from "./attachments";
import { uploadAttachment, deleteAttachment, setAttachmentTitle, moveAttachment, fileAttachment } from "./attachments";

const TRIP_ID = "trip-1";
const ATTACHMENT_ID = "attach-1";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeFormData(overrides: Record<string, string | File> = {}): FormData {
  const fd = new FormData();
  const defaults: Record<string, string | File> = {
    tripId: TRIP_ID,
    targetType: "TRIP",
    file: new File(["hello"], "test.pdf", { type: "application/pdf" }),
  };
  const merged = { ...defaults, ...overrides };
  for (const [k, v] of Object.entries(merged)) {
    fd.set(k, v);
  }
  return fd;
}

function makeAttachmentRow(overrides: Partial<{
  id: string;
  tripId: string;
  storageKey: string | null;
  filename: string;
  mime: string;
  size: number;
  url: string;
  targetType: string;
  targetId: string | null;
  uploadedById: string;
  createdAt: Date;
}> = {}) {
  return {
    id: ATTACHMENT_ID,
    tripId: TRIP_ID,
    storageKey: "trips/trip-1/attach-1-test.pdf",
    filename: "test.pdf",
    mime: "application/pdf",
    size: 1024,
    url: `/api/attachments/${ATTACHMENT_ID}`,
    targetType: "TRIP",
    targetId: null,
    uploadedById: "user-1",
    createdAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "member" },
  });
  attachmentCreateMock.mockResolvedValue({ id: ATTACHMENT_ID });
  attachmentUpdateMock.mockResolvedValue({});
  attachmentDeleteMock.mockResolvedValue({});
  attachmentDeleteManyMock.mockResolvedValue({ count: 0 });
  attachmentFindManyMock.mockResolvedValue([]);
  snackFindFirstMock.mockResolvedValue({ id: "snack-1" });
  attachmentFindFirstMock.mockResolvedValue(null);
  journalFindUniqueMock.mockResolvedValue(null);
  journalCreateMock.mockResolvedValue({});
  journalUpdateMock.mockResolvedValue({});
  storageSaveMock.mockResolvedValue(undefined);
  storageDeleteMock.mockResolvedValue(undefined);
  storageCopyMock.mockResolvedValue(undefined);
  requireOutsideSurpriseMock.mockResolvedValue(null);
  loadJournalWindowMock.mockResolvedValue({
    startDate: "2026-07-01",
    endDate: "2026-07-31",
    today: "2026-07-15",
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// uploadAttachment
// ---------------------------------------------------------------------------

describe("uploadAttachment", () => {
  it("calls requireTripAccess with the tripId", async () => {
    await uploadAttachment(makeFormData());
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, attachmentCreateMock);
  });

  it("creates an attachment row in the db", async () => {
    await uploadAttachment(makeFormData());
    expect(attachmentCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tripId: TRIP_ID,
          uploadedById: "user-1",
          mime: "application/pdf",
          filename: "test.pdf",
        }),
      }),
    );
  });

  it("calls storage.save with the generated key", async () => {
    await uploadAttachment(makeFormData());
    expect(storageSaveMock).toHaveBeenCalled();
    const [key, , mime] = storageSaveMock.mock.calls[0] as [string, Buffer, string];
    expect(key).toMatch(/^trips\/trip-1\//);
    expect(mime).toBe("application/pdf");
  });

  it("updates the row with the public url and storageKey", async () => {
    await uploadAttachment(makeFormData());
    expect(attachmentUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: ATTACHMENT_ID },
        data: expect.objectContaining({
          url: `/api/attachments/${ATTACHMENT_ID}`,
          storageKey: expect.stringContaining("trips/trip-1/"),
        }),
      }),
    );
  });

  it("returns { success: true, id } on success", async () => {
    const result = await uploadAttachment(makeFormData());
    expect(result).toEqual({ success: true, id: ATTACHMENT_ID });
  });

  it("revalidates the trip's journal scope", async () => {
    await uploadAttachment(makeFormData());
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal");
  });

  it("rejects an oversize file without saving", async () => {
    const bigFile = new File(
      [new ArrayBuffer(11 * 1024 * 1024)],
      "big.png",
      { type: "image/png" },
    );
    const fd = makeFormData({ file: bigFile });
    const result = await uploadAttachment(fd);
    expect(result.success).toBe(false);
    expect(storageSaveMock).not.toHaveBeenCalled();
    expect(attachmentCreateMock).not.toHaveBeenCalled();
  });

  it("rejects a disallowed MIME type without saving", async () => {
    const zipFile = new File(["zip"], "archive.zip", { type: "application/zip" });
    const fd = makeFormData({ file: zipFile });
    const result = await uploadAttachment(fd);
    expect(result.success).toBe(false);
    expect(storageSaveMock).not.toHaveBeenCalled();
    expect(attachmentCreateMock).not.toHaveBeenCalled();
  });

  it("returns an error when no file is provided", async () => {
    const fd = new FormData();
    fd.set("tripId", TRIP_ID);
    fd.set("targetType", "TRIP");
    const result = await uploadAttachment(fd);
    expect(result.success).toBe(false);
  });

  it("returns an error for an invalid targetType", async () => {
    const fd = makeFormData({ targetType: "BOGUS" });
    const result = await uploadAttachment(fd);
    expect(result.success).toBe(false);
    // Should not hit the db
    expect(attachmentCreateMock).not.toHaveBeenCalled();
  });

  it("is access-checked — throws when user is not a trip member", async () => {
    requireTripAccessMock.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(uploadAttachment(makeFormData())).rejects.toThrow("NOT_FOUND");
    expect(storageSaveMock).not.toHaveBeenCalled();
  });

  it("passes targetId to the db when provided", async () => {
    const fd = makeFormData({ targetType: "STOP", targetId: "stop-99" });
    await uploadAttachment(fd);
    expect(attachmentCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ targetId: "stop-99" }),
      }),
    );
  });

  it("logs a CREATED attachment activity", async () => {
    const fd = makeFormData({ file: new File(["hello"], "boarding.pdf", { type: "application/pdf" }) });
    await uploadAttachment(fd);
    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: TRIP_ID,
        verb: "CREATED",
        entityType: "ATTACHMENT",
        changes: { excerpt: "boarding.pdf" },
      }),
    );
  });

  it("stores a trimmed title on the trip attachment row", async () => {
    await uploadAttachment(makeFormData({ title: "  Louvre tickets  " }));
    expect(attachmentCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ title: "Louvre tickets", filename: "test.pdf" }),
      }),
    );
  });

  it("stores a title on a globe attachment row", async () => {
    requireGlobeAccessMock.mockResolvedValue({ user: { id: "u1" }, globe: { id: "g1" } });
    attachmentCreateMock.mockResolvedValue({ id: "at1", globeId: "g1" });
    const fd = new FormData();
    fd.set("globeId", "g1");
    fd.set("targetType", "MARKER");
    fd.set("targetId", "m1");
    fd.set("title", "Museum pass");
    fd.set("file", new File(["hello"], "tickets.pdf", { type: "application/pdf" }));
    await uploadAttachment(fd);
    expect(attachmentCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ title: "Museum pass" }) }),
    );
  });

  it("stores no title when the title is blank or whitespace", async () => {
    await uploadAttachment(makeFormData({ title: "   " }));
    expect(attachmentCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ title: null }) }),
    );
    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({ entityLabel: "test.pdf", changes: { excerpt: "test.pdf" } }),
    );
  });

  it("refuses a title over 120 characters and writes nothing", async () => {
    const result = await uploadAttachment(makeFormData({ title: "x".repeat(121) }));
    expect(result).toEqual({
      success: false,
      errors: { _: ["Title must be 120 characters or fewer."] },
    });
    expect(attachmentCreateMock).not.toHaveBeenCalled();
    expect(storageSaveMock).not.toHaveBeenCalled();
  });

  it("names the activity by the title when one is given", async () => {
    const fd = makeFormData({
      file: new File(["hello"], "boarding.pdf", { type: "application/pdf" }),
      title: "Flight to Rome",
    });
    await uploadAttachment(fd);
    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({ entityLabel: "Flight to Rome", changes: { excerpt: "Flight to Rome" } }),
    );
  });

  it("refuses an over-quota upload with the Trip message and writes nothing", async () => {
    checkQuotaMock.mockResolvedValueOnce({
      ok: false,
      error: "This Trip has used its 500 MB of file storage. Delete some files to add more.",
    });
    const result = await uploadAttachment(makeFormData());
    expect(result).toEqual({
      success: false,
      errors: { _: ["This Trip has used its 500 MB of file storage. Delete some files to add more."] },
    });
    expect(attachmentCreateMock).not.toHaveBeenCalled();
    expect(storageSaveMock).not.toHaveBeenCalled();
  });

  it("checks access before the quota and before reading the file", async () => {
    await uploadAttachment(makeFormData());
    expectAccessCheckedBeforeWrite(requireTripAccessMock, checkQuotaMock);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, storageSaveMock);
  });

  it("passes the global message through for a Globe upload", async () => {
    checkQuotaMock.mockResolvedValueOnce({
      ok: false,
      error: "Teepee's file storage is full. Cam has been told.",
    });
    const fd = new FormData();
    fd.set("globeId", "g1");
    fd.set("targetType", "MARKER");
    fd.set("targetId", "m1");
    fd.set("file", new File(["hello"], "tickets.pdf", { type: "application/pdf" }));
    const result = await uploadAttachment(fd);
    expect(result).toEqual({
      success: false,
      errors: { _: ["Teepee's file storage is full. Cam has been told."] },
    });
    expect(storageSaveMock).not.toHaveBeenCalled();
    expect(attachmentCreateMock).not.toHaveBeenCalled();
  });

  it("checks access before the quota for a Globe upload too", async () => {
    const fd = new FormData();
    fd.set("globeId", "g1");
    fd.set("targetType", "MARKER");
    fd.set("targetId", "m1");
    fd.set("file", new File(["hello"], "tickets.pdf", { type: "application/pdf" }));
    await uploadAttachment(fd);
    expectAccessCheckedBeforeWrite(requireGlobeAccessMock, checkQuotaMock);
  });

  it("uploads a globe-scoped attachment to a marker", async () => {
    requireGlobeAccessMock.mockResolvedValue({ user: { id: "u1" }, globe: { id: "g1" } });
    attachmentCreateMock.mockResolvedValue({ id: "at1", globeId: "g1" });
    // Build a FormData without tripId, with globeId instead
    const fd = new FormData();
    fd.set("globeId", "g1");
    fd.set("targetType", "MARKER");
    fd.set("targetId", "m1");
    fd.set("file", new File(["hello"], "tickets.pdf", { type: "application/pdf" }));
    const result = await uploadAttachment(fd);
    expect(result.success).toBe(true);
    expect(requireGlobeAccessMock).toHaveBeenCalled();
    expect(requireTripAccessMock).not.toHaveBeenCalled();
    // storage key is globe-scoped
    expect(storageSaveMock).toHaveBeenCalledWith(expect.stringMatching(/^globes\/g1\//), expect.anything(), expect.any(String));
  });

  describe("storage write failure", () => {
    it("trip path: deletes the placeholder row and reports failure", async () => {
      storageSaveMock.mockRejectedValueOnce(new Error("EROFS: read-only file system"));

      const result = await uploadAttachment(makeFormData());

      expect(result.success).toBe(false);
      if (result.success) return;
      expect(result.errors._![0]).toBe("Couldn't upload the file. Nothing was saved. Try again.");
      expect(attachmentDeleteMock).toHaveBeenCalledWith({
        where: { id: ATTACHMENT_ID },
      });
      // A partial write is scheduled for retention/sweep (ARCH-DAT-3) rather
      // than destroyed synchronously, keyed the same way the successful path
      // would have been — and inside the SAME db.$transaction as the row
      // delete (I3, fix round 1), so a crash between the two can't happen.
      expect(storageDeleteMock).not.toHaveBeenCalled();
      expect(transactionMock).toHaveBeenCalled();
      expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(
        [`trips/${TRIP_ID}/${ATTACHMENT_ID}-test.pdf`],
        expect.anything(),
      );
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
      expect(recordActivityMock).not.toHaveBeenCalled();
      expect(revalidateTripMock).not.toHaveBeenCalled();
      // ARCH-OBS-1
      expect(reportErrorMock).toHaveBeenCalledWith(expect.any(Error), {
        route: "server/actions/attachments.ts#uploadAttachment",
        source: "server",
      });
      // I2 (fix round 1): the report must not sit between the failed write
      // and the orphan-row cleanup — a full notifyAdmins round-trip (2.5s
      // per admin device, two DB queries) ahead of a delete-row cleanup
      // means a function that hits its time limit in that window leaves the
      // orphan Attachment row (the cleanup's entire purpose) behind
      // permanently. Cleanup must run, and complete, first.
      expect(attachmentDeleteMock.mock.invocationCallOrder[0]).toBeLessThan(
        reportErrorMock.mock.invocationCallOrder[0],
      );
      expect(scheduleBlobDeletionMock.mock.invocationCallOrder[0]).toBeLessThan(
        reportErrorMock.mock.invocationCallOrder[0],
      );
    });

    it("globe path: deletes the placeholder row and reports failure", async () => {
      storageSaveMock.mockRejectedValueOnce(new Error("EROFS: read-only file system"));

      const result = await uploadAttachment(makeFormData({ globeId: "g1" }));

      expect(result.success).toBe(false);
      expect(attachmentDeleteMock).toHaveBeenCalledWith({
        where: { id: ATTACHMENT_ID },
      });
      expect(storageDeleteMock).not.toHaveBeenCalled();
      expect(transactionMock).toHaveBeenCalled();
      expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(
        [`globes/g1/${ATTACHMENT_ID}-test.pdf`],
        expect.anything(),
      );
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
      expect(revalidateTripMock).not.toHaveBeenCalled();
      // ARCH-OBS-1
      expect(reportErrorMock).toHaveBeenCalledWith(expect.any(Error), {
        route: "server/actions/attachments.ts#uploadAttachment",
        source: "server",
      });
      // I2 (fix round 1) — see the trip-path test above for the reasoning.
      expect(attachmentDeleteMock.mock.invocationCallOrder[0]).toBeLessThan(
        reportErrorMock.mock.invocationCallOrder[0],
      );
      expect(scheduleBlobDeletionMock.mock.invocationCallOrder[0]).toBeLessThan(
        reportErrorMock.mock.invocationCallOrder[0],
      );
    });

    it("still succeeds when the write works (row-first order preserved)", async () => {
      const result = await uploadAttachment(makeFormData());

      expect(result.success).toBe(true);
      expect(attachmentDeleteMock).not.toHaveBeenCalled();
      // row created before blob written — the id feeds the storage key
      expect(attachmentCreateMock.mock.invocationCallOrder[0]).toBeLessThan(
        storageSaveMock.mock.invocationCallOrder[0],
      );
    });
  });

  // -------------------------------------------------------------------------
  // JOURNAL photos (spec K / ADR 0058, ADR 0081): window-checked, one entry
  // per author per date, and the entry is its photo. A second upload replaces
  // the entry's photo only with an explicit confirm.
  // -------------------------------------------------------------------------

  describe("JOURNAL uploads", () => {
    const ENTRY = {
      id: "entry-1",
      photo: { id: "old-attach", storageKey: "trips/trip-1/old-attach-yesterday.png" },
    };

    function makeJournalFormData(overrides: Record<string, string | File> = {}): FormData {
      return makeFormData({
        targetType: "JOURNAL",
        targetId: "2026-07-15",
        file: new File(["img"], "day.png", { type: "image/png" }),
        ...overrides,
      });
    }

    it("counts a valid small copy in the quota", async () => {
      const bytes = Buffer.alloc(64);
      bytes.write("RIFF", 0, "latin1");
      bytes.write("WEBP", 8, "latin1");
      const file = new File(["img"], "day.png", { type: "image/png" });
      await uploadAttachment(makeJournalFormData({ file, small: new File([bytes], "s.webp", { type: "image/webp" }) }));
      expect(checkQuotaMock).toHaveBeenCalledWith({ tripId: TRIP_ID, size: file.size + 64 });
    });

    it("creates the entry with the new photo and an empty caption", async () => {
      const result = await uploadAttachment(makeJournalFormData());
      expect(result).toEqual({ success: true, id: ATTACHMENT_ID });
      expect(journalFindUniqueMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tripId_date_authorId: { tripId: TRIP_ID, date: "2026-07-15", authorId: "user-1" } },
        }),
      );
      expect(journalCreateMock).toHaveBeenCalledWith({
        data: {
          tripId: TRIP_ID,
          date: "2026-07-15",
          body: "",
          authorId: "user-1",
          hiddenFromShares: false,
          photoId: ATTACHMENT_ID,
        },
      });
      expect(attachmentCreateMock.mock.invocationCallOrder[0]).toBeLessThan(
        journalCreateMock.mock.invocationCallOrder[0],
      );
    });

    it("checks for the caller's entry, not for a stray Journal attachment", async () => {
      attachmentFindFirstMock.mockResolvedValue({ id: "stray", storageKey: "k" });
      const result = await uploadAttachment(makeJournalFormData());
      expect(result.success).toBe(true);
      expect(attachmentFindFirstMock).not.toHaveBeenCalled();
    });

    it("refuses a second photo for the same author/date without replace", async () => {
      journalFindUniqueMock.mockResolvedValue(ENTRY);
      const result = await uploadAttachment(makeJournalFormData());
      expect(result).toEqual({
        success: false,
        errors: { _: ["You already have a photo for this day."] },
        code: "JOURNAL_PHOTO_EXISTS",
      });
      expect(attachmentCreateMock).not.toHaveBeenCalled();
      expect(attachmentDeleteMock).not.toHaveBeenCalled();
      expect(scheduleBlobDeletionMock).not.toHaveBeenCalled();
    });

    it("replace=1 repoints the entry to the new photo before deleting the old one, keeping the caption", async () => {
      journalFindUniqueMock.mockResolvedValue(ENTRY);
      const result = await uploadAttachment(makeJournalFormData({ replace: "1" }));
      expect(result.success).toBe(true);
      expect(journalUpdateMock).toHaveBeenCalledWith({
        where: { id: "entry-1" },
        data: { photoId: ATTACHMENT_ID },
      });
      expect(journalCreateMock).not.toHaveBeenCalled();
      expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(
        ["trips/trip-1/old-attach-yesterday.png"],
        expect.anything(),
      );
      expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: "old-attach" } });
      // The entry cascades from its photo: deleting the old photo before the
      // repoint would take the entry and its caption with it.
      expect(journalUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
        attachmentDeleteMock.mock.invocationCallOrder[0],
      );
      // Fix round 1: nothing old is touched until the new photo has fully
      // landed — new blob write, then new row update, THEN old-row delete.
      expect(storageSaveMock.mock.invocationCallOrder[0]).toBeLessThan(
        attachmentDeleteMock.mock.invocationCallOrder[0],
      );
      expect(attachmentUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(
        attachmentDeleteMock.mock.invocationCallOrder[0],
      );
    });

    it("fix round 1: does not delete the old photo (or schedule its blob) when the new blob write fails", async () => {
      journalFindUniqueMock.mockResolvedValue(ENTRY);
      storageSaveMock.mockRejectedValueOnce(new Error("EROFS: read-only file system"));

      const result = await uploadAttachment(makeJournalFormData({ replace: "1" }));

      expect(result.success).toBe(false);
      expect(journalUpdateMock).not.toHaveBeenCalled();
      expect(attachmentDeleteMock).not.toHaveBeenCalledWith({ where: { id: "old-attach" } });
      expect(scheduleBlobDeletionMock).not.toHaveBeenCalledWith(
        ["trips/trip-1/old-attach-yesterday.png"],
        expect.anything(),
      );
      // ...only the failed placeholder row's own cleanup ran.
      expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID } });
    });

    it("a double-tap that loses the unique key drops its own photo and reports JOURNAL_PHOTO_EXISTS", async () => {
      journalCreateMock.mockRejectedValueOnce(Object.assign(new Error("Unique constraint failed"), { code: "P2002" }));
      const result = await uploadAttachment(makeJournalFormData());
      expect(result).toEqual({
        success: false,
        errors: { _: ["You already have a photo for this day."] },
        code: "JOURNAL_PHOTO_EXISTS",
      });
      expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID } });
      expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(
        [expect.stringContaining(`trips/${TRIP_ID}/${ATTACHMENT_ID}-`)],
        expect.anything(),
      );
      expect(recordActivityMock).not.toHaveBeenCalled();
    });

    it("rethrows any other failure creating the entry", async () => {
      journalCreateMock.mockRejectedValueOnce(new Error("connection lost"));
      await expect(uploadAttachment(makeJournalFormData())).rejects.toThrow("connection lost");
    });

    it("refuses a date the Journal isn't open for yet", async () => {
      loadJournalWindowMock.mockResolvedValue({
        startDate: "2026-07-01",
        endDate: "2026-07-31",
        today: "2026-07-10",
      });
      const result = await uploadAttachment(makeJournalFormData({ targetId: "2026-07-15" }));
      expect(result.success).toBe(false);
      expect(attachmentCreateMock).not.toHaveBeenCalled();
      expect(journalFindUniqueMock).not.toHaveBeenCalled();
    });

    it("refuses a missing targetId", async () => {
      const fd = makeFormData({
        targetType: "JOURNAL",
        file: new File(["img"], "day.png", { type: "image/png" }),
      });
      const result = await uploadAttachment(fd);
      expect(result.success).toBe(false);
      expect(attachmentCreateMock).not.toHaveBeenCalled();
    });

    it("refuses a malformed targetId", async () => {
      const result = await uploadAttachment(makeJournalFormData({ targetId: "not-a-date" }));
      expect(result.success).toBe(false);
      expect(attachmentCreateMock).not.toHaveBeenCalled();
    });

    // Final review #11: a Journal photo is a photo — any other allowed
    // upload type (PDF etc.) is refused server-side for JOURNAL.
    it("refuses a non-image file for a Journal photo", async () => {
      const result = await uploadAttachment(
        makeJournalFormData({ file: new File(["%PDF"], "ticket.pdf", { type: "application/pdf" }) }),
      );
      expect(result.success).toBe(false);
      expect(attachmentCreateMock).not.toHaveBeenCalled();
      expect(storageSaveMock).not.toHaveBeenCalled();
    });

    it("leaves non-Journal uploads without an entry", async () => {
      await uploadAttachment(makeFormData());
      expect(journalFindUniqueMock).not.toHaveBeenCalled();
      expect(journalCreateMock).not.toHaveBeenCalled();
    });
  });

  describe("SNACK uploads", () => {
    function makeSnackFormData(overrides: Record<string, string | File> = {}): FormData {
      return makeFormData({
        targetType: "SNACK",
        targetId: "snack-1",
        file: new File(["img"], "gluhwein.jpg", { type: "image/jpeg" }),
        ...overrides,
      });
    }

    function webpCopy(): File {
      const bytes = Buffer.alloc(64);
      bytes.write("RIFF", 0, "latin1");
      bytes.write("WEBP", 8, "latin1");
      return new File([bytes], "s.webp", { type: "image/webp" });
    }

    it("stores a Snack photo against its Snack", async () => {
      const result = await uploadAttachment(makeSnackFormData());
      expect(result).toEqual({ success: true, id: ATTACHMENT_ID });
      expect(snackFindFirstMock).toHaveBeenCalledWith({ where: { id: "snack-1", tripId: TRIP_ID }, select: { id: true } });
      expect(attachmentCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tripId: TRIP_ID, targetType: "SNACK", targetId: "snack-1", uploadedById: "user-1" }),
        }),
      );
      expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal", "snacks");
      expect(journalFindUniqueMock).not.toHaveBeenCalled();
    });

    it("refuses a Snack photo that is not an image", async () => {
      const result = await uploadAttachment(
        makeSnackFormData({ file: new File(["%PDF"], "menu.pdf", { type: "application/pdf" }) }),
      );
      expect(result).toEqual({ success: false, errors: { _: ["A Snack photo must be an image."] } });
      expect(attachmentCreateMock).not.toHaveBeenCalled();
      expect(storageSaveMock).not.toHaveBeenCalled();
    });

    it("refuses a photo for a Snack on another Trip", async () => {
      snackFindFirstMock.mockResolvedValue(null);
      const result = await uploadAttachment(makeSnackFormData());
      expect(result).toEqual({ success: false, errors: { _: ["That snack is gone."] } });
      expect(attachmentCreateMock).not.toHaveBeenCalled();
      expect(storageSaveMock).not.toHaveBeenCalled();
    });

    it("replaces a Snack's earlier photo and schedules its blobs", async () => {
      attachmentFindManyMock.mockResolvedValue([
        { id: "old-1", storageKey: "trips/trip-1/old-1-a.jpg", smallKey: "trips/trip-1/old-1-a.jpg-sm" },
        { id: "old-2", storageKey: "trips/trip-1/old-2-b.jpg", smallKey: null },
      ]);
      const result = await uploadAttachment(makeSnackFormData());
      expect(result).toEqual({ success: true, id: ATTACHMENT_ID });
      expect(attachmentFindManyMock).toHaveBeenCalledWith({
        where: { tripId: TRIP_ID, targetType: "SNACK", targetId: "snack-1" },
        select: { id: true, storageKey: true, smallKey: true },
      });
      expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(
        ["trips/trip-1/old-1-a.jpg", "trips/trip-1/old-1-a.jpg-sm", "trips/trip-1/old-2-b.jpg"],
        expect.anything(),
      );
      expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where: { id: { in: ["old-1", "old-2"] } } });
      expect(storageSaveMock.mock.invocationCallOrder[0]).toBeLessThan(
        attachmentDeleteManyMock.mock.invocationCallOrder[0],
      );
    });

    it("keeps the earlier photo when the new one fails to store", async () => {
      attachmentFindManyMock.mockResolvedValue([{ id: "old-1", storageKey: "k", smallKey: null }]);
      storageSaveMock.mockRejectedValueOnce(new Error("disk full"));
      const result = await uploadAttachment(makeSnackFormData());
      expect(result.success).toBe(false);
      expect(attachmentDeleteManyMock).not.toHaveBeenCalled();
      expect(scheduleBlobDeletionMock).not.toHaveBeenCalledWith(expect.arrayContaining(["k"]), expect.anything());
    });

    it("leaves a first photo with nothing to replace", async () => {
      await uploadAttachment(makeSnackFormData());
      expect(attachmentDeleteManyMock).not.toHaveBeenCalled();
    });

    it("keeps the small copy for a Snack photo", async () => {
      const file = new File(["img"], "gluhwein.jpg", { type: "image/jpeg" });
      const result = await uploadAttachment(makeSnackFormData({ file, small: webpCopy() }));
      expect(result.success).toBe(true);
      expect(checkQuotaMock).toHaveBeenCalledWith({ tripId: TRIP_ID, size: file.size + 64 });
      const smallSave = storageSaveMock.mock.calls.find(([, , mime]) => mime === "image/webp") as [string, Buffer, string];
      expect(smallSave[0]).toMatch(/-sm$/);
      expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { smallKey: smallSave[0] } });
    });

    it("records no Activity for a Snack photo", async () => {
      await uploadAttachment(makeSnackFormData());
      expect(recordActivityMock).not.toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
// deleteAttachment
// ---------------------------------------------------------------------------

describe("deleteAttachment", () => {
  it("looks up the attachment by id", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    await deleteAttachment(ATTACHMENT_ID);
    expect(attachmentFindUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ATTACHMENT_ID } }),
    );
  });

  it("calls requireTripAccess on the attachment's tripId", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    await deleteAttachment(ATTACHMENT_ID);
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, attachmentDeleteMock);
  });

  it("schedules the blob for retention instead of destroying it (ARCH-DAT-3)", async () => {
    const row = makeAttachmentRow();
    attachmentFindUniqueMock.mockResolvedValue(row);
    await deleteAttachment(ATTACHMENT_ID);
    expect(storageDeleteMock).not.toHaveBeenCalled();
    expect(scheduleBlobDeletionMock).toHaveBeenCalledWith([row.storageKey]);
  });

  it("deletes the attachment row from the db", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    const result = await deleteAttachment(ATTACHMENT_ID);
    expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID } });
    expect(result).toEqual({ success: true });
  });

  it("revalidates the trip's journal scope after deletion", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    await deleteAttachment(ATTACHMENT_ID);
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal");
  });

  it("throws notFound when the attachment does not exist", async () => {
    attachmentFindUniqueMock.mockResolvedValue(null);
    await expect(deleteAttachment(ATTACHMENT_ID)).rejects.toThrow("NOT_FOUND");
    expect(attachmentDeleteMock).not.toHaveBeenCalled();
  });

  it("still deletes the row even when scheduling the blob for retention fails", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    scheduleBlobDeletionMock.mockRejectedValueOnce(new Error("db down"));
    const result = await deleteAttachment(ATTACHMENT_ID);
    expect(result).toEqual({ success: true });
    expect(attachmentDeleteMock).toHaveBeenCalled();
  });

  it("is access-checked — throws when user is not a trip member", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    requireTripAccessMock.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(deleteAttachment(ATTACHMENT_ID)).rejects.toThrow("NOT_FOUND");
    expect(attachmentDeleteMock).not.toHaveBeenCalled();
  });

  // Final review #7: a Journal photo is its author's own (spec K) — a
  // co-Traveller can't remove it, though membership alone would allow it.
  it("refuses to delete another Traveller's Journal photo", async () => {
    attachmentFindUniqueMock.mockResolvedValue(
      makeAttachmentRow({ targetType: "JOURNAL", targetId: "2026-07-15", uploadedById: "someone-else" }),
    );
    const result = await deleteAttachment(ATTACHMENT_ID);
    expect(result.success).toBe(false);
    expect(attachmentDeleteMock).not.toHaveBeenCalled();
    expect(scheduleBlobDeletionMock).not.toHaveBeenCalled();
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("lets the author delete their own Journal photo", async () => {
    attachmentFindUniqueMock.mockResolvedValue(
      makeAttachmentRow({ targetType: "JOURNAL", targetId: "2026-07-15", uploadedById: "user-1" }),
    );
    const result = await deleteAttachment(ATTACHMENT_ID);
    expect(result).toEqual({ success: true });
    expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID } });
  });

  it("lets the other Traveller remove a Snack photo", async () => {
    attachmentFindUniqueMock.mockResolvedValue(
      makeAttachmentRow({ targetType: "SNACK", targetId: "snack-1", uploadedById: "someone-else" }),
    );
    const result = await deleteAttachment(ATTACHMENT_ID);
    expect(result).toEqual({ success: true });
    expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID } });
    expect(scheduleBlobDeletionMock).toHaveBeenCalled();
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal", "snacks");
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("still lets any member delete a non-Journal attachment someone else uploaded", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow({ uploadedById: "someone-else" }));
    const result = await deleteAttachment(ATTACHMENT_ID);
    expect(result).toEqual({ success: true });
  });

  it("reaches scheduleBlobDeletion (with no keys) for a null storageKey rather than calling storage.delete", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow({ storageKey: null }));
    const result = await deleteAttachment(ATTACHMENT_ID);
    expect(storageDeleteMock).not.toHaveBeenCalled();
    // Asserting only "not called" wouldn't catch a revert to the old
    // direct-storage.delete implementation, so assert scheduleBlobDeletion WAS
    // reached; attachmentBlobKeys has already dropped the null key.
    expect(scheduleBlobDeletionMock).toHaveBeenCalledWith([]);
    expect(result).toEqual({ success: true });
  });

  it("logs a DELETED attachment activity", async () => {
    const row = makeAttachmentRow({ filename: "boarding.pdf" });
    attachmentFindUniqueMock.mockResolvedValue(row);
    await deleteAttachment(ATTACHMENT_ID);
    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: TRIP_ID,
        verb: "DELETED",
        entityType: "ATTACHMENT",
        changes: { excerpt: "boarding.pdf" },
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// createAttachmentFromFile — moved OFF this module (fix round 2, security)
// ---------------------------------------------------------------------------
//
// Every export of a "use server" module (this file has that directive at
// its top) becomes a callable Server Action, whether or not any client code
// imports it. createAttachmentFromFile took a caller-chosen tripId,
// targetType, targetId and userId with no auth of its own — it trusted
// already-access-checked callers (uploadAttachment above,
// server/actions/item-photo.ts setItemPhoto) — so leaving it exported here
// would have let a client upload an arbitrary file into any trip under any
// uploadedById. It now lives in lib/attachment-create.ts, a plain module
// with no "use server" directive, unreachable from the client at all. Its
// own behaviour stays covered indirectly by this file's uploadAttachment
// tests above (which exercise the real function, only its db/storage/
// error-sink dependencies are mocked).
describe("createAttachmentFromFile is NOT exported from this 'use server' module", () => {
  it("guards against it coming back as a Server Action", () => {
    expect((attachmentsActions as Record<string, unknown>).createAttachmentFromFile).toBeUndefined();
  });
});

describe("setAttachmentTitle", () => {
  it("checks access first, trims, and writes the title", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    const result = await setAttachmentTitle(ATTACHMENT_ID, "  Hotel voucher ");
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, attachmentUpdateMock);
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { title: "Hotel voucher" } });
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "journal");
    expect(result).toEqual({ success: true });
  });

  it("an empty title clears it", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    await setAttachmentTitle(ATTACHMENT_ID, "   ");
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { title: null } });
  });

  it("refuses a title over 120 characters without writing", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    const result = await setAttachmentTitle(ATTACHMENT_ID, "x".repeat(121));
    expect(result).toEqual({ success: false, errors: { _: ["Title must be 120 characters or fewer."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });
});

describe("moveAttachment", () => {
  it("moves a Trip file onto a Transport", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    itemFindFirstMock.mockResolvedValue(null);
    const result = await moveAttachment(ATTACHMENT_ID, { type: "TRANSPORT", id: "t1" });
    expect(requireRowAccessMock).toHaveBeenCalledWith("transport", "t1", { realPlanOnly: true });
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRANSPORT", targetId: "t1" } });
    expect(result).toEqual({ success: true });
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "plan", "journal");
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("moves an Item file onto an Accommodation", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), targetType: "ITEM", targetId: "item-1" });
    itemFindFirstMock.mockResolvedValue(null);
    await moveAttachment(ATTACHMENT_ID, { type: "ACCOMMODATION", id: "a1" });
    expect(requireRowAccessMock).toHaveBeenCalledWith("accommodation", "a1", { realPlanOnly: true });
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "ACCOMMODATION", targetId: "a1" } });
  });

  it("moving to the Trip clears targetId", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), targetType: "STOP", targetId: "s1" });
    itemFindFirstMock.mockResolvedValue(null);
    await moveAttachment(ATTACHMENT_ID, { type: "TRIP" });
    expect(requireRowAccessMock).not.toHaveBeenCalled();
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRIP", targetId: null } });
  });

  it("refuses the file that is an Item's current photo", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), targetType: "ITEM", targetId: "item-1" });
    itemFindFirstMock.mockResolvedValue({ id: "item-1" });
    const result = await moveAttachment(ATTACHMENT_ID, { type: "TRIP" });
    expect(itemFindFirstMock).toHaveBeenCalledWith({ where: { photoAttachmentId: ATTACHMENT_ID } });
    expect(result).toEqual({ success: false, errors: { _: ["Remove it as the photo first."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("refuses a Journal photo", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), targetType: "JOURNAL", targetId: "2026-07-10" });
    const result = await moveAttachment(ATTACHMENT_ID, { type: "TRIP" });
    expect(result).toEqual({ success: false, errors: { _: ["Journal photos stay with their day."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("refuses to move a Snack photo", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), targetType: "SNACK", targetId: "snack-1" });
    const result = await moveAttachment(ATTACHMENT_ID, { type: "TRIP" });
    expect(result).toEqual({ success: false, errors: { _: ["Snack photos stay with their snack."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("refuses a Globe file", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow({ tripId: undefined }), tripId: null, globeId: "g1" });
    const result = await moveAttachment(ATTACHMENT_ID, { type: "TRIP" });
    expect(result).toEqual({ success: false, errors: { _: ["Only a trip's files can be moved."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("does not move onto a Fork's row", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    itemFindFirstMock.mockResolvedValue(null);
    requireRowAccessMock.mockRejectedValueOnce(new Error("NOT_FOUND"));
    await expect(moveAttachment(ATTACHMENT_ID, { type: "STOP", id: "fork-stop" })).rejects.toThrow("NOT_FOUND");
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("refuses a target on another trip", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    itemFindFirstMock.mockResolvedValue(null);
    requireRowAccessMock.mockResolvedValueOnce({ row: { id: "x", tripId: "trip-2" }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf: null });
    const result = await moveAttachment(ATTACHMENT_ID, { type: "STOP", id: "x" });
    expect(result).toEqual({ success: false, errors: { _: ["That isn't on this trip."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("refuses an unknown target type", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    itemFindFirstMock.mockResolvedValue(null);
    const result = await moveAttachment(ATTACHMENT_ID, { type: "COST", id: "c1" } as never);
    expect(result).toEqual({ success: false, errors: { _: ["That isn't on this trip."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("propagates a surprised-target refusal without writing", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
    itemFindFirstMock.mockResolvedValue(null);
    requireRowAccessMock.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));
    await expect(moveAttachment(ATTACHMENT_ID, { type: "ITEM", id: "i9" })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  describe("into a live Surprise, its earlier Activity goes with it", () => {
    function targetInside(id: string, surpriseOf: { type: "STOP" | "ITEM"; id: string } | null) {
      requireRowAccessMock.mockResolvedValueOnce({ row: { id, tripId: TRIP_ID }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf } as never);
    }

    beforeEach(() => {
      attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow());
      itemFindFirstMock.mockResolvedValue(null);
    });

    it("a Trip file moved onto an Accommodation inside a Surprise Stop stamps its unstamped rows with that Stop", async () => {
      targetInside("a1", { type: "STOP", id: "s1" });
      await moveAttachment(ATTACHMENT_ID, { type: "ACCOMMODATION", id: "a1" });
      expect(activityUpdateManyMock).toHaveBeenCalledWith({
        where: { tripId: TRIP_ID, entityId: { in: [ATTACHMENT_ID] }, surpriseOfId: null },
        data: { surpriseOfType: "STOP", surpriseOfId: "s1" },
      });
    });

    it("onto a Surprise Item, stamps with that Item", async () => {
      targetInside("i1", { type: "ITEM", id: "i1" });
      await moveAttachment(ATTACHMENT_ID, { type: "ITEM", id: "i1" });
      expect(activityUpdateManyMock).toHaveBeenCalledWith({
        where: { tripId: TRIP_ID, entityId: { in: [ATTACHMENT_ID] }, surpriseOfId: null },
        data: { surpriseOfType: "ITEM", surpriseOfId: "i1" },
      });
    });

    it("onto the Surprise Stop itself, stamps with that Stop", async () => {
      targetInside("s1", { type: "STOP", id: "s1" });
      await moveAttachment(ATTACHMENT_ID, { type: "STOP", id: "s1" });
      expect(activityUpdateManyMock).toHaveBeenCalledWith({
        where: { tripId: TRIP_ID, entityId: { in: [ATTACHMENT_ID] }, surpriseOfId: null },
        data: { surpriseOfType: "STOP", surpriseOfId: "s1" },
      });
    });

    it("onto a target outside any Surprise (or inside a revealed one, which resolves to none), stamps nothing", async () => {
      targetInside("s2", null);
      await moveAttachment(ATTACHMENT_ID, { type: "STOP", id: "s2" });
      expect(activityUpdateManyMock).not.toHaveBeenCalled();
    });

    it("to the Trip, stamps nothing and unstamps nothing", async () => {
      attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), targetType: "STOP", targetId: "s1" });
      await moveAttachment(ATTACHMENT_ID, { type: "TRIP" });
      expect(activityUpdateManyMock).not.toHaveBeenCalled();
    });

    it("the move and the stamp are one transaction: a stamp that fails leaves the file where it was", async () => {
      targetInside("a1", { type: "STOP", id: "s1" });
      const txUpdate = vi.fn().mockResolvedValue({});
      transactionMock.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({ attachment: { update: txUpdate }, activity: { updateMany: vi.fn().mockRejectedValue(new Error("stamp failed")) } }),
      );
      await expect(moveAttachment(ATTACHMENT_ID, { type: "ACCOMMODATION", id: "a1" })).rejects.toThrow("stamp failed");
      expect(txUpdate).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "ACCOMMODATION", targetId: "a1" } });
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
      expect(revalidateTripMock).not.toHaveBeenCalled();
    });

    it("onto a target outside any Surprise, opens no transaction", async () => {
      targetInside("s2", null);
      await moveAttachment(ATTACHMENT_ID, { type: "STOP", id: "s2" });
      expect(transactionMock).not.toHaveBeenCalled();
      expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "STOP", targetId: "s2" } });
    });

    it("fails, writing nothing, when the Surprise lookup throws", async () => {
      requireRowAccessMock.mockRejectedValueOnce(new Error("db down"));
      await expect(moveAttachment(ATTACHMENT_ID, { type: "STOP", id: "s1" })).rejects.toThrow("db down");
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
      expect(activityUpdateManyMock).not.toHaveBeenCalled();
    });
  });
});

describe("fileAttachment", () => {
  beforeEach(() => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), title: null, globeId: null });
    itemFindFirstMock.mockResolvedValue(null);
  });

  function copyCreates() {
    return attachmentCreateMock.mock.calls.map(([arg]) => arg.data);
  }

  describe("one target behaves as moveAttachment", () => {
    it("moves the file and makes no copy", async () => {
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "TRANSPORT", id: "t1" }]);
      expect(requireRowAccessMock).toHaveBeenCalledWith("transport", "t1", { realPlanOnly: true });
      expectAccessCheckedBeforeWrite(requireTripAccessMock, attachmentUpdateMock);
      expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRANSPORT", targetId: "t1" } });
      expect(storageCopyMock).not.toHaveBeenCalled();
      expect(attachmentCreateMock).not.toHaveBeenCalled();
      expect(result).toEqual({ success: true, tripId: TRIP_ID, attachmentIds: [ATTACHMENT_ID] });
      expect(revalidateTripMock).toHaveBeenCalledTimes(1);
      expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "plan", "journal");
    });

    it("moving to the Trip clears targetId", async () => {
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }]);
      expect(requireRowAccessMock).not.toHaveBeenCalled();
      expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRIP", targetId: null } });
    });

    it("refuses a Globe file", async () => {
      attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), title: null, tripId: null, globeId: "g1" });
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }]);
      expect(result).toEqual({ success: false, errors: { _: ["Only a trip's files can be moved."] } });
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });

    it("refuses a Journal photo", async () => {
      attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow({ targetType: "JOURNAL", targetId: "2026-07-10" }), title: null, globeId: null });
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }]);
      expect(result).toEqual({ success: false, errors: { _: ["Journal photos stay with their day."] } });
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });

    it("refuses to file a Snack photo", async () => {
      attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow({ targetType: "SNACK", targetId: "snack-1" }), title: null, globeId: null });
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }]);
      expect(result).toEqual({ success: false, errors: { _: ["Snack photos stay with their snack."] } });
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });

    it("refuses the file that is an Item's current photo", async () => {
      itemFindFirstMock.mockResolvedValue({ id: "item-1" });
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }]);
      expect(itemFindFirstMock).toHaveBeenCalledWith({ where: { photoAttachmentId: ATTACHMENT_ID } });
      expect(result).toEqual({ success: false, errors: { _: ["Remove it as the photo first."] } });
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });

    it("refuses a target on another trip", async () => {
      requireRowAccessMock.mockResolvedValueOnce({ row: { id: "x", tripId: "trip-2" }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf: null });
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "STOP", id: "x" }]);
      expect(result).toEqual({ success: false, errors: { _: ["That isn't on this trip."] } });
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });

    it("refuses an unknown target type", async () => {
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "COST", id: "c1" } as never]);
      expect(result).toEqual({ success: false, errors: { _: ["That isn't on this trip."] } });
      expect(requireRowAccessMock).not.toHaveBeenCalled();
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });

    it("does not file onto a Fork's row", async () => {
      requireRowAccessMock.mockRejectedValueOnce(new Error("NOT_FOUND"));
      await expect(fileAttachment(ATTACHMENT_ID, [{ type: "STOP", id: "fork-stop" }])).rejects.toThrow("NOT_FOUND");
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });
  });

  it("two targets: moves to the first and copies to the second as its own file", async () => {
    attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
    const result = await fileAttachment(ATTACHMENT_ID, [
      { type: "TRANSPORT", id: "t1" },
      { type: "TRANSPORT", id: "t2" },
    ]);
    expect(result).toEqual({ success: true, tripId: TRIP_ID, attachmentIds: [ATTACHMENT_ID, "copy-1"] });
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRANSPORT", targetId: "t1" } });

    expect(storageCopyMock).toHaveBeenCalledTimes(1);
    const [srcKey, destKey] = storageCopyMock.mock.calls[0];
    expect(srcKey).toBe("trips/trip-1/attach-1-test.pdf");
    expect(destKey).not.toBe(srcKey);
    expect(destKey).toMatch(/^trips\/trip-1\//);

    expect(copyCreates()).toEqual([
      {
        tripId: TRIP_ID,
        targetType: "TRANSPORT",
        targetId: "t2",
        filename: "test.pdf",
        title: null,
        mime: "application/pdf",
        size: 1024,
        url: "",
        storageKey: destKey,
        uploadedById: "user-1",
      },
    ]);
    expectAccessCheckedBeforeWrite(storageCopyMock, attachmentCreateMock);
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: { url: "/api/attachments/copy-1" } });
    expect(revalidateTripMock).toHaveBeenCalledTimes(1);
  });

  it("the copy's uploader is the acting Traveller, not the original uploader", async () => {
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow({ uploadedById: "user-2" }), title: null, globeId: null });
    attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
    await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }, { type: "STOP", id: "s1" }]);
    expect(copyCreates()[0].uploadedById).toBe("user-1");
  });

  it("deleting the copy leaves the original's stored object alone", async () => {
    attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
    await fileAttachment(ATTACHMENT_ID, [{ type: "TRANSPORT", id: "t1" }, { type: "TRANSPORT", id: "t2" }]);
    const copyKey = storageCopyMock.mock.calls[0][1];

    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow({ id: "copy-1", storageKey: copyKey, targetType: "TRANSPORT", targetId: "t2" }), title: null, globeId: null });
    await deleteAttachment("copy-1");
    expect(scheduleBlobDeletionMock).toHaveBeenCalledWith([copyKey]);
    expect(scheduleBlobDeletionMock).not.toHaveBeenCalledWith(["trips/trip-1/attach-1-test.pdf"]);
    expect(attachmentDeleteMock).toHaveBeenCalledWith({ where: { id: "copy-1" } });
    expect(attachmentDeleteMock).not.toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID } });
  });

  describe("title", () => {
    it("a given title is normalized onto every resulting file", async () => {
      attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }, { type: "STOP", id: "s1" }], "  Ferry ticket ");
      expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRIP", targetId: null, title: "Ferry ticket" } });
      expect(copyCreates()[0].title).toBe("Ferry ticket");
    });

    it("a blank title clears it", async () => {
      attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), title: "Old", globeId: null });
      attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }, { type: "STOP", id: "s1" }], "   ");
      expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRIP", targetId: null, title: null } });
      expect(copyCreates()[0].title).toBeNull();
    });

    it("no title keeps the file's own title on the copies", async () => {
      attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), title: "Old", globeId: null });
      attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }, { type: "STOP", id: "s1" }]);
      expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRIP", targetId: null } });
      expect(copyCreates()[0].title).toBe("Old");
    });

    it("an invalid title fails with the normalizer's error and changes nothing", async () => {
      const result = await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }, { type: "STOP", id: "s1" }], "x".repeat(121));
      expect(result).toEqual({ success: false, errors: { _: ["Title must be 120 characters or fewer."] } });
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
      expect(storageCopyMock).not.toHaveBeenCalled();
      expect(attachmentCreateMock).not.toHaveBeenCalled();
    });
  });

  it("no targets fails", async () => {
    const result = await fileAttachment(ATTACHMENT_ID, []);
    expect(result).toEqual({ success: false, errors: { _: ["Say what to attach it to."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("more than 6 targets fails", async () => {
    const targets = Array.from({ length: 7 }, (_, i) => ({ type: "STOP" as const, id: `s${i}` }));
    const result = await fileAttachment(ATTACHMENT_ID, targets);
    expect(result).toEqual({ success: false, errors: { _: ["That's too many at once."] } });
    expect(requireRowAccessMock).not.toHaveBeenCalled();
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
  });

  it("6 targets is allowed", async () => {
    for (let i = 1; i <= 5; i++) attachmentCreateMock.mockResolvedValueOnce({ id: `copy-${i}` });
    const targets = Array.from({ length: 6 }, (_, i) => ({ type: "STOP" as const, id: `s${i}` }));
    const result = await fileAttachment(ATTACHMENT_ID, targets);
    expect(result).toEqual({ success: true, tripId: TRIP_ID, attachmentIds: [ATTACHMENT_ID, "copy-1", "copy-2", "copy-3", "copy-4", "copy-5"] });
  });

  it("the same target twice files it there once", async () => {
    attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
    const result = await fileAttachment(ATTACHMENT_ID, [
      { type: "TRANSPORT", id: "t1" },
      { type: "STOP", id: "s1" },
      { type: "TRANSPORT", id: "t1" },
      { type: "STOP", id: "s1" },
    ]);
    expect(result).toEqual({ success: true, tripId: TRIP_ID, attachmentIds: [ATTACHMENT_ID, "copy-1"] });
    expect(storageCopyMock).toHaveBeenCalledTimes(1);
    expect(copyCreates()).toHaveLength(1);
    expect(copyCreates()[0]).toMatchObject({ targetType: "STOP", targetId: "s1" });
  });

  it("an invalid second target fails before the original moves", async () => {
    requireRowAccessMock
      .mockResolvedValueOnce({ row: { id: "t1", tripId: TRIP_ID }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf: null })
      .mockResolvedValueOnce({ row: { id: "t2", tripId: "trip-2" }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf: null });
    const result = await fileAttachment(ATTACHMENT_ID, [
      { type: "TRANSPORT", id: "t1" },
      { type: "TRANSPORT", id: "t2" },
    ]);
    expect(result).toEqual({ success: false, errors: { _: ["That isn't on this trip."] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
    expect(storageCopyMock).not.toHaveBeenCalled();
    expect(attachmentCreateMock).not.toHaveBeenCalled();
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("a copy that fails to store leaves what landed and says how many", async () => {
    attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
    storageCopyMock.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("S3 down"));
    const result = await fileAttachment(ATTACHMENT_ID, [
      { type: "TRANSPORT", id: "t1" },
      { type: "TRANSPORT", id: "t2" },
      { type: "TRANSPORT", id: "t3" },
    ]);
    expect(result).toEqual({ success: false, errors: { _: ["Attached to the first 2 of 3. To finish, name the first one again, then the ones still missing."] } });
    expect(attachmentUpdateMock).toHaveBeenCalledWith({ where: { id: ATTACHMENT_ID }, data: { targetType: "TRANSPORT", targetId: "t1" } });
    expect(copyCreates()).toHaveLength(1);
    expect(copyCreates()[0]).toMatchObject({ targetId: "t2" });
    expect(attachmentDeleteMock).not.toHaveBeenCalled();
    expect(reportErrorMock).toHaveBeenCalledTimes(1);
    expect(recordActivityMock).toHaveBeenCalledTimes(2);
    expect(revalidateTripMock).toHaveBeenCalledTimes(1);
  });

  it("an over-quota set of copies fails before anything changes", async () => {
    const quotaError = "This Trip has used its 500 MB of file storage. Delete some files to add more.";
    checkQuotaMock.mockResolvedValueOnce({ ok: false, error: quotaError });
    const result = await fileAttachment(ATTACHMENT_ID, [
      { type: "TRANSPORT", id: "t1" },
      { type: "TRANSPORT", id: "t2" },
      { type: "TRANSPORT", id: "t3" },
    ]);
    expect(checkQuotaMock).toHaveBeenCalledWith({ tripId: TRIP_ID, size: 2048 });
    expect(result).toEqual({ success: false, errors: { _: [quotaError] } });
    expect(attachmentUpdateMock).not.toHaveBeenCalled();
    expect(storageCopyMock).not.toHaveBeenCalled();
  });

  it("a plain move does not check the quota", async () => {
    await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }]);
    expect(checkQuotaMock).not.toHaveBeenCalled();
  });

  describe("Surprise", () => {
    it("refuses a Traveller surprised by where the file sits now", async () => {
      requireOutsideSurpriseMock.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));
      await expect(fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }])).rejects.toThrow("NEXT_NOT_FOUND");
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
    });

    it("refuses a Traveller surprised by a target", async () => {
      requireRowAccessMock
        .mockResolvedValueOnce({ row: { id: "t1", tripId: TRIP_ID }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf: null })
        .mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));
      await expect(fileAttachment(ATTACHMENT_ID, [{ type: "TRANSPORT", id: "t1" }, { type: "ITEM", id: "i9" }])).rejects.toThrow("NEXT_NOT_FOUND");
      expect(attachmentUpdateMock).not.toHaveBeenCalled();
      expect(storageCopyMock).not.toHaveBeenCalled();
    });
  });

  describe("Activity", () => {
    it("records one line per resulting file", async () => {
      attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), title: "Ferry", globeId: null });
      attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRANSPORT", id: "t1" }, { type: "STOP", id: "s1" }]);
      expect(recordActivityMock.mock.calls.map(([a]) => a)).toEqual([
        { tripId: TRIP_ID, verb: "UPDATED", entityType: "ATTACHMENT", entityId: ATTACHMENT_ID, entityLabel: "Ferry", changes: { excerpt: "Ferry" }, surpriseOf: null },
        { tripId: TRIP_ID, verb: "CREATED", entityType: "ATTACHMENT", entityId: "copy-1", entityLabel: "Ferry", changes: { excerpt: "Ferry" }, surpriseOf: null },
      ]);
      expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { target: { targetType: "TRANSPORT", targetId: "t1" } });
      expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { target: { targetType: "STOP", targetId: "s1" } });
    });

    it("the label falls back to the filename", async () => {
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }]);
      expect(recordActivityMock).toHaveBeenCalledWith(expect.objectContaining({ entityLabel: "test.pdf", changes: { excerpt: "test.pdf" } }));
    });

    it("the planner filing into their own Surprise hides each line inside it", async () => {
      const root = { type: "STOP", id: "s1" };
      attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
      requireOutsideSurpriseMock
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(root);
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }, { type: "STOP", id: "s1" }]);
      expect(recordActivityMock.mock.calls.map(([a]) => [a.entityId, a.surpriseOf])).toEqual([
        [ATTACHMENT_ID, null],
        ["copy-1", root],
      ]);
    });

    it("filing the file into a live Surprise stamps its earlier unstamped rows with that Surprise, in the move's transaction", async () => {
      const root = { type: "STOP", id: "s1" };
      requireRowAccessMock.mockResolvedValueOnce({ row: { id: "a1", tripId: TRIP_ID }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf: root } as never);
      await fileAttachment(ATTACHMENT_ID, [{ type: "ACCOMMODATION", id: "a1" }]);
      expect(transactionMock).toHaveBeenCalledTimes(1);
      expect(activityUpdateManyMock).toHaveBeenCalledTimes(1);
      expect(activityUpdateManyMock).toHaveBeenCalledWith({
        where: { tripId: TRIP_ID, entityId: { in: [ATTACHMENT_ID] }, surpriseOfId: null },
        data: { surpriseOfType: "STOP", surpriseOfId: "s1" },
      });
    });

    it("filing outside any Surprise stamps nothing; a copy into a Surprise has no earlier rows to stamp", async () => {
      attachmentCreateMock.mockResolvedValueOnce({ id: "copy-1" });
      requireRowAccessMock.mockResolvedValueOnce({ row: { id: "s1", tripId: TRIP_ID }, user: { id: "user-1" }, membership: { role: "member" }, surpriseOf: { type: "STOP", id: "s1" } } as never);
      await fileAttachment(ATTACHMENT_ID, [{ type: "TRIP" }, { type: "STOP", id: "s1" }]);
      expect(activityUpdateManyMock).not.toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
// Surprise (CONTEXT.md): the write guard
// ---------------------------------------------------------------------------

describe("Surprise write guard", () => {
  it("refuses a surprised viewer before the write", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow({ targetType: "STOP", targetId: "stop-1" }));
    requireOutsideSurpriseMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));

    await expect(deleteAttachment(ATTACHMENT_ID)).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", {
      target: expect.objectContaining({ targetType: "STOP", targetId: "stop-1" }),
    });
    expect(attachmentDeleteMock).not.toHaveBeenCalled();
  });

  it("uploadAttachment refuses a target the caller is surprised by", async () => {
    // ARCH-TEN-9: an ITEM target now goes through requireRowAccess, which
    // runs the same Surprise check internally (lib/guards.ts surpriseRefFor)
    // — uploadAttachment no longer calls requireOutsideSurprise itself for
    // this kind.
    requireRowAccessMock.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));

    await expect(uploadAttachment(makeFormData({ targetType: "ITEM", targetId: "item-9" }))).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireRowAccessMock).toHaveBeenCalledWith("item", "item-9");
    expect(attachmentCreateMock).not.toHaveBeenCalled();
    expect(storageSaveMock).not.toHaveBeenCalled();
  });

  it("ARCH-TEN-9: uploadAttachment refuses a STOP target from another Trip", async () => {
    requireRowAccessMock.mockResolvedValueOnce({
      row: { id: "stop-99", tripId: "trip-OTHER" },
      user: { id: "user-1" },
      membership: { role: "member" },
      surpriseOf: null,
    });

    await expect(uploadAttachment(makeFormData({ targetType: "STOP", targetId: "stop-99" }))).rejects.toThrow();

    expect(attachmentCreateMock).not.toHaveBeenCalled();
    expect(storageSaveMock).not.toHaveBeenCalled();
  });

  it("a globe-scoped file skips the Surprise check", async () => {
    requireGlobeAccessMock.mockResolvedValue({ user: { id: "user-1" }, globe: { id: "g1" } });
    attachmentFindUniqueMock.mockResolvedValue({ ...makeAttachmentRow(), tripId: null, globeId: "g1" });

    await deleteAttachment(ATTACHMENT_ID);

    expect(requireOutsideSurpriseMock).not.toHaveBeenCalled();
    expect(attachmentDeleteMock).toHaveBeenCalled();
  });

  it("passes the Surprise root to the Activity record on delete", async () => {
    attachmentFindUniqueMock.mockResolvedValue(makeAttachmentRow({ targetType: "ITEM", targetId: "item-1" }));
    requireOutsideSurpriseMock.mockResolvedValue({ type: "STOP", id: "stop-1" });

    await deleteAttachment(ATTACHMENT_ID);

    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "ATTACHMENT", surpriseOf: { type: "STOP", id: "stop-1" } }),
    );
  });
});
