import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

/**
 * Tests for the trips server actions.
 *
 * We mock:
 *   - lib/db → so we can assert Prisma call shapes without hitting the database
 *   - lib/guards → so requireUser/requireTripAccess return predictable values
 *   - next/navigation → so redirect()/notFound() are interceptable (they throw in Next.js)
 *   - lib/revalidate → so revalidateTrip/revalidateTripsList are spies
 */

const {
  requireUserMock,
  requireTripAccessMock,
  redirectMock,
  notFoundMock,
  revalidateTripMock,
  revalidateTripsListMock,
  tripCreateMock,
  tripUpdateMock,
  tripDeleteMock,
  tripFindUniqueMock,
  memberCreateMock,
  memberDeleteManyMock,
  memberFindUniqueMock,
  tripMemberFindFirstMock,
  userFindUniqueMock,
  userFindManyMock,
  inviteDeleteManyMock,
  inviteCreateMock,
  chapterCreateMock,
  stopCreateMock,
  itemCreateMock,
  transportCreateMock,
  checklistItemCreateMock,
  checklistItemDeleteManyMock,
  checklistItemUpdateManyMock,
  dayTitleCreateMock,
  forkFindManyMock,
  recomputeChapterSpansMock,
  recordActivityMock,
  transactionMock,
  attachmentFindManyMock,
  storageDeleteMock,
  storageSaveMock,
  scheduleBlobDeletionMock,
  geocodePlaceDetailedMock,
  assignTripSlugMock,
  checkQuotaMock,
} = vi.hoisted(() => {
  const tripCreateMock = vi.fn();
  const tripUpdateMock = vi.fn();
  const tripDeleteMock = vi.fn();
  const tripFindUniqueMock = vi.fn();
  const memberCreateMock = vi.fn();
  const memberDeleteManyMock = vi.fn().mockResolvedValue({ count: 1 });
  // The REMOVAL TARGET's membership row (I1). Defaults to a non-owner, which
  // is what every pre-existing removeTripMember test means by "a Traveller".
  const memberFindUniqueMock = vi.fn().mockResolvedValue({ role: "member" });
  const tripMemberFindFirstMock = vi.fn();
  const userFindUniqueMock = vi.fn().mockResolvedValue(null);
  const userFindManyMock = vi.fn().mockResolvedValue([]);
  const inviteDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const inviteCreateMock = vi.fn();
  const chapterCreateMock = vi.fn();
  const stopCreateMock = vi.fn();
  const itemCreateMock = vi.fn();
  const transportCreateMock = vi.fn();
  const checklistItemCreateMock = vi.fn();
  const checklistItemDeleteManyMock = vi.fn();
  const checklistItemUpdateManyMock = vi.fn();
  // Duplicate (ADR: "Dropped by Duplicate, which resets every date" —
  // CONTEXT.md "Day title") must never write DayTitle rows; this mock lets a
  // test assert that directly instead of only by omission.
  const dayTitleCreateMock = vi.fn();
  const forkFindManyMock = vi.fn().mockResolvedValue([]);
  const recomputeChapterSpansMock = vi.fn().mockResolvedValue(undefined);
  const recordActivityMock = vi.fn().mockResolvedValue(undefined);
  const attachmentFindManyMock = vi.fn().mockResolvedValue([]);
  const storageDeleteMock = vi.fn().mockResolvedValue(undefined);
  const storageSaveMock = vi.fn().mockResolvedValue(undefined);
  const scheduleBlobDeletionMock = vi.fn().mockResolvedValue(undefined);

  // $transaction executes the callback synchronously-ish in tests;
  // we simulate it by calling the callback with a fake tx object.
  const transactionMock = vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      trip: { create: tripCreateMock, update: tripUpdateMock },
      tripMember: { create: memberCreateMock },
      chapter: { create: chapterCreateMock },
      stop: { create: stopCreateMock },
      item: { create: itemCreateMock },
      transport: { create: transportCreateMock },
      checklistItem: { create: checklistItemCreateMock },
      dayTitle: { create: dayTitleCreateMock },
      fork: { findMany: forkFindManyMock },
      invite: { create: inviteCreateMock },
    };
    return cb(tx);
  });

  return {
    requireUserMock: vi.fn(),
    requireTripAccessMock: vi.fn().mockResolvedValue({
      user: { id: "user-1", email: "you@example.com" },
      membership: { role: "owner" },
    }),
    redirectMock: vi.fn(() => {
      throw new Error("NEXT_REDIRECT");
    }),
    notFoundMock: vi.fn(() => {
      throw new Error("NOT_FOUND");
    }),
    revalidateTripMock: vi.fn(),
    revalidateTripsListMock: vi.fn(),
    tripCreateMock,
    tripUpdateMock,
    tripDeleteMock,
    tripFindUniqueMock,
    memberCreateMock,
    memberDeleteManyMock,
    memberFindUniqueMock,
    tripMemberFindFirstMock,
    userFindUniqueMock,
    userFindManyMock,
    inviteDeleteManyMock,
    inviteCreateMock,
    chapterCreateMock,
    stopCreateMock,
    itemCreateMock,
    transportCreateMock,
    checklistItemCreateMock,
    checklistItemDeleteManyMock,
    checklistItemUpdateManyMock,
    dayTitleCreateMock,
    forkFindManyMock,
    recomputeChapterSpansMock,
    recordActivityMock,
    transactionMock,
    attachmentFindManyMock,
    storageDeleteMock,
    storageSaveMock,
    scheduleBlobDeletionMock,
    geocodePlaceDetailedMock: vi.fn(),
    assignTripSlugMock: vi.fn().mockResolvedValue("japan-2026"),
    checkQuotaMock: vi.fn().mockResolvedValue({ ok: true }),
  };
});

vi.mock("@/lib/guards", async () => {
  // isTripOwnerOrAdmin (ARCH-BND-3) lives in lib/access.ts, which is
  // framework/db-free, so it can be imported for real here — unlike
  // lib/guards.ts itself, which also imports lib/auth (Better Auth →
  // next/server), a module graph this test file never otherwise loads. Only
  // requireUser/requireTripAccess need session/db mocking.
  const { isTripOwnerOrAdmin } = await import("@/lib/access");
  return {
    requireUser: requireUserMock,
    requireTripAccess: requireTripAccessMock,
    isTripOwnerOrAdmin,
  };
});
vi.mock("@/lib/geocode", () => ({
  geocodePlaceDetailed: geocodePlaceDetailedMock,
}));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: transactionMock,
    trip: {
      create: tripCreateMock,
      update: tripUpdateMock,
      delete: tripDeleteMock,
      findUnique: tripFindUniqueMock,
    },
    attachment: {
      findMany: attachmentFindManyMock,
    },
    checklistItem: { deleteMany: checklistItemDeleteManyMock, updateMany: checklistItemUpdateManyMock },
    tripMember: {
      deleteMany: memberDeleteManyMock,
      findUnique: memberFindUniqueMock,
      findFirst: tripMemberFindFirstMock,
    },
    user: {
      findUnique: userFindUniqueMock,
      findMany: userFindManyMock,
    },
    invite: {
      deleteMany: inviteDeleteManyMock,
      create: inviteCreateMock,
    },
  },
}));
vi.mock("@/lib/storage", () => ({
  getStorage: () => ({ delete: storageDeleteMock, save: storageSaveMock }),
  // Keep the real implementations of the pure helpers so cover logic can use them.
  generateKey: (scope: { trip: string } | { globe: string }, uniqueId: string, filename: string) => {
    const prefix = "trip" in scope ? `trips/${scope.trip}` : `globes/${scope.globe}`;
    return `${prefix}/${uniqueId}-${filename}`;
  },
  validateUpload: ({ mime, size }: { mime: string; size: number }) => {
    const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/plain"]);
    if (!ALLOWED.has(mime)) return { ok: false, error: `File type "${mime}" is not allowed.` };
    if (size > 10 * 1024 * 1024) return { ok: false, error: "File is too large." };
    return { ok: true };
  },
}));
vi.mock("@/lib/blob-retention", () => ({ scheduleBlobDeletion: scheduleBlobDeletionMock }));
vi.mock("@/lib/storage-quota", () => ({ checkQuota: checkQuotaMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock, notFound: notFoundMock }));
vi.mock("@/lib/revalidate", () => ({
  revalidateTrip: revalidateTripMock,
  revalidateTripsList: revalidateTripsListMock,
}));
vi.mock("@/lib/activity-record", () => ({ recordActivity: recordActivityMock }));
// The lone-Stop rule (ADR 0073) is tested in stop-flow.test.ts; here it is a
// spy so createTrip/updateTrip's calls are observable.
const { scheduleLoneStopTxMock } = vi.hoisted(() => ({ scheduleLoneStopTxMock: vi.fn().mockResolvedValue(false) }));
vi.mock("@/server/actions/stop-flow", () => ({
  recomputeChapterSpans: recomputeChapterSpansMock,
  scheduleLoneStopTx: scheduleLoneStopTxMock,
}));
// F5 (ADR 0030 amendment 2026-10-16): the re-file itself is tested in
// lib/home-timezone-refile.test.ts; here it is a spy so updateTrip's call is observable.
const { refileHomeEndsTxMock } = vi.hoisted(() => ({ refileHomeEndsTxMock: vi.fn().mockResolvedValue(0) }));
vi.mock("@/lib/home-timezone-refile", () => ({ refileHomeEndsTx: refileHomeEndsTxMock }));
// F4: the soft-end grow is tested in trip-window.test.ts; a spy here.
const { growTripEndTxMock } = vi.hoisted(() => ({ growTripEndTxMock: vi.fn().mockResolvedValue(null) }));
vi.mock("@/server/actions/trip-window", () => ({ growTripEndTx: growTripEndTxMock }));
vi.mock("@/lib/trip-slug-store", () => ({ assignTripSlug: assignTripSlugMock }));
const { routeStopsFromShareMock } = vi.hoisted(() => ({ routeStopsFromShareMock: vi.fn() }));
vi.mock("@/server/actions/copy-route-from-share", () => ({ routeStopsFromShare: routeStopsFromShareMock }));
const { revealSurprisesPlannedByMock } = vi.hoisted(() => ({ revealSurprisesPlannedByMock: vi.fn() }));
vi.mock("@/lib/surprise-sweep", () => ({ revealSurprisesPlannedBy: revealSurprisesPlannedByMock }));

import {
  createTrip,
  updateTrip,
  deleteTrip,
  restoreTrip,
  setTripHardEndDate,
  duplicateTrip,
  setChaptersEnabled,
  setForksEnabled,
  setWhatsAroundEnabled,
  setPackingListsOpen,
  removeTripMember,
  leaveTrip,
} from "./trips";

const whatIf = vi.hoisted(() => ({ hidden: false }));
vi.mock("@/lib/what-if", () => ({
  get WHAT_IF_PLANS_HIDDEN() {
    return whatIf.hidden;
  },
}));

const VALID_INPUT = {
  name: "Japan 2026",
  startDate: "2026-03-01",
  endDate: "2026-03-14",
  homeCurrency: "AUD",
};

/** Minimal JPEG byte prefix carrying an SOF0 width/height (see lib/image-size.test.ts).
 *  No explicit return type: `new Uint8Array(n)` infers `Uint8Array<ArrayBuffer>`, a
 *  valid BlobPart for the File constructor below; annotating it as the bare
 *  `Uint8Array` widens to `Uint8Array<ArrayBufferLike>`, which isn't (see
 *  server/actions/cover.test.ts's pngBytes). */
function jpegBytes(width: number, height: number) {
  const bytes = new Uint8Array(11);
  const view = new DataView(bytes.buffer);
  bytes.set([0xff, 0xd8, 0xff, 0xc0], 0);
  view.setUint16(4, 17, false);
  bytes[6] = 8;
  view.setUint16(7, height, false);
  view.setUint16(9, width, false);
  return bytes;
}

/** `size` bytes starting with a WebP container header ("RIFF" ···· "WEBP"). */
function webpBytes(size: number) {
  const b = new Uint8Array(size);
  b.set([0x52, 0x49, 0x46, 0x46], 0);
  b.set([0x57, 0x45, 0x42, 0x50], 8);
  return b;
}

const TRIP_ID = "trip-abc";

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// createTrip
// ---------------------------------------------------------------------------

describe("createTrip", () => {
  it("creates a Trip and an owner TripMember for the current user on valid input", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });

    const newTrip = { id: "trip-123", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});

    const r = await createTrip(VALID_INPUT);
    expect(r.success).toBe(true);

    // Assert that Trip.create was called with the right payload.
    expect(tripCreateMock).toHaveBeenCalledOnce();
    expect(tripCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: "Japan 2026",
        startDate: "2026-03-01",
        endDate: "2026-03-14",
        homeCurrency: "AUD",
        createdById: "user-1",
      }),
    });

    // Assert that TripMember.create was called with role "owner" for the creator.
    expect(memberCreateMock).toHaveBeenCalledOnce();
    expect(memberCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: newTrip.id,
        userId: "user-1",
        role: "owner",
      }),
    });

    // The slug is assigned inside the same transaction, then href is built from it.
    expect(assignTripSlugMock).toHaveBeenCalledWith(expect.anything(), "trip-123", "Japan 2026");

    // No stops were created, so href is trip home regardless of the trip being past.
    expect(r).toEqual({ success: true, tripId: "trip-123", href: "/trips/japan-2026" });
    expect(redirectMock).not.toHaveBeenCalled();
    expect(revalidateTripsListMock).toHaveBeenCalledOnce();
  });

  it("creates a date-less trip", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-dateless", name: "Europe someday" });
    memberCreateMock.mockResolvedValue({});

    const r = await createTrip({ name: "Europe someday", homeCurrency: "AUD" });
    expect(r.success).toBe(true);

    expect(tripCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: "Europe someday", startDate: null, endDate: null }),
    });
  });

  it("returns a validation error when name is empty", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });

    const result = await createTrip({ ...VALID_INPUT, name: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.name).toBeDefined();
      expect(result.errors.name!.length).toBeGreaterThan(0);
    }

    // No DB calls should have been made.
    expect(tripCreateMock).not.toHaveBeenCalled();
    expect(memberCreateMock).not.toHaveBeenCalled();
  });

  it("returns a validation error when endDate is before startDate", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });

    const result = await createTrip({
      ...VALID_INPUT,
      startDate: "2026-03-14",
      endDate: "2026-03-01",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.endDate).toBeDefined();
    }
    expect(tripCreateMock).not.toHaveBeenCalled();
  });

  it("returns a validation error for an unknown currency", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });

    const result = await createTrip({
      ...VALID_INPUT,
      homeCurrency: "ZZZ",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.homeCurrency).toBeDefined();
    }
    expect(tripCreateMock).not.toHaveBeenCalled();
  });

  it("creates the trip without cover when no coverFile is passed", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    const newTrip = { id: "trip-no-cover", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});

    const r = await createTrip(VALID_INPUT);

    expect(tripCreateMock).toHaveBeenCalledOnce();
    // storage.save must NOT be called — no cover was provided
    expect(storageSaveMock).not.toHaveBeenCalled();
    // trip.update must NOT be called for coverImageKey
    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(r).toEqual({ success: true, tripId: "trip-no-cover", href: "/trips/japan-2026" });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("saves the cover and sets coverImageKey when a valid PNG is passed", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    const newTrip = { id: "trip-with-cover", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    const imageFile = new File([new Uint8Array([1, 2, 3])], "hero.png", { type: "image/png" });

    await createTrip(VALID_INPUT, imageFile);

    // storage.save should have been called once
    expect(storageSaveMock).toHaveBeenCalledOnce();
    // db.trip.update should have been called to set coverImageKey
    expect(tripUpdateMock).toHaveBeenCalledOnce();
    expect(tripUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: newTrip.id },
        data: expect.objectContaining({ coverImageKey: expect.stringMatching(/^trips\/trip-with-cover\//) }),
      }),
    );
  });

  it("still creates the trip but does NOT call storage.save when a non-image file is passed", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    const newTrip = { id: "trip-bad-cover", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});

    const pdfFile = new File(["data"], "document.pdf", { type: "application/pdf" });

    const r = await createTrip(VALID_INPUT, pdfFile);

    // Trip was created
    expect(tripCreateMock).toHaveBeenCalledOnce();
    // But cover was rejected silently — save NOT called
    expect(storageSaveMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(r).toEqual({ success: true, tripId: "trip-bad-cover", href: "/trips/japan-2026" });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("saves a cover and its small WebP copy, storing both keys and the aspect (spec 2026-10-06 §H / F)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    const newTrip = { id: "trip-cover-small", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    const coverFile = new File([jpegBytes(2, 1)], "hero.jpg", { type: "image/jpeg" });
    const smallFile = new File([webpBytes(100)], "hero-sm.webp", { type: "image/webp" });

    await createTrip(VALID_INPUT, coverFile, smallFile);

    expect(checkQuotaMock).toHaveBeenCalledWith({ tripId: null, size: coverFile.size + smallFile.size });
    expect(storageSaveMock).toHaveBeenCalledTimes(2);
    const coverImageKey = storageSaveMock.mock.calls[0][0] as string;
    expect(tripUpdateMock).toHaveBeenCalledWith({
      where: { id: newTrip.id },
      data: { coverImageKey, coverSmallKey: `${coverImageKey}-sm`, coverAspect: 2 },
    });
  });

  it("saves a GIF cover with no small file, recording a null coverSmallKey", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    const newTrip = { id: "trip-gif-cover", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    const coverFile = new File([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])], "hero.gif", { type: "image/gif" });

    const r = await createTrip(VALID_INPUT, coverFile);

    expect(r.success).toBe(true);
    expect(storageSaveMock).toHaveBeenCalledTimes(1);
    expect(tripUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ coverSmallKey: null }) }),
    );
  });

  it("ignores a small copy labelled WebP whose bytes aren't a WebP", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    const newTrip = { id: "trip-fake-small", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    const coverFile = new File([jpegBytes(2, 1)], "hero.jpg", { type: "image/jpeg" });
    const fakeSmall = new File([new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>")], "hero-sm.webp", { type: "image/webp" });

    await createTrip(VALID_INPUT, coverFile, fakeSmall);

    expect(storageSaveMock).toHaveBeenCalledTimes(1);
    expect(tripUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ coverSmallKey: null }) }),
    );
  });

  it("skips the cover silently when the quota check refuses it, still creating the trip", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    checkQuotaMock.mockResolvedValueOnce({ ok: false, error: "Teepee's file storage is full. Cam has been told." });
    const newTrip = { id: "trip-quota", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});

    const coverFile = new File([jpegBytes(2, 1)], "hero.jpg", { type: "image/jpeg" });

    const r = await createTrip(VALID_INPUT, coverFile);

    expect(r).toEqual({ success: true, tripId: "trip-quota", href: "/trips/japan-2026" });
    expect(storageSaveMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("still creates the trip when the cover's blob save throws", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    storageSaveMock.mockRejectedValueOnce(new Error("down"));
    const newTrip = { id: "trip-savefail", name: "Japan 2026" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});

    const coverFile = new File([jpegBytes(2, 1)], "hero.jpg", { type: "image/jpeg" });

    const r = await createTrip(VALID_INPUT, coverFile);

    expect(r).toEqual({ success: true, tripId: "trip-savefail", href: "/trips/japan-2026" });
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("geocodes homeName at creation and stores coords in the trip row", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({
      name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
    });
    const newTrip = { id: "trip-home", name: "Down Under" };
    tripCreateMock.mockResolvedValue(newTrip);
    memberCreateMock.mockResolvedValue({});

    await createTrip({ name: "Down Under", homeCurrency: "AUD", homeName: "Sydney" });

    expect(geocodePlaceDetailedMock).toHaveBeenCalledWith("Sydney");
    expect(tripCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        homeName: "Sydney",
        homeLat: -33.86,
        homeLng: 151.2,
        homeCountryCode: "au",
      }),
    });
  });

  it("creates the trip without home fields when homeName is omitted", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-no-home", name: "Wanderer" });
    memberCreateMock.mockResolvedValue({});

    await createTrip({ name: "Wanderer", homeCurrency: "AUD" });

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(tripCreateMock).toHaveBeenCalledWith({
      data: expect.not.objectContaining({ homeName: expect.anything() }),
    });
  });

  it("creates the trip with home fields omitted when geocode fails (best-effort)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    geocodePlaceDetailedMock.mockResolvedValueOnce(null);
    tripCreateMock.mockResolvedValue({ id: "trip-geo-fail", name: "Wanderer" });
    memberCreateMock.mockResolvedValue({});

    await createTrip({ name: "Wanderer", homeCurrency: "AUD", homeName: "Nowheresville" });

    expect(geocodePlaceDetailedMock).toHaveBeenCalledWith("Nowheresville");
    // homeName is still stored even when geocode returns null; coords are null
    expect(tripCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        homeName: "Nowheresville",
        homeLat: null,
        homeLng: null,
        homeCountryCode: null,
      }),
    });
  });

  it("honours roundTrip when provided at creation", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-rt", name: "One-way" });
    memberCreateMock.mockResolvedValue({});

    await createTrip({ name: "One-way", homeCurrency: "AUD", roundTrip: false });

    expect(tripCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ roundTrip: false }),
    });
  });

  it("stores a rough month on a date-less trip", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-r" });
    await createTrip({ name: "Japan", homeCurrency: "AUD", roughMonth: "2027-04" });
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ roughMonth: "2027-04", startDate: null }) });
  });

  it("drops a rough month when a start date is given (CONTEXT.md Rough month)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-r" });
    await createTrip({ ...VALID_INPUT, roughMonth: "2027-04" });
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ roughMonth: null, startDate: "2026-03-01" }) });
  });

  it("uses picked home coordinates without geocoding", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-h" });
    await createTrip({ name: "Japan", homeCurrency: "AUD", homePlaceId: "picked-id", homeName: "Sydney", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ homeName: "Sydney", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au" }) });
  });

  it("Home coordinates without a homePlaceId are refused, and nothing is created", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    const r = await createTrip({ name: "Japan", homeCurrency: "AUD", homeName: "Sydney", homeLat: -33.87, homeLng: 151.21 });
    expect(r.success).toBe(false);
    expect(tripCreateMock).not.toHaveBeenCalled();
  });

  it("a homePlaceId with no coordinates is not a pick: the name is looked up", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-h" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au", placeId: "found-id", address: null });
    await createTrip({ name: "Japan", homeCurrency: "AUD", homeName: "Sydney", homePlaceId: "stale-id" });
    expect(geocodePlaceDetailedMock).toHaveBeenCalledWith("Sydney");
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ homePlaceId: "found-id", homeLat: -33.86 }) });
  });

  it("a picked home stores homePlaceId and skips geocoding", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-h" });
    await createTrip({ name: "Japan", homeCurrency: "AUD", homeName: "Sydney", homePlaceId: "sydney-id", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ homePlaceId: "sydney-id", homeLat: -33.87 }) });
  });

  it("a looked-up home stores the found homePlaceId", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-h" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au", placeId: "sydney-id", address: "Sydney NSW, Australia" });
    await createTrip({ name: "Japan", homeCurrency: "AUD", homeName: "Sydney" });
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ homePlaceId: "sydney-id", homeLat: -33.86 }) });
  });

  it("computes homeTimezone from the picked Home point when none is sent (F3)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-tz" });
    await createTrip({
      name: "Oz", homeCurrency: "AUD", homePlaceId: "picked-id", homeName: "Gold Coast", homeLat: -28.0, homeLng: 153.43, homeCountryCode: "au",
    });
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ homeTimezone: "Australia/Brisbane" }) });
  });

  it("a geocoded Home point decides too; a point at sea falls back to the country", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-tz3" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Perth", lat: -31.95, lng: 115.86, city: "Perth", country: "Australia", countryCode: "au" });
    await createTrip({ name: "Oz", homeCurrency: "AUD", homeName: "Perth" });
    expect(tripCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ homeTimezone: "Australia/Perth" }) });
    await createTrip({ name: "Oz", homeCurrency: "AUD", homePlaceId: "picked-id", homeName: "Offshore", homeLat: 0, homeLng: -30, homeCountryCode: "au" });
    expect(tripCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ homeTimezone: "Australia/Sydney" }) });
  });

  it("a sent homeTimezone wins over the guessed one", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-tz2" });
    await createTrip({
      name: "Oz", homeCurrency: "AUD", homePlaceId: "picked-id", homeName: "Gold Coast", homeLat: -28.0, homeLng: 153.43, homeCountryCode: "au",
      homeTimezone: "Australia/Brisbane",
    });
    expect(tripCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ homeTimezone: "Australia/Brisbane" }) });
  });

  it("creates rough stops in order and sends the traveller to the Globe", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-p" });
    geocodePlaceDetailedMock.mockResolvedValue({ name: "Nara, Japan", lat: 34.68, lng: 135.8, city: "Nara", country: "Japan", countryCode: "jp" });
    const r = await createTrip({
      name: "Kansai", homeCurrency: "AUD", startDate: "2026-04-01", endDate: "2026-04-07",
      stops: [{ name: "Kyoto", lat: 35.01, lng: 135.77, countryCode: "jp", placeId: "kyoto-id" }, { name: "Nara" }],
    });
    expect(geocodePlaceDetailedMock).toHaveBeenCalledTimes(1);
    expect(geocodePlaceDetailedMock).toHaveBeenCalledWith("Nara");
    expect(stopCreateMock).toHaveBeenNthCalledWith(1, { data: expect.objectContaining({ tripId: "trip-p", name: "Kyoto", sortOrder: 0, nights: 3, arriveDate: null, forkId: null }) });
    expect(stopCreateMock).toHaveBeenNthCalledWith(2, { data: expect.objectContaining({ tripId: "trip-p", name: "Nara", sortOrder: 1, lat: 34.68, lng: 135.8, countryCode: "jp" }) });
    expect(r).toEqual({ success: true, tripId: "trip-p", href: "/globe?added=trip-p" });
  });

  it("createTrip runs the lone-Stop fill for the real plan inside the transaction (ADR 0073)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-lone" });
    await createTrip({
      name: "Cairns Work", homeCurrency: "AUD", startDate: "2026-11-04", endDate: "2026-11-05",
      stops: [{ name: "Cairns", lat: -16.92, lng: 145.77, countryCode: "au", placeId: "cairns-id" }],
    });
    expect(transactionMock).toHaveBeenCalled();
    expect(scheduleLoneStopTxMock).toHaveBeenCalledOnce();
    expect(scheduleLoneStopTxMock).toHaveBeenCalledWith(expect.anything(), "trip-lone", null, "fill");
    // After the Stop rows exist, so the rule can see them.
    expect(stopCreateMock.mock.invocationCallOrder[0]).toBeLessThan(scheduleLoneStopTxMock.mock.invocationCallOrder[0]);
  });

  it("a stop whose geocode fails is still created with null coords", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-q" });
    geocodePlaceDetailedMock.mockResolvedValue(null);
    const r = await createTrip({ name: "Somewhere", homeCurrency: "AUD", startDate: "2026-04-01", endDate: "2026-04-03", stops: [{ name: "Nowhereville" }] });
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ name: "Nowhereville", lat: null, lng: null, countryCode: null }) });
    expect(r.success && r.href).toBe("/globe?added=trip-q");
  });

  it("geocodes each rough Stop and skips located Stops (ADR 0069)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-pace" });
    geocodePlaceDetailedMock.mockResolvedValue(null);
    await createTrip({
      name: "Kansai", homeCurrency: "AUD", startDate: "2026-04-01", endDate: "2026-04-07",
      stops: [{ name: "Kyoto", lat: 35.01, lng: 135.77, countryCode: "jp", placeId: "kyoto-id" }, { name: "Nara" }, { name: "Osaka" }],
    });
    expect(geocodePlaceDetailedMock).toHaveBeenCalledTimes(2);
  });

  it("rough Stops keep a picked placeId and store a looked-up one", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-p" });
    geocodePlaceDetailedMock.mockResolvedValue({ name: "Nara", lat: 34.68, lng: 135.8, city: "Nara", country: "Japan", countryCode: "jp", placeId: "nara-id", address: "Nara, Japan" });
    await createTrip({
      name: "Kansai", homeCurrency: "AUD",
      stops: [{ name: "Kyoto", lat: 35.01, lng: 135.77, countryCode: "jp", placeId: "kyoto-id" }, { name: "Nara" }],
    });
    expect(geocodePlaceDetailedMock).toHaveBeenCalledTimes(1);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ name: "Kyoto", placeId: "kyoto-id" }) });
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ name: "Nara", lat: 34.68, placeId: "nara-id" }) });
  });

  it("an undated trip with rough stops returns trip home", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1" });
    tripCreateMock.mockResolvedValue({ id: "trip-u" });
    geocodePlaceDetailedMock.mockResolvedValue({ name: "Nara, Japan", lat: 34.68, lng: 135.8, city: "Nara", country: "Japan", countryCode: "jp" });
    const r = await createTrip({ name: "Someday", homeCurrency: "AUD", stops: [{ name: "Nara" }] });
    expect(stopCreateMock).toHaveBeenCalledOnce();
    expect(r).toEqual({ success: true, tripId: "trip-u", href: "/trips/japan-2026" });
  });

  it("copies a Share link's route server-side, ignoring any client-sent stops (spec §E.3)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-9", name: "Christmas in Europe (my version)" });
    memberCreateMock.mockResolvedValue({});
    routeStopsFromShareMock.mockResolvedValue({
      linkId: "link-1",
      tripName: "Christmas in Europe",
      stops: [{ name: "London", country: "England", placeId: "ChIJLondon", lat: 51.5, lng: -0.1, nights: 5 }],
    });

    const r = await createTrip({
      name: "Christmas in Europe (my version)",
      homeCurrency: "AUD",
      fromShareToken: "tok",
      stops: [{ name: "Injected", nights: 99 }],
    });

    expect(routeStopsFromShareMock).toHaveBeenCalledWith("tok");
    expect(tripCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sourceShareLinkId: "link-1" }) }),
    );
    expect(stopCreateMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: "trip-9", name: "London", country: "England", countryCode: null,
        lat: 51.5, lng: -0.1, placeId: "ChIJLondon", nights: 5, arriveDate: null, departDate: null,
      }),
    });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(r).toEqual({ success: true, tripId: "trip-9", href: "/trips/japan-2026/plan" });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("caps a copied route at the New trip stop limit (30)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-9", name: "Long (my version)" });
    memberCreateMock.mockResolvedValue({});
    routeStopsFromShareMock.mockResolvedValue({
      linkId: "link-1",
      tripName: "Long",
      stops: Array.from({ length: 35 }, (_, i) => ({ name: `Stop ${i}`, country: "Italy", lat: 41, lng: 12, nights: 1 })),
    });
    await createTrip({ name: "Long (my version)", homeCurrency: "AUD", fromShareToken: "tok" });
    expect(stopCreateMock).toHaveBeenCalledTimes(30);
    expect(stopCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ name: "Stop 29" }) });
  });

  it("geocodes a copied stop without coordinates by name and country", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-9", name: "Paris (my version)" });
    memberCreateMock.mockResolvedValue({});
    geocodePlaceDetailedMock.mockResolvedValue({ name: "Paris, France", lat: 48.85, lng: 2.35, city: "Paris", country: "France", countryCode: "fr" });
    routeStopsFromShareMock.mockResolvedValue({
      linkId: "link-1",
      tripName: "Paris",
      stops: [{ name: "Paris", country: "France", lat: null, lng: null, nights: 3 }],
    });
    await createTrip({ name: "Paris (my version)", homeCurrency: "AUD", fromShareToken: "tok" });
    expect(geocodePlaceDetailedMock).toHaveBeenCalledWith("Paris, France");
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ lat: 48.85, lng: 2.35, countryCode: "fr" }) });
  });

  it("refuses a revoked token without creating a trip", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    routeStopsFromShareMock.mockResolvedValue(null);
    const result = await createTrip({ name: "X (my version)", homeCurrency: "AUD", fromShareToken: "gone" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.form?.[0]).toMatch(/isn't available any more/);
    expect(tripCreateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("leaves sourceShareLinkId unset without a token", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-123", name: "Japan 2026" });
    memberCreateMock.mockResolvedValue({});
    const r = await createTrip(VALID_INPUT);
    expect(r).toEqual({ success: true, tripId: "trip-123", href: "/trips/japan-2026" });
    expect(routeStopsFromShareMock).not.toHaveBeenCalled();
    expect(tripCreateMock.mock.calls[0][0].data.sourceShareLinkId ?? null).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// updateTrip
// ---------------------------------------------------------------------------

describe("updateTrip", () => {
  // The merge now reads the row first (`if (!before) notFound()`); an empty
  // object is a truthy "found" row whose fields all read as undefined, the
  // same as the old implicit default when a test left this mock unset.
  beforeEach(() => {
    tripFindUniqueMock.mockResolvedValue({});
  });

  it("is access-checked — calls requireTripAccess with the tripId", async () => {
    tripUpdateMock.mockResolvedValue({});

    await updateTrip(TRIP_ID, VALID_INPUT);

    expect(requireTripAccessMock).toHaveBeenCalledOnce();
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, tripUpdateMock);
  });

  it("updates the trip and returns success on valid input", async () => {
    tripUpdateMock.mockResolvedValue({});

    const result = await updateTrip(TRIP_ID, VALID_INPUT);

    expect(result.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledOnce();
    expect(tripUpdateMock).toHaveBeenCalledWith({
      where: { id: TRIP_ID },
      data: expect.objectContaining({
        name: "Japan 2026",
        startDate: "2026-03-01",
        endDate: "2026-03-14",
        homeCurrency: "AUD",
      }),
    });
  });

  it("revalidates the trip's trip scope after updating", async () => {
    tripUpdateMock.mockResolvedValue({});

    await updateTrip(TRIP_ID, VALID_INPUT);

    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });

  it("setting a start date clears the rough month (CONTEXT.md Rough month)", async () => {
    tripUpdateMock.mockResolvedValue({});
    await updateTrip(TRIP_ID, VALID_INPUT);
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: expect.objectContaining({ roughMonth: null }) });
  });

  it("saving without a start date leaves the rough month alone", async () => {
    tripUpdateMock.mockResolvedValue({});
    await updateTrip(TRIP_ID, { name: "Japan", homeCurrency: "AUD" });
    expect(tripUpdateMock.mock.calls[0][0].data).not.toHaveProperty("roughMonth");
  });

  it("returns validation error on empty name", async () => {
    const result = await updateTrip(TRIP_ID, { ...VALID_INPUT, name: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.name).toBeDefined();
    }
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("returns validation error when endDate is before startDate", async () => {
    const result = await updateTrip(TRIP_ID, {
      ...VALID_INPUT,
      startDate: "2026-03-14",
      endDate: "2026-03-01",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.endDate).toBeDefined();
    }
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("returns validation error for unknown currency", async () => {
    const result = await updateTrip(TRIP_ID, {
      ...VALID_INPUT,
      homeCurrency: "ZZZ",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.homeCurrency).toBeDefined();
    }
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("geocodes homeName and stores coords on update", async () => {
    geocodePlaceDetailedMock.mockResolvedValueOnce({
      name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
    });
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: null });
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    const result = await updateTrip("t1", {
      name: "Europe 2026", homeCurrency: "AUD", homeName: "Sydney", roundTrip: false,
    });

    expect(result.success).toBe(true);
    expect(geocodePlaceDetailedMock).toHaveBeenCalledWith("Sydney");
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        homeName: "Sydney", homeLat: -33.86, homeLng: 151.2, homeCountryCode: "au", roundTrip: false,
      }),
    }));
  });

  it("updateTrip with a picked home stores homePlaceId and skips geocoding", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeCountryCode: "au", homeTimezone: "Australia/Brisbane" });
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney", homePlaceId: "sydney-id", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au" });

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ homeName: "Sydney", homePlaceId: "sydney-id", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au", homeTimezone: "Australia/Sydney" }),
    }));
  });

  it("a picked home stores its region, and a new pick without one clears it", async () => {
    tripFindUniqueMock.mockResolvedValue({ homeName: "Brisbane", homeCountryCode: "au", homeTimezone: "Australia/Brisbane" });
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney", homePlaceId: "sydney-id", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au", homeRegion: "New South Wales" });
    expect(tripUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ homeRegion: "New South Wales" }) }));

    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Singapore", homePlaceId: "sg-id", homeLat: 1.3, homeLng: 103.8, homeCountryCode: "sg" });
    expect(tripUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ homeRegion: null }) }));
  });

  it("a renamed home takes the lookup's region; an emptied home clears it", async () => {
    geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au", region: "New South Wales", placeId: "sydney-id", address: null });
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: null });
    tripUpdateMock.mockResolvedValue({ id: "t1" });
    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" });
    expect(tripUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ homeRegion: "New South Wales" }) }));

    tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney" });
    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "" });
    expect(tripUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ homeRegion: null }) }));
  });

  describe("Home address", () => {
    const BASE = { name: "T", homeCurrency: "AUD" };
    const placeAt = (lat: number, lng: number) => ({ name: "1 Test St", lat, lng, city: null, country: null, countryCode: "au", region: null, placeId: "p1", address: null });

    it("geocodes a typed address and stores its text and point, leaving the Home base alone", async () => {
      geocodePlaceDetailedMock.mockResolvedValueOnce(placeAt(-28, 153.4));
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeAddress: null, homeAddressLat: null, homeAddressLng: null });
      tripUpdateMock.mockResolvedValue({});
      const result = await updateTrip("t1", { ...BASE, homeAddress: "1 Test St, Southport QLD" });
      expect(result.success).toBe(true);
      expect(geocodePlaceDetailedMock).toHaveBeenCalledWith("1 Test St, Southport QLD");
      const data = tripUpdateMock.mock.calls.at(-1)![0].data;
      expect(data).toMatchObject({ homeAddress: "1 Test St, Southport QLD", homeAddressLat: -28, homeAddressLng: 153.4 });
      expect(data).not.toHaveProperty("homeLat");
      expect(data).not.toHaveProperty("homeName");
    });

    it("stores a picked address's own point without looking it up", async () => {
      geocodePlaceDetailedMock.mockClear();
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeAddress: null, homeAddressLat: null, homeAddressLng: null });
      tripUpdateMock.mockResolvedValue({});
      const result = await updateTrip("t1", { ...BASE, homeAddress: "1 Test St, Southport QLD", homeAddressPlaceId: "ChIJHouse", homeAddressLat: -27.97, homeAddressLng: 153.41 });
      expect(result.success).toBe(true);
      expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
      expect(tripUpdateMock.mock.calls.at(-1)![0].data).toMatchObject({ homeAddress: "1 Test St, Southport QLD", homeAddressLat: -27.97, homeAddressLng: 153.41 });
    });

    it("keeps the stored point when the address text is unchanged", async () => {
      geocodePlaceDetailedMock.mockClear();
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeAddress: "1 Test St", homeAddressLat: -28, homeAddressLng: 153.4 });
      tripUpdateMock.mockResolvedValue({});
      await updateTrip("t1", { ...BASE, homeAddress: "1 Test St" });
      expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
      expect(tripUpdateMock.mock.calls.at(-1)![0].data).toMatchObject({ homeAddress: "1 Test St", homeAddressLat: -28, homeAddressLng: 153.4 });
    });

    it("answers a homeAddress field error when the lookup finds nothing, and writes nothing", async () => {
      geocodePlaceDetailedMock.mockResolvedValueOnce(null);
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeAddress: null, homeAddressLat: null, homeAddressLng: null });
      tripUpdateMock.mockClear();
      const result = await updateTrip("t1", { ...BASE, homeAddress: "zzzz" });
      expect(result).toMatchObject({ success: false, errors: { homeAddress: [expect.any(String)] } });
      expect(tripUpdateMock).not.toHaveBeenCalled();
    });

    it.each([[null], [""]])("clears text and both coordinates for %j", async (cleared) => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeAddress: "1 Test St", homeAddressLat: -28, homeAddressLng: 153.4 });
      tripUpdateMock.mockResolvedValue({});
      await updateTrip("t1", { ...BASE, homeAddress: cleared });
      expect(tripUpdateMock.mock.calls.at(-1)![0].data).toMatchObject({ homeAddress: null, homeAddressLat: null, homeAddressLng: null });
    });

    it("leaves the address alone when it is not sent", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeAddress: "1 Test St", homeAddressLat: -28, homeAddressLng: 153.4 });
      tripUpdateMock.mockResolvedValue({});
      await updateTrip("t1", BASE);
      const data = tripUpdateMock.mock.calls.at(-1)![0].data;
      expect(data).not.toHaveProperty("homeAddress");
      expect(data).not.toHaveProperty("homeAddressLat");
    });
  });

  it("renames the Home base only when asked to, leaving its point, country and zone", async () => {
    geocodePlaceDetailedMock.mockClear();
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Brisbane", homeTimezone: "Australia/Brisbane", homeCountryCode: "au" });
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Home" }, { renameHomeOnly: true });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    const data = tripUpdateMock.mock.calls.at(-1)![0].data;
    expect(data.homeName).toBe("Home");
    for (const key of ["homeLat", "homeLng", "homeCountryCode", "homeRegion", "homePlaceId", "homeTimezone"]) expect(data).not.toHaveProperty(key);
  });

  it("createTrip stores a picked home's region, else the lookup's", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripCreateMock.mockResolvedValue({ id: "trip-1", name: "Oz" });
    memberCreateMock.mockResolvedValue({});
    await createTrip({ name: "Oz", homeCurrency: "AUD", homePlaceId: "picked-id", homeName: "Sydney", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au", homeRegion: "New South Wales" });
    expect(tripCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ homeRegion: "New South Wales" }) });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au", region: "New South Wales", placeId: "s", address: null });
    await createTrip({ name: "Oz", homeCurrency: "AUD", homeName: "Sydney" });
    expect(tripCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ homeRegion: "New South Wales" }) });
  });

  it("a pick that keeps the home's name still replaces its place", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney", homeCountryCode: "au", homeTimezone: "Australia/Sydney" });
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney", homePlaceId: "sydney-id", homeLat: -33.87, homeLng: 151.21, homeCountryCode: "au" });

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ homePlaceId: "sydney-id", homeLat: -33.87, homeLng: 151.21 }),
    }));
  });

  it("a renamed home stores the found homePlaceId", async () => {
    geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au", placeId: "sydney-id", address: null });
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: null });
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" });

    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ homePlaceId: "sydney-id" }) }));
  });

  it("clears home coords when homeName is emptied", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney" });
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "" });

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ homeName: null, homeLat: null, homeLng: null, homeCountryCode: null, homePlaceId: null }),
    }));
  });

  it("name unchanged → coords untouched (not geocoded, coord fields omitted)", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney" });
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" });

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    // coord fields must NOT be present in the update data
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ homeLat: expect.anything() }),
    }));
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ homeLng: expect.anything() }),
    }));
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ homeCountryCode: expect.anything() }),
    }));
  });

  it("homeName key absent (undefined) → home base left unchanged (no geocode, homeName + coords omitted from update)", async () => {
    tripUpdateMock.mockResolvedValue({ id: "t1" });

    // Do NOT include the homeName key in the input object at all.
    const inputWithoutHomeName: Parameters<typeof updateTrip>[1] = {
      name: "T",
      homeCurrency: "AUD",
      // homeName intentionally absent
    };

    const result = await updateTrip("t1", inputWithoutHomeName);

    expect(result.success).toBe(true);
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    // homeName + coord fields must NOT appear in the update payload
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ homeName: expect.anything() }),
    }));
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ homeLat: expect.anything() }),
    }));
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ homeLng: expect.anything() }),
    }));
    expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ homeCountryCode: expect.anything() }),
    }));
  });

  describe("homeTimezone", () => {
    it("home base cleared (homeName: \"\") → homeTimezone: null", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney", homeCountryCode: "au", homeTimezone: "Australia/Sydney" });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: null }),
      }));
    });

    it("homeTimezone sent (non-empty), home base stays set, name unchanged → the sent value", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney", homeCountryCode: "au", homeTimezone: "Australia/Sydney" });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney", homeTimezone: "Australia/Brisbane" });

      expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Brisbane" }),
      }));
    });

    it("homeTimezone sent (non-empty) also wins on a name change", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Paris", homeCountryCode: "fr", homeTimezone: "Europe/Paris" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney", homeTimezone: "Australia/Brisbane" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Brisbane" }),
      }));
    });

    it("name changed, geocoded country ≠ before.homeCountryCode → guesses the new country's zone", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Paris", homeCountryCode: "fr", homeTimezone: "Europe/Paris" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Sydney" }),
      }));
    });

    it("returns the Home zone the Trip now has: the re-derived one after a rename, the kept one otherwise", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Paris", homeCountryCode: "fr", homeTimezone: "Europe/Paris" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });
      expect(await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" })).toMatchObject({ success: true, homeTimezone: "Australia/Sydney" });

      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Paris", homeCountryCode: "fr", homeTimezone: "Europe/Paris" });
      expect(await updateTrip("t1", { name: "T2", homeCurrency: "AUD" })).toMatchObject({ success: true, homeTimezone: "Europe/Paris" });
    });

    it("name changed, same country, but before.homeTimezone was null → guesses anyway", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Gold Coast", homeCountryCode: "au", homeTimezone: null });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Sydney" }),
      }));
    });

    it("name changed, same country → the zone at the new point (F3; ADR 0030 amended 2026-10-16)", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Gold Coast", homeCountryCode: "au", homeTimezone: "Australia/Brisbane" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Sydney" }),
      }));
    });

    it("name changed to Brisbane from Sydney → Australia/Brisbane, the bug F3 fixes", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney", homeCountryCode: "au", homeTimezone: "Australia/Sydney" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Brisbane", lat: -27.47, lng: 153.03, city: "Brisbane", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Brisbane" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Brisbane" }),
      }));
    });

    it("name changed, the new place gives no zone and the country is unchanged → kept (omitted)", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Somewhere", homeCountryCode: null, homeTimezone: "Pacific/Fiji" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Mid-ocean", lat: 0, lng: -30, city: null, country: null, countryCode: null });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Mid-ocean" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.not.objectContaining({ homeTimezone: expect.anything() }),
      }));
    });

    it("name changed, the new place gives no zone and the country changed → cleared", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Paris", homeCountryCode: "fr", homeTimezone: "Europe/Paris" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Mid-ocean", lat: 0, lng: -30, city: null, country: null, countryCode: null });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Mid-ocean" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: null }),
      }));
    });

    it("name changed within the same zone → the zone is not rewritten (omitted), so nothing reads it as a change", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney", homeCountryCode: "au", homeTimezone: "Australia/Sydney" });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Bondi", lat: -33.89, lng: 151.27, city: "Sydney", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Bondi" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.not.objectContaining({ homeTimezone: expect.anything() }),
      }));
    });

    it("homeName key absent and no homeTimezone sent → unchanged (omitted)", async () => {
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.not.objectContaining({ homeTimezone: expect.anything() }),
      }));
    });

    it("homeName key absent but homeTimezone sent, home base already set → writes it", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Sydney", homeCountryCode: "au", homeTimezone: "Australia/Sydney" });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeTimezone: "Australia/Brisbane" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Brisbane" }),
      }));
    });

    it("homeTimezone sent while no Home base exists before or after → ignored (omitted)", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: null, homeCountryCode: null, homeTimezone: null });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeTimezone: "Australia/Brisbane" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.not.objectContaining({ homeTimezone: expect.anything() }),
      }));
    });

    it("name changed, geocode fails → keeps the existing zone (omitted)", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: "Gold Coast", homeCountryCode: "au", homeTimezone: "Australia/Brisbane" });
      geocodePlaceDetailedMock.mockResolvedValueOnce(null);
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Nowheresville" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.not.objectContaining({ homeTimezone: expect.anything() }),
      }));
    });

    it("home base set for the first time via a rename (before.homeName null) → guesses from the geocoded country", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ homeName: null, homeCountryCode: null, homeTimezone: null });
      geocodePlaceDetailedMock.mockResolvedValueOnce({
        name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au",
      });
      tripUpdateMock.mockResolvedValue({ id: "t1" });

      await updateTrip("t1", { name: "T", homeCurrency: "AUD", homeName: "Sydney" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ homeTimezone: "Australia/Sydney" }),
      }));
    });
  });

  describe("a Home timezone change keeps Home-end local times (F5)", () => {
    const home = { name: "T", homeCurrency: "AUD", homeName: "Gold Coast", homeCountryCode: "au", homeTimezone: "Australia/Sydney" };

    it("re-files Home ends in the transaction that writes the zone, after the write", async () => {
      tripFindUniqueMock.mockResolvedValueOnce(home);
      tripUpdateMock.mockResolvedValue({});
      refileHomeEndsTxMock.mockResolvedValueOnce(2);

      await updateTrip("t1", { homeTimezone: "Australia/Brisbane" });

      expect(refileHomeEndsTxMock).toHaveBeenCalledWith(expect.anything(), "t1", "Australia/Sydney", "Australia/Brisbane");
      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ homeTimezone: "Australia/Brisbane" }) }));
      expect(tripUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(refileHomeEndsTxMock.mock.invocationCallOrder[0]);
      expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "t1", null);
      expect(refileHomeEndsTxMock.mock.invocationCallOrder[0]).toBeLessThan(growTripEndTxMock.mock.invocationCallOrder[0]);
    });

    it("CF-04: a zone move with the end date re-sent unchanged may grow the soft end", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ ...home, startDate: "2026-12-01", endDate: "2026-12-10" });
      tripUpdateMock.mockResolvedValue({});

      await updateTrip("t1", { homeTimezone: "Australia/Brisbane", startDate: "2026-12-01", endDate: "2026-12-10" });

      expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "t1", null);
    });

    it("CF-04: a zone move in the same save that pulls the end date in does not re-grow it", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ ...home, startDate: "2026-12-01", endDate: "2026-12-10" });
      tripUpdateMock.mockResolvedValue({});

      await updateTrip("t1", { homeTimezone: "Australia/Brisbane", startDate: "2026-12-01", endDate: "2026-12-08" });

      expect(tripUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ endDate: "2026-12-08" }) }));
      expect(refileHomeEndsTxMock).toHaveBeenCalled();
      expect(growTripEndTxMock).not.toHaveBeenCalled();
    });

    it("records one Activity line that says the times were kept", async () => {
      tripFindUniqueMock.mockResolvedValueOnce(home);
      tripUpdateMock.mockResolvedValue({});
      refileHomeEndsTxMock.mockResolvedValueOnce(2);

      await updateTrip("t1", { homeTimezone: "Australia/Brisbane" });

      expect(recordActivityMock).toHaveBeenCalledOnce();
      expect(recordActivityMock).toHaveBeenCalledWith({
        tripId: "t1",
        verb: "UPDATED",
        entityType: "TRANSPORT",
        entityId: null,
        entityLabel: "Home timezone",
        changes: { summary: "changed the Home timezone to Australia/Brisbane; Home-end times kept as local times" },
        surpriseOf: null,
      });
    });

    it("no Home-end time moved → the line names the zone only", async () => {
      tripFindUniqueMock.mockResolvedValueOnce(home);
      tripUpdateMock.mockResolvedValue({});
      refileHomeEndsTxMock.mockResolvedValueOnce(0);

      await updateTrip("t1", { homeTimezone: "Australia/Brisbane" });

      expect(recordActivityMock).toHaveBeenCalledWith(expect.objectContaining({
        changes: { summary: "changed the Home timezone to Australia/Brisbane" },
      }));
    });

    it("null → a guessed zone (rename) re-files from no zone", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ ...home, homeTimezone: null });
      geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Sydney", lat: -33.86, lng: 151.2, city: "Sydney", country: "Australia", countryCode: "au" });
      tripUpdateMock.mockResolvedValue({});

      await updateTrip("t1", { homeName: "Sydney" });

      const written = (tripUpdateMock.mock.calls[0][0] as { data: { homeTimezone: string } }).data.homeTimezone;
      expect(written).toEqual(expect.any(String));
      expect(refileHomeEndsTxMock).toHaveBeenCalledWith(expect.anything(), "t1", null, written);
    });

    it("clearing the Home base re-files to no zone", async () => {
      tripFindUniqueMock.mockResolvedValueOnce(home);
      tripUpdateMock.mockResolvedValue({});
      refileHomeEndsTxMock.mockResolvedValueOnce(1);

      await updateTrip("t1", { homeName: "" });

      expect(refileHomeEndsTxMock).toHaveBeenCalledWith(expect.anything(), "t1", "Australia/Sydney", null);
      expect(recordActivityMock).toHaveBeenCalledWith(expect.objectContaining({
        changes: { summary: "cleared the Home timezone; Home-end times kept as local times" },
      }));
    });

    it("re-sending the zone the Trip already has changes nothing: no re-file, no Activity, no extra transaction", async () => {
      tripFindUniqueMock.mockResolvedValueOnce(home);
      tripUpdateMock.mockResolvedValue({});

      await updateTrip("t1", { homeTimezone: "Australia/Sydney" });

      expect(refileHomeEndsTxMock).not.toHaveBeenCalled();
      expect(recordActivityMock).not.toHaveBeenCalled();
      // Only the slug transaction runs.
      expect(transactionMock).toHaveBeenCalledOnce();
    });

    it("a save that leaves the zone alone (key omitted) does not re-file", async () => {
      tripFindUniqueMock.mockResolvedValueOnce(home);
      tripUpdateMock.mockResolvedValue({});

      await updateTrip("t1", { name: "Renamed" });

      expect(refileHomeEndsTxMock).not.toHaveBeenCalled();
      expect(recordActivityMock).not.toHaveBeenCalled();
    });

    it("a zone change with new dates runs both in one transaction", async () => {
      tripFindUniqueMock.mockResolvedValueOnce({ ...home, startDate: "2026-12-01", endDate: "2026-12-20" });
      tripUpdateMock.mockResolvedValue({});

      await updateTrip("t1", { homeTimezone: "Australia/Brisbane", startDate: "2026-12-02", endDate: "2026-12-21" });

      expect(refileHomeEndsTxMock).toHaveBeenCalledOnce();
      expect(scheduleLoneStopTxMock).toHaveBeenCalledWith(expect.anything(), "t1", null, "follow");
      // One transaction for the trip write + re-file + lone-Stop rule, one for the slug.
      expect(transactionMock).toHaveBeenCalledTimes(2);
    });
  });

  it("re-derives the slug from the saved name on every save and returns it (a rename moves it; an unchanged name keeps it)", async () => {
    tripUpdateMock.mockResolvedValue({});
    assignTripSlugMock.mockResolvedValueOnce("new-name");
    const res = await updateTrip(TRIP_ID, { ...VALID_INPUT, name: "New name" });
    expect(assignTripSlugMock).toHaveBeenCalledWith(expect.anything(), TRIP_ID, "New name");
    expect(res).toMatchObject({ success: true, slug: "new-name" });
  });

  it("updateTrip with changed dates follows for the real plan and every Fork, in one transaction (ADR 0073)", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ startDate: "2026-11-04", endDate: "2026-11-05", homeName: null });
    forkFindManyMock.mockResolvedValueOnce([{ id: "forkA" }, { id: "forkB" }]);
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("trip1", { name: "Cairns Work", homeCurrency: "AUD", startDate: "2026-11-10", endDate: "2026-11-12" });
    expect(forkFindManyMock).toHaveBeenCalledWith({ where: { tripId: "trip1" }, select: { id: true } });
    expect(scheduleLoneStopTxMock).toHaveBeenCalledTimes(3);
    expect(scheduleLoneStopTxMock).toHaveBeenCalledWith(expect.anything(), "trip1", null, "follow");
    expect(scheduleLoneStopTxMock).toHaveBeenCalledWith(expect.anything(), "trip1", "forkA", "follow");
    expect(scheduleLoneStopTxMock).toHaveBeenCalledWith(expect.anything(), "trip1", "forkB", "follow");
    // The Trip's new dates are written before the rule reads them.
    expect(tripUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(scheduleLoneStopTxMock.mock.invocationCallOrder[0]);
  });

  it("updateTrip that clears the dates still runs the follow rule (a change is a change)", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ startDate: "2026-11-04", endDate: "2026-11-05", homeName: null });
    tripUpdateMock.mockResolvedValue({});
    // Under PATCH an omitted date keeps it — clearing takes an explicit null
    // (or "", the settings form's empty date input), same as any other field.
    await updateTrip("trip1", { name: "Cairns Work", homeCurrency: "AUD", startDate: null, endDate: null });
    expect(scheduleLoneStopTxMock).toHaveBeenCalledWith(expect.anything(), "trip1", null, "follow");
  });

  it("updateTrip with unchanged dates does not run the rule", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ startDate: "2026-11-04", endDate: "2026-11-05", homeName: null });
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("trip1", { name: "Renamed", homeCurrency: "AUD", startDate: "2026-11-04", endDate: "2026-11-05" });
    expect(tripUpdateMock).toHaveBeenCalledOnce();
    expect(scheduleLoneStopTxMock).not.toHaveBeenCalled();
    expect(forkFindManyMock).not.toHaveBeenCalled();
  });

  it("updateTrip on a date-less Trip saved still date-less does not run the rule", async () => {
    tripFindUniqueMock.mockResolvedValueOnce({ startDate: null, endDate: null, homeName: null });
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("trip1", { name: "Someday", homeCurrency: "AUD" });
    expect(scheduleLoneStopTxMock).not.toHaveBeenCalled();
  });

  it("assigns the slug after the name is written", async () => {
    tripUpdateMock.mockResolvedValue({});
    await updateTrip(TRIP_ID, VALID_INPUT);
    expect(tripUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(assignTripSlugMock.mock.invocationCallOrder[0]);
  });
});

// ---------------------------------------------------------------------------
// updateTrip — PATCH merge (ADR 0075), moved here from the MCP tool
// ---------------------------------------------------------------------------

describe("updateTrip (PATCH, ADR 0075)", () => {
  const row = {
    name: "Old name", startDate: "2026-01-01", endDate: "2026-01-10", hardEndDate: "2026-01-15",
    homeCurrency: "GBP", homeName: "Leeds", homeCountryCode: "gb", homeTimezone: "Europe/London",
  };
  beforeEach(() => tripFindUniqueMock.mockResolvedValue(row));

  it("with only name keeps dates, the Hard end date and the currency, and leaves the home base untouched", async () => {
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("trip-1", { name: "New name" });
    const { data } = tripUpdateMock.mock.calls[0][0];
    expect(data).toMatchObject({
      name: "New name", startDate: "2026-01-01", endDate: "2026-01-10", hardEndDate: "2026-01-15", homeCurrency: "GBP",
    });
    expect(data).not.toHaveProperty("homeName");
    expect(data).not.toHaveProperty("homeTimezone");
    expect(data).not.toHaveProperty("roundTrip");
  });

  it("a name-only patch is not a date change (the lone-Stop rule does not run)", async () => {
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("trip-1", { name: "New name" });
    expect(scheduleLoneStopTxMock).not.toHaveBeenCalled();
  });

  it('explicit null (or the form\'s "") clears a date', async () => {
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("trip-1", { hardEndDate: null });
    expect(tripUpdateMock.mock.calls[0][0].data).toMatchObject({ hardEndDate: null, startDate: "2026-01-01" });
    tripUpdateMock.mockClear();
    await updateTrip("trip-1", { hardEndDate: "" });
    expect(tripUpdateMock.mock.calls[0][0].data).toMatchObject({ hardEndDate: null });
  });

  it("homeTimezone alone is written for an existing Home base", async () => {
    tripUpdateMock.mockResolvedValue({});
    await updateTrip("trip-1", { homeTimezone: "Australia/Brisbane" });
    expect(tripUpdateMock.mock.calls[0][0].data).toMatchObject({ homeTimezone: "Australia/Brisbane", name: "Old name" });
  });
});

// ---------------------------------------------------------------------------
// deleteTrip
// ---------------------------------------------------------------------------

describe("deleteTrip", () => {
  it("is access-checked — calls requireTripAccess with the tripId", async () => {
    // owner role — will succeed
    tripUpdateMock.mockResolvedValue({});

    await expect(deleteTrip(TRIP_ID)).rejects.toThrow("NEXT_REDIRECT");

    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, tripUpdateMock);
  });

  it("deleteTrip stamps deletedAt instead of deleting, and schedules no blobs", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      membership: { role: "owner" },
    });
    tripUpdateMock.mockResolvedValue({});

    await deleteTrip(TRIP_ID).catch(() => {}); // redirect throws

    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { deletedAt: expect.any(Date) } });
    expect(tripDeleteMock).not.toHaveBeenCalled();
    expect(scheduleBlobDeletionMock).not.toHaveBeenCalled();
  });

  it("redirects to /trips when caller is owner", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      membership: { role: "owner" },
    });
    tripUpdateMock.mockResolvedValue({});

    await expect(deleteTrip(TRIP_ID)).rejects.toThrow("NEXT_REDIRECT");

    expect(redirectMock).toHaveBeenCalledWith("/trips");
  });

  it("revalidates the trips list before redirecting", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      membership: { role: "owner" },
    });
    tripUpdateMock.mockResolvedValue({});

    await expect(deleteTrip(TRIP_ID)).rejects.toThrow("NEXT_REDIRECT");

    expect(revalidateTripsListMock).toHaveBeenCalledOnce();
  });

  it("returns a forbidden error and does NOT soft-delete when caller is a member (not owner)", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-2" },
      membership: { role: "member" },
    });

    const result = await deleteTrip(TRIP_ID);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors._?.[0]).toMatch(/owner/i);
    }
    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe("deleteTrip — admin override", () => {
  afterEach(() => {
    delete process.env.ADMIN_EMAILS;
  });

  it("lets a non-owner member delete when their email is in ADMIN_EMAILS", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "admin@example.com" },
      membership: { userId: "u1", role: "member" },
    });
    tripUpdateMock.mockResolvedValue({});

    await expect(deleteTrip(TRIP_ID)).rejects.toThrow("NEXT_REDIRECT");
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { deletedAt: expect.any(Date) } });
  });

  it("still refuses a non-owner member who is not an admin", async () => {
    delete process.env.ADMIN_EMAILS;
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "someone@example.com" },
      membership: { userId: "u2", role: "member" },
    });

    const result = await deleteTrip(TRIP_ID);
    expect(result).toEqual({
      success: false,
      errors: { _: ["Only the trip owner can delete the trip."] },
    });
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("still requires membership — an admin gets no bypass of requireTripAccess", async () => {
    // requireTripAccess notFound()s for non-members; deleteTrip must not
    // catch or route around that, so the rejection propagates.
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireTripAccessMock.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));

    await expect(deleteTrip("trip_someone_elses")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// restoreTrip
// ---------------------------------------------------------------------------

describe("restoreTrip", () => {
  it("refuses a non-owner member", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripMemberFindFirstMock.mockResolvedValue({ role: "member" });

    expect(await restoreTrip("t1")).toEqual({ success: false, errors: { _: ["Only the trip owner can restore the trip."] } });
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("refuses a caller with no membership at all", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripMemberFindFirstMock.mockResolvedValue(null);

    expect(await restoreTrip("t1")).toEqual({ success: false, errors: { _: ["Only the trip owner can restore the trip."] } });
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("clears deletedAt for the owner and returns the slug", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripMemberFindFirstMock.mockResolvedValue({ role: "owner" });
    tripUpdateMock.mockResolvedValue({ slug: "eu-trip" });

    expect(await restoreTrip("t1")).toEqual({ success: true, slug: "eu-trip" });
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: "t1" }, data: { deletedAt: null }, select: { slug: true } });
  });

  it("does not use requireTripAccess (which hides deleted Trips)", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripMemberFindFirstMock.mockResolvedValue({ role: "owner" });
    tripUpdateMock.mockResolvedValue({ slug: "eu-trip" });

    await restoreTrip("t1");

    expect(requireTripAccessMock).not.toHaveBeenCalled();
  });

  it("queries tripMember with the caller's userId and the given tripId", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripMemberFindFirstMock.mockResolvedValue({ role: "owner" });
    tripUpdateMock.mockResolvedValue({ slug: "eu-trip" });

    await restoreTrip("t1");

    expect(tripMemberFindFirstMock).toHaveBeenCalledWith({
      where: { tripId: "t1", userId: "user-1" },
      select: { role: true },
    });
  });

  it("revalidates the trips list on success", async () => {
    requireUserMock.mockResolvedValue({ id: "user-1", email: "you@example.com" });
    tripMemberFindFirstMock.mockResolvedValue({ role: "owner" });
    tripUpdateMock.mockResolvedValue({ slug: "eu-trip" });

    await restoreTrip("t1");

    expect(revalidateTripsListMock).toHaveBeenCalledOnce();
  });

  it("an admin (ADMIN_EMAILS) may restore without being the owner", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireUserMock.mockResolvedValue({ id: "user-1", email: "admin@example.com" });
    tripMemberFindFirstMock.mockResolvedValue({ role: "member" });
    tripUpdateMock.mockResolvedValue({ slug: "eu-trip" });

    expect(await restoreTrip("t1")).toEqual({ success: true, slug: "eu-trip" });

    delete process.env.ADMIN_EMAILS;
  });
});

// ---------------------------------------------------------------------------
// setTripHardEndDate
// ---------------------------------------------------------------------------

describe("setTripHardEndDate", () => {
  it("sets the hard end date and revalidates the trip's trip scope", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01" });
    tripUpdateMock.mockResolvedValue({});
    const r = await setTripHardEndDate(TRIP_ID, "2026-07-20");
    expect(r.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { hardEndDate: "2026-07-20" } });
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });

  it("clears the hard end date when given an empty value", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01" });
    tripUpdateMock.mockResolvedValue({});
    const r = await setTripHardEndDate(TRIP_ID, "");
    expect(r.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { hardEndDate: null } });
  });

  it("rejects a hard end date before the start date", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01" });
    const r = await setTripHardEndDate(TRIP_ID, "2026-06-30");
    expect(r.success).toBe(false);
    if (!r.success) expect(r.errors._?.[0]).toMatch(/on or after the start date/i);
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("rejects a malformed date", async () => {
    const r = await setTripHardEndDate(TRIP_ID, "not-a-date");
    expect(r.success).toBe(false);
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("returns a clean error when the trip no longer exists", async () => {
    tripFindUniqueMock.mockResolvedValue(null);
    const r = await setTripHardEndDate(TRIP_ID, "2026-07-20");
    expect(r.success).toBe(false);
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// duplicateTrip
// ---------------------------------------------------------------------------

describe("duplicateTrip", () => {
  it("creates a new trip + owner membership + invites co-travellers, and remaps children", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-1", email: "you@example.com" },
      membership: { userId: "user-1", role: "owner" },
    });
    userFindManyMock.mockResolvedValueOnce([{ id: "user-2", email: "co@example.com" }]);
    tripFindUniqueMock.mockResolvedValue({
      id: "src", name: "Europe 2026", homeCurrency: "AUD", drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
      members: [{ userId: "user-1", role: "owner" }, { userId: "user-2", role: "member" }],
      chapters: [{ id: "ch1", name: "Italy", colour: "rose", startDate: "2026-08-01", endDate: "2026-08-10", sortOrder: 0 }],
      stops: [
        { id: "s1", name: "Rome", country: "Italy", lat: 41.9, lng: 12.5, timezone: "Europe/Rome",
          arriveDate: "2026-08-01", departDate: "2026-08-04", nights: null, pinned: true,
          sortOrder: 0, chapterId: "ch1", chapterSortOrder: 0, notes: null },
        { id: "s2", name: "Florence", country: "Italy", lat: 43.8, lng: 11.2, timezone: "Europe/Rome",
          arriveDate: "2026-08-04", departDate: "2026-08-07", nights: null, pinned: false,
          sortOrder: 1, chapterId: "ch1", chapterSortOrder: 1, notes: null },
      ],
      items: [{ stopId: "s1", title: "Colosseum", category: "SIGHTSEEING", date: "2026-08-02", startTime: "09:00",
                endTime: null, lat: null, lng: null, countryCode: "it", address: null, link: null, booking: "B", notes: null }],
      transports: [{ fromStopId: "s1", toStopId: "s2", mode: "TRAIN", depPlace: "A", arrPlace: "B",
                     depAt: new Date("2026-08-04T08:00:00Z"), arrAt: new Date("2026-08-04T10:00:00Z"),
                     reference: "R1", notes: "n", depLat: 1, depLng: 2, arrLat: 3, arrLng: 4 }],
      checklistItems: [{ kind: "PRETRIP", text: "Passport", dueDate: "2026-07-01" }],
    });
    tripCreateMock.mockResolvedValue({ id: "new" });
    chapterCreateMock.mockResolvedValue({ id: "new-ch1" });
    stopCreateMock
      .mockResolvedValueOnce({ id: "new-s1" })
      .mockResolvedValueOnce({ id: "new-s2" });
    itemCreateMock.mockResolvedValue({ id: "new-i1" });
    transportCreateMock.mockResolvedValue({ id: "new-t1" });
    checklistItemCreateMock.mockResolvedValue({ id: "new-cl1" });

    assignTripSlugMock.mockResolvedValueOnce("copy-of-europe-2026");
    const result = await duplicateTrip("src", "Copy of Europe 2026");

    expect(result).toEqual({ success: true, tripId: "new", slug: "copy-of-europe-2026" });
    // A fresh slug from the copy's own name (ADR 0018 + 0064).
    expect(assignTripSlugMock).toHaveBeenCalledWith(expect.anything(), "new", "Copy of Europe 2026");
    expect(tripCreateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ name: "Copy of Europe 2026", homeCurrency: "AUD", createdById: "user-1" }),
    }));
    // Only the duplicator becomes a member of the copy — no co-traveller membership.
    expect(memberCreateMock).toHaveBeenCalledTimes(1);
    expect(memberCreateMock).toHaveBeenCalledWith({ data: { tripId: "new", userId: "user-1", role: "owner" } });
    // The co-traveller gets a pending Invite instead (ARCH-ADR-1).
    expect(userFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["user-2"] } } }),
    );
    expect(inviteCreateMock).toHaveBeenCalledTimes(1);
    expect(inviteCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: "new",
        email: "co@example.com",
        role: "member",
        token: expect.any(String),
        expiresAt: expect.any(Date),
      }),
    });
    // stops created rough (dates null), remapped to new chapter
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ tripId: "new", name: "Rome", arriveDate: null, departDate: null, chapterId: "new-ch1" }) });
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ tripId: "new", name: "Florence", arriveDate: null, departDate: null, chapterId: "new-ch1" }) });
    // item created unscheduled under the remapped stop, countryCode carried through
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ tripId: "new", stopId: "new-s1", date: null, booking: null, countryCode: "it" }) });
    // transport remapped to new stop ids, dates cleared, anchored after its
    // from-Stop on the copy (spec 2026-10-04 §D)
    expect(transportCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ tripId: "new", fromStopId: "new-s1", toStopId: "new-s2", anchorStopId: "new-s1", depAt: null, arrAt: null, reference: null }) });
    // checklist item copied with dates cleared and done reset
    expect(checklistItemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ tripId: "new", text: "Passport", done: false, dueDate: null, assignedToId: null }) });
    // Duplicate resets every date (CONTEXT.md "Day title" — "Dropped by
    // Duplicate") — DayTitle rows are never copied onto the new trip's stops.
    expect(dayTitleCreateMock).not.toHaveBeenCalled();
    expect(revalidateTripsListMock).toHaveBeenCalledOnce();
  });

  it("TB-05: duplicateTrip reads only the real plan's rows, so the copy has no Fork rows", async () => {
    tripFindUniqueMock.mockResolvedValue({
      id: "trip-1", name: "Europe 2026", homeCurrency: "AUD", drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
      members: [{ userId: "user-1", role: "owner" }],
      chapters: [], stops: [], items: [], transports: [], checklistItems: [],
    });
    tripCreateMock.mockResolvedValue({ id: "new" });

    await duplicateTrip("trip-1", "Copy");

    const call = tripFindUniqueMock.mock.calls.find((c) => c[0]?.include?.stops)?.[0];
    expect(call.include.stops).toEqual({ where: { forkId: null } });
    expect(call.include.items).toEqual({ where: { forkId: null } });
    expect(call.include.transports).toEqual({ where: { forkId: null } });
    expect(call.include.chapters).toEqual({ where: { forkId: null } });
  });

  it("IMPORTANT fix (round 1): normalises a mixed-case source member email before writing the Invite", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-1", email: "you@example.com" },
      membership: { userId: "user-1", role: "owner" },
    });
    // User.email is never normalised anywhere — simulate a co-traveller
    // whose account happens to have mixed casing.
    userFindManyMock.mockResolvedValueOnce([{ id: "user-2", email: "Co@Example.com" }]);
    tripFindUniqueMock.mockResolvedValue({
      id: "src", name: "Europe 2026", homeCurrency: "AUD", drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
      members: [{ userId: "user-1", role: "owner" }, { userId: "user-2", role: "member" }],
      chapters: [], stops: [], items: [], transports: [], checklistItems: [],
    });
    tripCreateMock.mockResolvedValue({ id: "new" });

    const result = await duplicateTrip("src", "Copy of Europe 2026");

    expect(result).toEqual({ success: true, tripId: "new", slug: "japan-2026" });
    expect(inviteCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: "co@example.com" }),
    });
  });

  it("ARCH-ADR-1: a source member whose email can't be resolved is skipped — no Invite and no membership", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-1", email: "you@example.com" },
      membership: { userId: "user-1", role: "owner" },
    });
    // db.user.findMany resolves nothing for user-2 — e.g. a deleted account.
    userFindManyMock.mockResolvedValueOnce([]);
    tripFindUniqueMock.mockResolvedValue({
      id: "src", name: "Europe 2026", homeCurrency: "AUD", drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
      members: [{ userId: "user-1", role: "owner" }, { userId: "user-2", role: "member" }],
      chapters: [], stops: [], items: [], transports: [], checklistItems: [],
    });
    tripCreateMock.mockResolvedValue({ id: "new" });

    const result = await duplicateTrip("src", "Copy of Europe 2026");

    expect(result).toEqual({ success: true, tripId: "new", slug: "japan-2026" });
    expect(memberCreateMock).toHaveBeenCalledTimes(1);
    expect(memberCreateMock).toHaveBeenCalledWith({ data: { tripId: "new", userId: "user-1", role: "owner" } });
    expect(inviteCreateMock).not.toHaveBeenCalled();
  });

  it("refuses a non-owner member — a Traveller cannot mint themselves a copy", async () => {
    // HG-12. requireTripAccess proves MEMBERSHIP, not role: before the guard
    // existed, this member sailed straight through to db.trip.findUnique and
    // came out the other side owning a full copy of someone else's trip.
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "user-2", email: "traveller@example.com" },
      membership: { userId: "user-2", role: "member" },
    });

    const result = await duplicateTrip("src", "Stolen copy");

    expect(result).toEqual({
      success: false,
      errors: { _: ["Only the trip owner can duplicate the trip."] },
    });
    // Nothing was even read, let alone written.
    expect(tripFindUniqueMock).not.toHaveBeenCalled();
    expect(tripCreateMock).not.toHaveBeenCalled();
    expect(memberCreateMock).not.toHaveBeenCalled();
  });

  it("denies when the caller lacks access", async () => {
    requireTripAccessMock.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));
    await expect(duplicateTrip("src", "x")).rejects.toThrow();
  });
});

describe("duplicateTrip — admin override", () => {
  afterEach(() => {
    delete process.env.ADMIN_EMAILS;
  });

  it("lets a non-owner member duplicate when their email is in ADMIN_EMAILS (ADR 0045)", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u-admin", email: "admin@example.com" },
      membership: { userId: "u-admin", role: "member" },
    });
    tripFindUniqueMock.mockResolvedValue({
      id: "src", name: "Europe 2026", homeCurrency: "AUD",
      drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
      members: [{ userId: "user-1", role: "owner" }],
      chapters: [], stops: [], items: [], transports: [], checklistItems: [],
    });
    tripCreateMock.mockResolvedValue({ id: "new" });

    const result = await duplicateTrip("src", "Admin copy");

    expect(result).toEqual({ success: true, tripId: "new", slug: "japan-2026" });
  });

  it("still requires membership — an admin gets no bypass of requireTripAccess", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireTripAccessMock.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));

    await expect(duplicateTrip("someone_elses", "x")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(tripCreateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// setChaptersEnabled
// ---------------------------------------------------------------------------

describe("setChaptersEnabled", () => {
  it("is access-checked — calls requireTripAccess with the tripId", async () => {
    tripUpdateMock.mockResolvedValue({});

    await setChaptersEnabled(TRIP_ID, true);

    expect(requireTripAccessMock).toHaveBeenCalledOnce();
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, tripUpdateMock);
  });

  it("enabling: updates the trip AND recomputes chapter spans for the real plan and every fork", async () => {
    tripUpdateMock.mockResolvedValue({});
    forkFindManyMock.mockResolvedValueOnce([{ id: "fork-1" }, { id: "fork-2" }]);

    const result = await setChaptersEnabled(TRIP_ID, true);

    expect(result.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledWith({
      where: { id: TRIP_ID },
      data: { chaptersEnabled: true },
    });

    // Real plan (forkId null) + every fork got recomputed.
    expect(recomputeChapterSpansMock).toHaveBeenCalledWith(expect.anything(), TRIP_ID, null);
    expect(recomputeChapterSpansMock).toHaveBeenCalledWith(expect.anything(), TRIP_ID, "fork-1");
    expect(recomputeChapterSpansMock).toHaveBeenCalledWith(expect.anything(), TRIP_ID, "fork-2");
    expect(recomputeChapterSpansMock).toHaveBeenCalledTimes(3);

    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: TRIP_ID,
        changes: { summary: "Turned chapters on" },
      }),
    );

    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });

  it("enabling with no forks: recomputes only the real plan", async () => {
    tripUpdateMock.mockResolvedValue({});
    forkFindManyMock.mockResolvedValueOnce([]);

    await setChaptersEnabled(TRIP_ID, true);

    expect(recomputeChapterSpansMock).toHaveBeenCalledTimes(1);
    expect(recomputeChapterSpansMock).toHaveBeenCalledWith(expect.anything(), TRIP_ID, null);
  });

  it("disabling: only updates the trip — no span recompute", async () => {
    tripUpdateMock.mockResolvedValue({});

    const result = await setChaptersEnabled(TRIP_ID, false);

    expect(result.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledWith({
      where: { id: TRIP_ID },
      data: { chaptersEnabled: false },
    });
    expect(recomputeChapterSpansMock).not.toHaveBeenCalled();
    expect(forkFindManyMock).not.toHaveBeenCalled();

    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: TRIP_ID,
        changes: { summary: "Turned chapters off" },
      }),
    );

    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });
});

// ---------------------------------------------------------------------------
// setForksEnabled
// ---------------------------------------------------------------------------

describe("setForksEnabled while What-if plans are hidden", () => {
  beforeEach(() => {
    whatIf.hidden = true;
  });
  afterEach(() => {
    whatIf.hidden = false;
  });

  it("refuses to turn it on and writes nothing", async () => {
    const result = await setForksEnabled(TRIP_ID, true);

    expect(result).toEqual({ success: false, errors: { _: ["What-if plans are switched off."] } });
    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("still turns it off", async () => {
    tripUpdateMock.mockResolvedValue({});

    const result = await setForksEnabled(TRIP_ID, false);

    expect(result.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { forksEnabled: false } });
  });
});

describe("setForksEnabled", () => {
  it("is access-checked — calls requireTripAccess with the tripId", async () => {
    tripUpdateMock.mockResolvedValue({});

    await setForksEnabled(TRIP_ID, true);

    expect(requireTripAccessMock).toHaveBeenCalledOnce();
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, tripUpdateMock);
  });

  it("enabling: flips the flag, logs 'Turned what-if plans on', revalidates the trip", async () => {
    tripUpdateMock.mockResolvedValue({});

    const result = await setForksEnabled(TRIP_ID, true);

    expect(result.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledWith({
      where: { id: TRIP_ID },
      data: { forksEnabled: true },
    });
    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: TRIP_ID,
        entityType: "FORK",
        changes: { summary: "Turned what-if plans on" },
      }),
    );
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });

  it("disabling: only flips the flag — existing Forks are left untouched", async () => {
    tripUpdateMock.mockResolvedValue({});

    const result = await setForksEnabled(TRIP_ID, false);

    expect(result.success).toBe(true);
    expect(tripUpdateMock).toHaveBeenCalledWith({
      where: { id: TRIP_ID },
      data: { forksEnabled: false },
    });
    expect(forkFindManyMock).not.toHaveBeenCalled();
    expect(recomputeChapterSpansMock).not.toHaveBeenCalled();
    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({ changes: { summary: "Turned what-if plans off" } }),
    );
  });
});

describe("setWhatsAroundEnabled", () => {
  it("is access-checked before the write", async () => {
    tripUpdateMock.mockResolvedValue({});

    await setWhatsAroundEnabled(TRIP_ID, true);

    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, tripUpdateMock);
  });

  it("sets the flag, revalidates the trip, and records no Activity", async () => {
    tripUpdateMock.mockResolvedValue({});

    const result = await setWhatsAroundEnabled(TRIP_ID, true);

    expect(result).toEqual({ success: true });
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { whatsAroundEnabled: true } });
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("clears the flag", async () => {
    tripUpdateMock.mockResolvedValue({});

    await setWhatsAroundEnabled(TRIP_ID, false);

    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { whatsAroundEnabled: false } });
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });
});

describe("setPackingListsOpen", () => {
  it("is access-checked before the write", async () => {
    tripUpdateMock.mockResolvedValue({});

    await setPackingListsOpen(TRIP_ID, false);

    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, tripUpdateMock);
  });

  it("lets any member set the flag and revalidates the trip and lists", async () => {
    tripUpdateMock.mockResolvedValue({});

    const result = await setPackingListsOpen(TRIP_ID, false);

    expect(result).toEqual({ success: true });
    expect(tripUpdateMock).toHaveBeenCalledWith({ where: { id: TRIP_ID }, data: { packingListsOpen: false } });
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "lists");
  });

  it.each([
    [false, "made packing lists private"],
    [true, "made packing lists open"],
  ])("open=%s records one Activity line: %s", async (open, summary) => {
    tripUpdateMock.mockResolvedValue({});

    await setPackingListsOpen(TRIP_ID, open);

    expect(recordActivityMock).toHaveBeenCalledTimes(1);
    expect(recordActivityMock).toHaveBeenCalledWith({
      tripId: TRIP_ID,
      verb: "UPDATED",
      entityType: "CHECKLIST_ITEM",
      entityId: null,
      entityLabel: "",
      changes: { summary },
    });
  });
});

// ---------------------------------------------------------------------------
// removeTripMember
// ---------------------------------------------------------------------------

describe("removeTripMember", () => {
  it("Surprise: reveals the removed Traveller's Surprises before their membership goes", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce({ email: "traveller@example.com" });

    await removeTripMember("t1", "u2");

    expect(revealSurprisesPlannedByMock).toHaveBeenCalledWith("t1", "u2");
    expect(revealSurprisesPlannedByMock.mock.invocationCallOrder[0]).toBeLessThan(memberDeleteManyMock.mock.invocationCallOrder[0]!);
  });

  it("Packing: deletes the removed Traveller's personal items and clears their ticks on the rest", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce({ email: "traveller@example.com" });

    await removeTripMember("t1", "u2");

    expect(checklistItemDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", kind: "PACKING", ownerId: "u2" } });
    expect(checklistItemUpdateManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", packedById: "u2" }, data: { packedById: null } });
  });

  it("Surprise: reveals nothing when the removal is refused", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    await removeTripMember("t1", "u3");

    expect(revealSurprisesPlannedByMock).not.toHaveBeenCalled();
  });

  it("ARCH-DAT-1: the owner can remove a Traveller", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce({ email: "traveller@example.com" });

    const result = await removeTripMember("t1", "u2");

    expect(result.success).toBe(true);
    expect(memberDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", userId: "u2" } });
  });

  it("ARCH-DAT-1: a plain Traveller cannot remove anyone else", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    const result = await removeTripMember("t1", "u3");

    expect(result.success).toBe(false);
    expect(memberDeleteManyMock).not.toHaveBeenCalled();
  });

  it("ARCH-DAT-1: the owner cannot remove themselves", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });

    const result = await removeTripMember("t1", "u1");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors._?.[0]).toMatch(/transfer/i);
    }
    expect(memberDeleteManyMock).not.toHaveBeenCalled();
  });

  it("deletes a pending Invite for the removed Traveller's email on this trip", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce({ email: "Traveller@Example.com" });

    await removeTripMember("t1", "u2");

    expect(userFindUniqueMock).toHaveBeenCalledWith({ where: { id: "u2" }, select: { email: true } });
    expect(inviteDeleteManyMock).toHaveBeenCalledWith({
      where: { tripId: "t1", email: "traveller@example.com", acceptedAt: null },
    });
  });

  it("still removes the membership row when the removed user can't be found for invite cleanup", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce(null);

    const result = await removeTripMember("t1", "u2");

    expect(result.success).toBe(true);
    expect(memberDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", userId: "u2" } });
    expect(inviteDeleteManyMock).not.toHaveBeenCalled();
  });

  it("revalidates the trip's travellers scope after removal", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce(null);

    await removeTripMember(TRIP_ID, "u2");

    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "travellers");
  });

  it("is access-checked BEFORE the mutation — the trap this action is the first to risk", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce(null);

    await removeTripMember(TRIP_ID, "u2");

    expectAccessCheckedBeforeWrite(requireTripAccessMock, memberDeleteManyMock);
    // requireTripAccess (the cache()-memoised guard) must be called exactly
    // once — a second call in the same request would read the stale,
    // pre-removal membership table (see lib/guards.ts's warning).
    expect(requireTripAccessMock).toHaveBeenCalledOnce();
  });

  it("lets an ADMIN_EMAILS operator remove a Traveller even without the owner role", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u-admin", email: "admin@example.com" },
      membership: { role: "member" },
    });
    userFindUniqueMock.mockResolvedValueOnce(null);

    const result = await removeTripMember("t1", "u2");

    expect(result.success).toBe(true);
    expect(memberDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", userId: "u2" } });
    delete process.env.ADMIN_EMAILS;
  });

  // I1 (final fix wave). The gate admits an ADMIN_EMAILS operator and the
  // self-check only ever protected the CALLER, so nothing stopped an admin
  // who is not the owner from removing the Trip's owner — leaving a Trip with
  // Travellers on it and no owner, which can never again be deleted,
  // duplicated, invited to, have a Stop deleted or a fork promoted, with no
  // ownership transfer to recover with.
  it("refuses to remove the trip's OWNER, even for an ADMIN_EMAILS operator", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u-admin", email: "admin@example.com" },
      membership: { role: "member" },
    });
    memberFindUniqueMock.mockResolvedValueOnce({ role: "owner" });

    const result = await removeTripMember("t1", "u-owner");

    expect(result).toEqual({
      success: false,
      errors: {
        _: ["You can't remove the trip's owner. A trip with no owner could never be deleted, duplicated or invited to again."],
      },
    });
    expect(memberDeleteManyMock).not.toHaveBeenCalled();
    expect(inviteDeleteManyMock).not.toHaveBeenCalled();
    delete process.env.ADMIN_EMAILS;
  });

  it("refuses to remove the trip's OWNER when another owner-role caller tries it", async () => {
    // Belt-and-braces: the self-check only fires when the target IS the
    // caller, so a second owner-role row (or a future transfer bug) must be
    // caught by the target's role, not by identity.
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    memberFindUniqueMock.mockResolvedValueOnce({ role: "owner" });

    const result = await removeTripMember("t1", "u-other-owner");

    expect(result.success).toBe(false);
    expect(memberDeleteManyMock).not.toHaveBeenCalled();
  });

  it("looks the target's role up by the (tripId, userId) membership key", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    userFindUniqueMock.mockResolvedValueOnce(null);

    await removeTripMember("t1", "u2");

    expect(memberFindUniqueMock).toHaveBeenCalledWith({
      where: { tripId_userId: { tripId: "t1", userId: "u2" } },
      select: { role: true },
    });
  });
});

// ---------------------------------------------------------------------------
// leaveTrip
// ---------------------------------------------------------------------------

describe("leaveTrip", () => {
  it("Surprise: reveals the leaver's Surprises before their membership goes", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    await leaveTrip("t1");

    expect(revealSurprisesPlannedByMock).toHaveBeenCalledWith("t1", "u2");
    expect(revealSurprisesPlannedByMock.mock.invocationCallOrder[0]).toBeLessThan(memberDeleteManyMock.mock.invocationCallOrder[0]!);
  });

  it("Packing: deletes the leaver's personal items and clears their ticks on the rest", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    await leaveTrip("t1");

    expect(checklistItemDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", kind: "PACKING", ownerId: "u2" } });
    expect(checklistItemUpdateManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", packedById: "u2" }, data: { packedById: null } });
  });

  it("Surprise: the owner's refused leave reveals nothing", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });

    await leaveTrip("t1");

    expect(revealSurprisesPlannedByMock).not.toHaveBeenCalled();
  });

  it("ARCH-DAT-1: a Traveller can leave", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    const result = await leaveTrip("t1");

    expect(result.success).toBe(true);
    expect(memberDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "t1", userId: "u2" } });
  });

  it("ARCH-DAT-1: the owner cannot leave without transferring ownership", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "owner@example.com" },
      membership: { role: "owner" },
    });

    const result = await leaveTrip("t1");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors._?.[0]).toMatch(/transfer/i);
    }
    expect(memberDeleteManyMock).not.toHaveBeenCalled();
  });

  it("deletes a pending Invite for the leaving Traveller's own email on this trip", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "Traveller@Example.com" },
      membership: { role: "member" },
    });

    await leaveTrip("t1");

    expect(inviteDeleteManyMock).toHaveBeenCalledWith({
      where: { tripId: "t1", email: "traveller@example.com", acceptedAt: null },
    });
  });

  it("revalidates the trip's travellers scope and the trips list after leaving", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    await leaveTrip(TRIP_ID);

    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "travellers");
    expect(revalidateTripsListMock).toHaveBeenCalledOnce();
  });

  it("is access-checked BEFORE the mutation, called exactly once (no stale re-check)", async () => {
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    await leaveTrip(TRIP_ID);

    expectAccessCheckedBeforeWrite(requireTripAccessMock, memberDeleteManyMock);
    expect(requireTripAccessMock).toHaveBeenCalledOnce();
  });
});

describe("updateTrip and the Costs", () => {
  it("changing the Home currency leaves every Cost's paid currency and paid amount as they were", async () => {
    const { db } = await import("@/lib/db");
    const cost = { update: vi.fn(), updateMany: vi.fn(), create: vi.fn(), createMany: vi.fn(), upsert: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() };
    Object.assign(db, { cost });
    tripFindUniqueMock.mockResolvedValue({ name: "Europe", homeCurrency: "AUD" });
    tripUpdateMock.mockResolvedValue({});
    try {
      expect((await updateTrip(TRIP_ID, { name: "Europe", homeCurrency: "GBP" })).success).toBe(true);
      const data = tripUpdateMock.mock.calls[0][0].data;
      expect(data.homeCurrency).toBe("GBP");
      expect(data).not.toHaveProperty("costs");
      for (const write of Object.values(cost)) expect(write).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(db, "cost");
    }
  });
});
