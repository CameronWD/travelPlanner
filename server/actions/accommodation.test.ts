import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REFUND_MESSAGES } from "@/lib/money/refund";
import { PAID_CURRENCY_MESSAGE } from "@/lib/money/paid-currency";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

/**
 * Tests for accommodation server actions.
 *
 * Mocks: lib/db, lib/guards, next/cache
 */

const {
  requireTripAccessMock,
  revalidateTripMock,
  geocodePlaceMock,
  accFindUniqueMock,
  accCreateMock,
  accUpdateMock,
  accDeleteMock,
  stopFindUniqueMock,
  tripFindUniqueMock,
  costFindManyMock,
  costCreateMock,
  costUpdateMock,
  costDeleteManyMock,
  attachmentFindManyMock,
  attachmentDeleteManyMock,
  noteDeleteManyMock,
  resolveRateForTripMock,
  persistRateMock,
  transactionMock,
} = vi.hoisted(() => {
  const costCreateMock = vi.fn().mockResolvedValue({ id: "cost-1" });
  const costUpdateMock = vi.fn().mockResolvedValue({ id: "cost-1" });
  const costDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const costFindManyMock = vi.fn().mockResolvedValue([]);
  const accDeleteMock = vi.fn();
  const attachmentFindManyMock = vi.fn().mockResolvedValue([]);
  const attachmentDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const noteDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  // ARCH-DAT-3 (fix round 1, I3): cleanupTargetSideDataTx runs for real here
  // (not stubbed below) and now schedules blob retention INSIDE the tx via
  // scheduleBlobDeletion(keys, tx) — the fake tx needs deletedBlob.createMany
  // so that call has somewhere real to land instead of silently erroring.
  const deletedBlobCreateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const transactionMock = vi.fn(async (arg: unknown) => {
    if (typeof arg === "function") {
      return (arg as (tx: unknown) => unknown)({
        accommodation: { delete: accDeleteMock },
        cost: {
          findMany: costFindManyMock,
          create: costCreateMock,
          update: costUpdateMock,
          deleteMany: costDeleteManyMock,
        },
        attachment: {
          findMany: attachmentFindManyMock,
          deleteMany: attachmentDeleteManyMock,
        },
        note: { deleteMany: noteDeleteManyMock },
        deletedBlob: { createMany: deletedBlobCreateManyMock },
        exchangeRate: { upsert: vi.fn().mockResolvedValue({}) },
      });
    }
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg;
  });

  return {
    requireTripAccessMock: vi.fn().mockResolvedValue({
      user: { id: "user-1" },
      membership: { role: "owner" },
    }),
    revalidateTripMock: vi.fn(),
    geocodePlaceMock: vi.fn().mockResolvedValue(null),
    accFindUniqueMock: vi.fn(),
    accCreateMock: vi.fn(),
    accUpdateMock: vi.fn(),
    accDeleteMock,
    stopFindUniqueMock: vi.fn(),
    tripFindUniqueMock: vi.fn().mockResolvedValue({ homeCurrency: "AUD" }),
    costFindManyMock,
    costCreateMock,
    costUpdateMock,
    costDeleteManyMock,
    attachmentFindManyMock,
    attachmentDeleteManyMock,
    noteDeleteManyMock,
    resolveRateForTripMock: vi.fn().mockResolvedValue({ rate: 0.6, persist: null }),
    persistRateMock: vi.fn().mockResolvedValue(undefined),
    transactionMock,
  };
});

const requireOutsideSurpriseMock = vi.hoisted(() => vi.fn().mockResolvedValue(null));
const insideSurpriseEntityIdsMock = vi.hoisted(() => vi.fn().mockResolvedValue([]));
// requireAccommodationAccess is now a thin adapter over requireRowAccess
// (Task 4) — forward to the same accFindUniqueMock/requireTripAccessMock/
// requireOutsideSurpriseMock every test already seeds, so existing
// mockResolvedValueOnce chains for the guard's own lookup keep working
// unchanged.
const requireRowAccessMock = vi.hoisted(() =>
  vi.fn(async () => {
    const row = await accFindUniqueMock();
    // Mirror the real guard's load → notFound() short-circuit: this file
    // never mocks next/navigation, so reach for the real notFound(), which
    // throws the same Error (message/digest "NEXT_HTTP_ERROR_FALLBACK;404")
    // production does.
    if (!row) {
      const { notFound } = await import("next/navigation");
      notFound();
    }
    const { user, membership } = await requireTripAccessMock(row.tripId);
    const surpriseOf = await requireOutsideSurpriseMock(user.id, { accommodationId: row.id });
    return { row, user, membership, surpriseOf };
  }),
);
// requirePlanAccess (ADR 0074 rule 1) — membership via the same
// requireTripAccessMock, and the validated plan is the forkId passed.
const requirePlanAccessMock = vi.hoisted(() =>
  vi.fn(async (tripId: string, forkId?: string | null) => {
    const { user, membership } = await requireTripAccessMock(tripId);
    return { user, membership, plan: forkId ?? null };
  }),
);
vi.mock("@/lib/guards", () => ({
  requireTripAccess: requireTripAccessMock,
  requirePlanAccess: requirePlanAccessMock,
  requireRowAccess: requireRowAccessMock,
}));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: revalidateTripMock }));
vi.mock("@/lib/geocode", () => ({ geocodePlaceDetailed: geocodePlaceMock }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/surprise-guard", () => ({
  requireOutsideSurprise: requireOutsideSurpriseMock,
  surpriseRootFor: vi.fn().mockResolvedValue(null),
  surpriseRootForEntity: vi.fn().mockResolvedValue(null),
  insideSurpriseEntityIds: insideSurpriseEntityIdsMock,
}));
vi.mock("@/lib/money/fx", () => ({
  resolveRateForTrip: resolveRateForTripMock,
  persistRate: persistRateMock,
}));
vi.mock("@/lib/db", () => ({
  db: {
    accommodation: {
      findUnique: accFindUniqueMock,
      create: accCreateMock,
      update: accUpdateMock,
      delete: accDeleteMock,
    },
    stop: {
      findUnique: stopFindUniqueMock,
    },
    trip: {
      findUnique: tripFindUniqueMock,
    },
    cost: {
      findMany: costFindManyMock,
      create: costCreateMock,
      update: costUpdateMock,
      deleteMany: costDeleteManyMock,
    },
    $transaction: transactionMock,
  },
}));

vi.mock("@/server/actions/target-cleanup", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/actions/target-cleanup")>();
  return {
    ...real,
    cleanupTargetSideData: vi.fn().mockResolvedValue(undefined),
    // cleanupTargetSideDataTx (real) now schedules blob retention inside the
    // tx itself — deleteBlobsBestEffort was deleted (fix round 1, I4).
  };
});

import {
  createAccommodation,
  updateAccommodation,
  deleteAccommodation,
} from "./accommodation";
import { recordActivity } from "@/lib/activity-record";

const VALID_INPUT = {
  stopId: "stop-1",
  name: "Grand Hotel",
  checkIn: "2026-07-01",
  checkOut: "2026-07-04",
};

beforeEach(() => {
  vi.clearAllMocks();
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
  // Default: accommodation lookup returns a real-plan row
  accFindUniqueMock.mockResolvedValue({ id: "acc-default", tripId: "trip-1", forkId: null });
  requireOutsideSurpriseMock.mockResolvedValue(null);
});

afterEach(() => {
  vi.clearAllMocks();
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
});

// ---------------------------------------------------------------------------
// createAccommodation
// ---------------------------------------------------------------------------

describe("plan-scope: createAccommodation with forkId", () => {
  it("creates accommodation in the given fork and writes forkId on the row", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-fork", tripId: "trip-1", forkId: "fork-9" });
    accCreateMock.mockResolvedValue({ id: "acc-9" });

    const result = await createAccommodation({ ...VALID_INPUT, stopId: "stop-fork" }, "fork-9");

    expect(result.success).toBe(true);
    expect(accCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: "fork-9" }),
    });
  });

  it("writes forkId: null on create when no forkId is passed (real plan)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });

    await createAccommodation(VALID_INPUT);

    expect(accCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: null }),
    });
  });

  it("rejects a stop from a different plan when forkId is passed", async () => {
    // Stop is real-plan (forkId: null) but we're creating in fork-9
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });

    const result = await createAccommodation(VALID_INPUT, "fork-9");

    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.stopId).toBeDefined();
    expect(accCreateMock).not.toHaveBeenCalled();
  });
});

describe("plan-scope: createAccommodation stop FK validation", () => {
  it("selects forkId when looking up the stop and rejects a fork stop", async () => {
    // A stop belonging to a fork (forkId non-null)
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: "fork-abc" });

    const result = await createAccommodation(VALID_INPUT);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.stopId).toBeDefined();
    }
    expect(accCreateMock).not.toHaveBeenCalled();
  });

  it("selects forkId in the stop lookup select clause", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });

    await createAccommodation(VALID_INPUT);

    expect(stopFindUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ forkId: true }),
      }),
    );
  });
});

describe("plan-scope: updateAccommodation stop FK validation", () => {
  it("selects forkId when looking up the stop and rejects a fork stop", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });
    // Stop belongs to trip but is a fork row
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: "fork-abc" });

    const result = await updateAccommodation("acc-1", VALID_INPUT);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.stopId).toBeDefined();
    }
    expect(accUpdateMock).not.toHaveBeenCalled();
  });
});

describe("createAccommodation", () => {
  it("creates and revalidates (tripId derived from stop)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });

    const result = await createAccommodation(VALID_INPUT);

    expect(result.success).toBe(true);
    expect(accCreateMock).toHaveBeenCalledOnce();
    expect(accCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: "trip-1",
        stopId: "stop-1",
        name: "Grand Hotel",
        checkIn: "2026-07-01",
        checkOut: "2026-07-04",
      }),
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("access-checks via the stop's tripId", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-2", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });

    await createAccommodation(VALID_INPUT);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-2", undefined);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, accCreateMock);
  });

  it("ADR 0074 rule 1: a forkId that is not this Trip's Fork is not found, nothing written", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: "fork-x" });
    requirePlanAccessMock.mockRejectedValueOnce(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));

    await expect(createAccommodation(VALID_INPUT, "fork-x")).rejects.toThrow(/404/);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-x");
    expect(accCreateMock).not.toHaveBeenCalled();
  });

  it("returns error when stop not found", async () => {
    stopFindUniqueMock.mockResolvedValue(null);

    const result = await createAccommodation(VALID_INPUT);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.stopId).toBeDefined();
    }
    expect(accCreateMock).not.toHaveBeenCalled();
  });

  it("returns validation error for missing name and does not write", async () => {
    const result = await createAccommodation({ ...VALID_INPUT, name: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.name).toBeDefined();
    }
    expect(accCreateMock).not.toHaveBeenCalled();
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });

  it("returns validation error when checkOut < checkIn", async () => {
    const result = await createAccommodation({
      ...VALID_INPUT,
      checkIn: "2026-07-05",
      checkOut: "2026-07-01",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.checkOut).toBeDefined();
    }
    expect(accCreateMock).not.toHaveBeenCalled();
  });

  it("geocodes address on create and stores coords", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });
    geocodePlaceMock.mockResolvedValue({ lat: 48.8566, lng: 2.3522, placeId: "rivoli-id" });

    const result = await createAccommodation({
      ...VALID_INPUT,
      address: "Rue de Rivoli, Paris",
    });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).toHaveBeenCalledOnce();
    expect(geocodePlaceMock).toHaveBeenCalledWith("Rue de Rivoli, Paris");
    expect(accCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: 48.8566, lng: 2.3522, placeId: "rivoli-id" }),
    });
  });

  it("with a picked place stores placeId and coordinates and looks nothing up", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });

    await createAccommodation({ ...VALID_INPUT, address: "Rue de Rivoli, Paris", placeId: "hotel-id", lat: 48.86, lng: 2.34 });

    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(accCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ placeId: "hotel-id", lat: 48.86, lng: 2.34 }) });
  });

  it("does not call geocode and stores null coords when no address", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });

    const result = await createAccommodation(VALID_INPUT);

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(accCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: null, lng: null }),
    });
  });

  it("still creates when geocode returns null (null coords)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1" });
    geocodePlaceMock.mockResolvedValue(null);

    const result = await createAccommodation({
      ...VALID_INPUT,
      address: "Unknown Place",
    });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).toHaveBeenCalledOnce();
    expect(accCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: null, lng: null }),
    });
  });

  it("records CREATED activity with accommodation name as entityLabel", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-1", name: "Grand Hotel" });

    await createAccommodation(VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "ACCOMMODATION", entityLabel: "Grand Hotel" }),
    );
  });

  it("returns the new Accommodation's id", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-new" });
    expect(await createAccommodation(VALID_INPUT)).toEqual({ success: true, id: "acc-new" });
  });
});

// ---------------------------------------------------------------------------
// updateAccommodation
// ---------------------------------------------------------------------------

describe("updateAccommodation", () => {
  it("updates and revalidates", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({});

    const result = await updateAccommodation("acc-1", {
      ...VALID_INPUT,
      name: "Updated Hotel",
    });

    expect(result.success).toBe(true);
    expect(accUpdateMock).toHaveBeenCalledWith({
      where: { id: "acc-1" },
      data: expect.objectContaining({ name: "Updated Hotel" }),
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("returns validation error and does not write", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });

    const result = await updateAccommodation("acc-1", { ...VALID_INPUT, name: "" });

    expect(result.success).toBe(false);
    expect(accUpdateMock).not.toHaveBeenCalled();
  });

  it("rejects stopId that belongs to a different trip", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-99", forkId: null });

    const result = await updateAccommodation("acc-1", VALID_INPUT);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.stopId).toBeDefined();
    }
    expect(accUpdateMock).not.toHaveBeenCalled();
  });

  it("access-checks via accommodation's tripId", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-3", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-3", forkId: null });
    accUpdateMock.mockResolvedValue({});

    await updateAccommodation("acc-1", VALID_INPUT);

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-3");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, accUpdateMock);
  });

  it("rejects with notFound and writes nothing when the accommodation doesn't exist", async () => {
    accFindUniqueMock.mockResolvedValue(null);

    await expect(updateAccommodation("missing-acc", VALID_INPUT)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");

    expect(accUpdateMock).not.toHaveBeenCalled();
  });

  it("geocodes address on update and stores coords", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({});
    geocodePlaceMock.mockResolvedValue({ lat: 51.5074, lng: -0.1278, placeId: "baker-id" });

    const result = await updateAccommodation("acc-1", {
      ...VALID_INPUT,
      address: "Baker Street, London",
    });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).toHaveBeenCalledOnce();
    expect(geocodePlaceMock).toHaveBeenCalledWith("Baker Street, London");
    expect(accUpdateMock).toHaveBeenCalledWith({
      where: { id: "acc-1" },
      data: expect.objectContaining({ lat: 51.5074, lng: -0.1278, placeId: "baker-id" }),
    });
  });

  it("stores null coords on update when no address", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({});

    const result = await updateAccommodation("acc-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(accUpdateMock).toHaveBeenCalledWith({
      where: { id: "acc-1" },
      data: expect.objectContaining({ lat: null, lng: null }),
    });
  });

  it("records UPDATED activity with changes array", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "acc-1", tripId: "trip-1", forkId: null }) // requireAccommodationAccess
      .mockResolvedValueOnce({ id: "acc-1", name: "Old Hotel", checkIn: "2026-07-01", checkOut: "2026-07-04" }); // before row
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "acc-1", name: "New Hotel", checkIn: "2026-07-01", checkOut: "2026-07-04" });

    await updateAccommodation("acc-1", { ...VALID_INPUT, name: "New Hotel" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "ACCOMMODATION",
        entityLabel: "New Hotel",
        changes: expect.arrayContaining([expect.objectContaining({ field: "name" })]),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// deleteAccommodation
// ---------------------------------------------------------------------------

describe("deleteAccommodation", () => {
  it("deletes and revalidates", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });
    accDeleteMock.mockResolvedValue({});

    const result = await deleteAccommodation("acc-1");

    expect(result.success).toBe(true);
    expect(accDeleteMock).toHaveBeenCalledWith({ where: { id: "acc-1" } });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("access-checks via accommodation's tripId", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-4", forkId: null });
    accDeleteMock.mockResolvedValue({});

    await deleteAccommodation("acc-1");

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-4");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, accDeleteMock);
  });

  it("records DELETED activity with the snapshotted name as entityLabel", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "acc-1", tripId: "trip-1", forkId: null }) // requireAccommodationAccess
      .mockResolvedValueOnce({ name: "Grand Hotel" }); // doomed label
    accDeleteMock.mockResolvedValue({});

    await deleteAccommodation("acc-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "ACCOMMODATION", entityLabel: "Grand Hotel" }),
    );
  });

  it("runs delete, cost cleanup and side-data cleanup in one transaction", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, name: "Grand Hotel" });
    attachmentFindManyMock.mockResolvedValue([{ storageKey: "k1" }]);
    costFindManyMock.mockResolvedValue([]);

    const result = await deleteAccommodation("acc-1");

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledTimes(1); // one tx wraps it all
    expect(accDeleteMock).toHaveBeenCalledWith({ where: { id: "acc-1" } });
    expect(attachmentDeleteManyMock).toHaveBeenCalled(); // inside the tx
    expect(noteDeleteManyMock).toHaveBeenCalled();
  });

  it("converts the accommodation's paid cost to an Other cost", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([
      { id: "c1", paidMinor: 4000, paidAt: null, label: null, ownerType: "ACCOMMODATION", ownerId: "acc-1" },
    ]);

    await deleteAccommodation("acc-1");

    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { ownerType: "OTHER", ownerId: null, label: "Grand Hotel (deleted)" },
    });
  });
});

// ---------------------------------------------------------------------------
// fork-silent: activity must NOT fire for fork-scoped mutations
// ---------------------------------------------------------------------------

describe("fork-silent: createAccommodation in a fork does NOT record activity", () => {
  it("does not call recordActivity when forkId is set (fork-scoped create)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: "fork-x" });
    accCreateMock.mockResolvedValue({ id: "fa-1", name: "Grand Hotel" });

    await createAccommodation(VALID_INPUT, "fork-x");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when forkId is null (real-plan create)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "ra-1", name: "Grand Hotel" });

    await createAccommodation(VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "ACCOMMODATION" }),
    );
  });
});

describe("fork-silent: updateAccommodation in a fork does NOT record activity", () => {
  it("does not call recordActivity when acc.forkId is non-null (fork-scoped update)", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "fa-2", tripId: "trip-1", forkId: "fork-x" });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: "fork-x" });
    accUpdateMock.mockResolvedValue({ id: "fa-2", name: "Grand Hotel" });

    await updateAccommodation("fa-2", VALID_INPUT);

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when acc.forkId is null (real-plan update)", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "ra-2", tripId: "trip-1", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "ra-2", name: "Grand Hotel" });

    await updateAccommodation("ra-2", VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "UPDATED", entityType: "ACCOMMODATION" }),
    );
  });
});

describe("fork-silent: deleteAccommodation in a fork does NOT record activity", () => {
  it("does not call recordActivity when acc.forkId is non-null (fork-scoped delete)", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "fa-3", tripId: "trip-1", forkId: "fork-x" }) // requireAccommodationAccess
      .mockResolvedValueOnce({ name: "Grand Hotel" }); // doomed label
    accDeleteMock.mockResolvedValue({});

    await deleteAccommodation("fa-3");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when acc.forkId is null (real-plan delete)", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "ra-3", tripId: "trip-1", forkId: null }) // requireAccommodationAccess
      .mockResolvedValueOnce({ name: "Grand Hotel" }); // doomed label
    accDeleteMock.mockResolvedValue({});

    await deleteAccommodation("ra-3");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "ACCOMMODATION" }),
    );
  });
});

// ---------------------------------------------------------------------------
// Inline cost: createAccommodation with cost fields
// ---------------------------------------------------------------------------

describe("createAccommodation: inline cost creation", () => {
  it("creates a Cost with ownerType ACCOMMODATION and the new accommodation id when costMinor+currency are provided", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-cost-1", name: "Grand Hotel" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });

    const result = await createAccommodation({
      ...VALID_INPUT,
      costMinor: 15000,
      currency: "EUR",
    });

    expect(result.success).toBe(true);
    // trip lookup happened to find home currency
    expect(tripFindUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "trip-1" } }),
    );
    // resolveRateForTrip called with the cost currency and home currency
    expect(resolveRateForTripMock).toHaveBeenCalledWith(
      "trip-1",
      "EUR",
      "AUD",
      expect.anything(),
    );
    // transaction used to create cost
    expect(transactionMock).toHaveBeenCalled();
    // cost.create called inside the transaction with correct ownerType/ownerId
    expect(costCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerType: "ACCOMMODATION",
          ownerId: "acc-cost-1",
          costMinor: 15000,
          currency: "EUR",
          rateToHome: 0.6,
        }),
      }),
    );
  });

  it("does NOT create a Cost when no costMinor is provided", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-no-cost", name: "Grand Hotel" });

    await createAccommodation(VALID_INPUT);

    expect(transactionMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
  });

  it("persists the FX rate inside the transaction when resolveRateForTrip returns a persist descriptor", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-persist", name: "Grand Hotel" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({
      rate: 0.55,
      persist: { base: "USD", quote: "AUD", rate: 0.55 },
    });

    await createAccommodation({
      ...VALID_INPUT,
      costMinor: 8000,
      currency: "USD",
    });

    expect(persistRateMock).toHaveBeenCalledWith(
      expect.anything(), // the tx object
      "trip-1",
      { base: "USD", quote: "AUD", rate: 0.55 },
    );
  });
});

// ---------------------------------------------------------------------------
// Inline cost: updateAccommodation with cost fields
// ---------------------------------------------------------------------------

describe("updateAccommodation: inline cost update/create", () => {
  it("creates a Cost when accommodation has 0 existing costs and costMinor is provided", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "au-1", tripId: "trip-1", forkId: null }) // requireAccommodationAccess
      .mockResolvedValueOnce({ id: "au-1", name: "Grand Hotel" }); // before snapshot
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "au-1", name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([]); // 0 existing costs
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });

    const result = await updateAccommodation("au-1", {
      ...VALID_INPUT,
      costMinor: 7500,
      currency: "EUR",
    });

    expect(result.success).toBe(true);
    expect(costCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerType: "ACCOMMODATION",
          ownerId: "au-1",
          costMinor: 7500,
          currency: "EUR",
        }),
      }),
    );
  });

  it("updates the existing Cost when accommodation has exactly 1 cost and costMinor is provided", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "au-2", tripId: "trip-1", forkId: null }) // requireAccommodationAccess
      .mockResolvedValueOnce({ id: "au-2", name: "Grand Hotel" }); // before snapshot
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "au-2", name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([
      { id: "existing-cost-1", ownerType: "ACCOMMODATION", ownerId: "au-2" },
    ]); // exactly 1 existing cost
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.65, persist: null });

    const result = await updateAccommodation("au-2", {
      ...VALID_INPUT,
      costMinor: 9900,
      currency: "USD",
    });

    expect(result.success).toBe(true);
    expect(costUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "existing-cost-1" },
        data: expect.objectContaining({
          costMinor: 9900,
          currency: "USD",
          rateToHome: 0.65,
        }),
      }),
    );
    expect(costCreateMock).not.toHaveBeenCalled();
  });

  it("un-ticking Paid (paidMinor omitted) leaves the existing paid amount untouched rather than nulling it", async () => {
    // CONTEXT.md "Paid": un-marking leaves the paid amount in place as
    // history. The dialog now sends paidMinor: undefined (never null) when
    // Paid is un-ticked — Prisma must not receive a `paidMinor` key at all
    // here, or it would null out the existing amount on save.
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "au-2b", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "au-2b", name: "Grand Hotel" });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "au-2b", name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([
      { id: "existing-cost-2b", ownerType: "ACCOMMODATION", ownerId: "au-2b" },
    ]);
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.65, persist: null });

    const result = await updateAccommodation("au-2b", {
      ...VALID_INPUT,
      costMinor: 9900,
      currency: "USD",
      paidMinor: undefined,
      paidAt: null,
    });

    expect(result.success).toBe(true);
    const call = costUpdateMock.mock.calls[0][0];
    expect(call.data).not.toHaveProperty("paidMinor");
    expect(call.data.paidAt).toBeNull();
  });

  it("re-ticking Paid (paidMinor provided) writes the new paid amount", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "au-2c", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "au-2c", name: "Grand Hotel" });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "au-2c", name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([
      { id: "existing-cost-2c", ownerType: "ACCOMMODATION", ownerId: "au-2c" },
    ]);
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.65, persist: null });

    await updateAccommodation("au-2c", {
      ...VALID_INPUT,
      costMinor: 9900,
      currency: "USD",
      paidMinor: 9900,
      paidAt: "2026-07-02",
    });

    expect(costUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paidMinor: 9900 }),
      }),
    );
  });

  it("refuses cost fields when accommodation has >1 existing costs (CostEditor authoritative)", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "au-3", tripId: "trip-1", forkId: null }) // requireAccommodationAccess
      .mockResolvedValueOnce({ id: "au-3", name: "Grand Hotel" }); // before snapshot
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "au-3", name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([
      { id: "c-a", ownerType: "ACCOMMODATION", ownerId: "au-3" },
      { id: "c-b", ownerType: "ACCOMMODATION", ownerId: "au-3" },
    ]); // >1 costs

    const result = await updateAccommodation("au-3", {
      ...VALID_INPUT,
      costMinor: 5000,
      currency: "AUD",
    });

    // Deviation 9 (card 3.L): refused for every caller, not silently skipped.
    expect(result).toMatchObject({ success: false, errors: { costMinor: [expect.stringMatching(/more than one Cost/)] } });
    expect(accUpdateMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
    // Transaction should not be called for cost when >1 costs
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("does NOT create/update a Cost when costMinor is not provided (no cost fields)", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "au-4", tripId: "trip-1", forkId: null }) // requireAccommodationAccess
      .mockResolvedValueOnce({ id: "au-4", name: "Grand Hotel" }); // before snapshot
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ id: "au-4", name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([]);

    await updateAccommodation("au-4", VALID_INPUT);

    expect(transactionMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });
});

describe("updateAccommodation (PATCH, ADR 0075)", () => {
  const row = { id: "acc-1", tripId: "trip-1", forkId: null, stopId: "stop-1", name: "Hilton", address: "1 Via Roma", checkIn: "2026-05-01", checkOut: "2026-05-04", checkInTime: "15:00", checkOutTime: null, confirmation: "ABC", notes: "old", lat: 41.9, lng: 12.5, bookingState: "BOOKED", bookingStateSet: false, bookBy: null };
  beforeEach(() => {
    accFindUniqueMock.mockResolvedValue(row); // guard row, then the held row
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accUpdateMock.mockResolvedValue({ ...row });
  });
  it("with only name keeps every other field, including stopId and dates, reading the row once", async () => {
    await updateAccommodation("acc-1", { name: "Hilton Garden Inn" });
    expect(accUpdateMock).toHaveBeenCalledWith({ where: { id: "acc-1" }, data: expect.objectContaining({
      stopId: "stop-1", name: "Hilton Garden Inn", address: "1 Via Roma", checkIn: "2026-05-01", checkOut: "2026-05-04", checkInTime: "15:00", confirmation: "ABC", notes: "old",
    }) });
    expect(accFindUniqueMock).toHaveBeenCalledTimes(2); // guard + held row; auditedUpdate does not re-read
  });
  it("explicit null clears notes and address", async () => {
    await updateAccommodation("acc-1", { notes: null, address: null });
    expect(accUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ notes: null, address: null, lat: null, lng: null, placeId: null }) }));
  });
  it("an unchanged address calls no lookup and keeps the place", async () => {
    accFindUniqueMock.mockResolvedValue({ ...row, placeId: "roma-id" });
    await updateAccommodation("acc-1", { name: "Hilton Garden Inn" });
    await updateAccommodation("acc-1", { name: "Hilton Garden Inn", address: "1 Via Roma" });
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    for (const [call] of accUpdateMock.mock.calls) expect(call.data).toMatchObject({ lat: 41.9, lng: 12.5, placeId: "roma-id" });
  });
  it("a changed address is looked up and replaces the place", async () => {
    accFindUniqueMock.mockResolvedValue({ ...row, placeId: "roma-id" });
    geocodePlaceMock.mockResolvedValue({ lat: 41.8, lng: 12.4, placeId: "corso-id", countryCode: "it" });
    await updateAccommodation("acc-1", { address: "2 Via del Corso" });
    expect(geocodePlaceMock).toHaveBeenCalledWith("2 Via del Corso");
    expect(accUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lat: 41.8, lng: 12.4, placeId: "corso-id" }) }));
  });
  it("an unchanged address on a row with no coordinates is looked up", async () => {
    accFindUniqueMock.mockResolvedValue({ ...row, lat: null, lng: null });
    await updateAccommodation("acc-1", { notes: "x" });
    expect(geocodePlaceMock).toHaveBeenCalledWith("1 Via Roma");
  });
  it("a picked place is stored and looks nothing up", async () => {
    await updateAccommodation("acc-1", { address: "1 Via Roma", placeId: "hilton-id", lat: 41.91, lng: 12.51 });
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(accUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lat: 41.91, lng: 12.51, placeId: "hilton-id" }) }));
  });
  it("costMinor-only on a paid owned Cost keeps it paid (passes the real schema)", async () => {
    costFindManyMock.mockResolvedValue([{ id: "c1", costMinor: 9000, currency: "EUR", paidMinor: 9000, paidAt: new Date("2026-04-15T00:00:00Z") }]);
    const r = await updateAccommodation("acc-1", { costMinor: 9500 });
    expect(r).toEqual({ success: true });
    expect(costUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c1" }, data: expect.objectContaining({ costMinor: 9500, currency: "EUR", paidMinor: 9000, paidAt: new Date("2026-04-15") }) }));
  });
  it("cost fields against more than one owned Cost are refused before anything is written", async () => {
    costFindManyMock.mockResolvedValue([{ id: "c1", costMinor: 1, currency: "EUR", paidMinor: null, paidAt: null }, { id: "c2", costMinor: 2, currency: "EUR", paidMinor: null, paidAt: null }]);
    const r = await updateAccommodation("acc-1", { costMinor: 5 });
    expect(r.success).toBe(false);
    expect(accUpdateMock).not.toHaveBeenCalled();
  });
  it("refuses a book-by date on a stay chosen Booked, and writes nothing (spec R2)", async () => {
    const r = await updateAccommodation("acc-1", { bookingState: "BOOKED", bookBy: "2027-05-01" });
    expect(r).toEqual({ success: false, errors: { bookBy: ["A book-by date is only for something still to book."] } });
    expect(accUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Surprise (CONTEXT.md): the write guard
// ---------------------------------------------------------------------------

describe("Surprise write guard", () => {
  it("refuses a surprised viewer before the write", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null });
    requireOutsideSurpriseMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));

    await expect(deleteAccommodation("acc-1")).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { accommodationId: "acc-1" });
    expect(accDeleteMock).not.toHaveBeenCalled();
  });

  it("createAccommodation refuses a Stop the caller is surprised by", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    requireOutsideSurpriseMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));

    await expect(createAccommodation(VALID_INPUT)).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { stopId: "stop-1" });
    expect(accCreateMock).not.toHaveBeenCalled();
  });

  it("passes the Surprise root to the Activity record on delete", async () => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "acc-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ name: "Grand Hotel" });
    accDeleteMock.mockResolvedValue({});
    requireOutsideSurpriseMock.mockResolvedValue({ type: "STOP", id: "stop-1" });

    await deleteAccommodation("acc-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "ACCOMMODATION", surpriseOf: { type: "STOP", id: "stop-1" } }),
    );
  });
});

describe("a Stay moved into a live Surprise Stop takes its Activity with it", () => {
  const STAMP = {
    where: { tripId: "trip-1", entityId: { in: ["acc-1", "attach-1", "note-1"] }, surpriseOfId: null },
    data: { surpriseOfType: "STOP", surpriseOfId: "stop-9" },
  };
  let txUpdate: ReturnType<typeof vi.fn>;
  let txStamp: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, stopId: "stop-1", name: "Grand Hotel" });
    stopFindUniqueMock.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, tripId: "trip-1", forkId: null }));
    accUpdateMock.mockResolvedValue({ id: "acc-1", name: "Grand Hotel" });
    insideSurpriseEntityIdsMock.mockResolvedValue(["acc-1", "attach-1", "note-1"]);
    requireOutsideSurpriseMock.mockImplementation(async (_v: string, ref: { stopId?: string }) =>
      ref.stopId === "stop-9" ? { type: "STOP", id: "stop-9" } : null,
    );
    txUpdate = vi.fn().mockResolvedValue({ id: "acc-1", name: "Grand Hotel" });
    txStamp = vi.fn().mockResolvedValue({ count: 2 });
  });

  function nextTransaction() {
    transactionMock.mockImplementationOnce(async (cb: unknown) =>
      (cb as (tx: unknown) => unknown)({ accommodation: { update: txUpdate }, activity: { updateMany: txStamp } }),
    );
  }

  it("into a live Surprise Stop, stamps the Stay's, its files', Notes' and Costs' unstamped rows in the move's transaction", async () => {
    nextTransaction();
    const result = await updateAccommodation("acc-1", { ...VALID_INPUT, stopId: "stop-9" });
    expect(result.success).toBe(true);
    expect(insideSurpriseEntityIdsMock).toHaveBeenCalledWith("ACCOMMODATION", "acc-1");
    expect(txUpdate).toHaveBeenCalledWith({ where: { id: "acc-1" }, data: expect.objectContaining({ stopId: "stop-9" }) });
    expect(txStamp).toHaveBeenCalledWith(STAMP);
  });

  it("a stamp that fails leaves the Stay where it was and records nothing", async () => {
    nextTransaction();
    txStamp.mockRejectedValueOnce(new Error("stamp failed"));
    await expect(updateAccommodation("acc-1", { ...VALID_INPUT, stopId: "stop-9" })).rejects.toThrow("stamp failed");
    expect(accUpdateMock).not.toHaveBeenCalled();
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("into an ordinary Stop (or a revealed Surprise, which resolves to none), stamps nothing and opens no transaction", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, stopId: "stop-9", name: "Grand Hotel" });
    await updateAccommodation("acc-1", { ...VALID_INPUT, stopId: "stop-1" });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(txStamp).not.toHaveBeenCalled();
    expect(accUpdateMock).toHaveBeenCalledWith({ where: { id: "acc-1" }, data: expect.objectContaining({ stopId: "stop-1" }) });
  });

  it("staying in the same Surprise Stop stamps nothing", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, stopId: "stop-9", name: "Grand Hotel" });
    await updateAccommodation("acc-1", { ...VALID_INPUT, stopId: "stop-9", name: "Renamed" });
    expect(txStamp).not.toHaveBeenCalled();
  });

  it("a Fork's Stay has no Activity to stamp", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: "fork-1", stopId: "stop-1", name: "Grand Hotel" });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-9", tripId: "trip-1", forkId: "fork-1" });
    await updateAccommodation("acc-1", { ...VALID_INPUT, stopId: "stop-9" });
    expect(txStamp).not.toHaveBeenCalled();
  });
});

describe("deleteAccommodation with refund answers", () => {
  const paidCost = { id: "c1", paidMinor: 20000, paidAt: new Date("2026-06-01"), label: null, ownerType: "ACCOMMODATION", ownerId: "acc-1" };

  it("refuses a cost that is not this owner's, and deletes nothing", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([]);

    const result = await deleteAccommodation("acc-1", [{ costId: "not-mine", refundMinor: 100, refundedAt: null }]);

    expect(result).toEqual({ success: false, errors: { _: [REFUND_MESSAGES.notThisThing] } });
    expect(accDeleteMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
    expect(costDeleteManyMock).not.toHaveBeenCalled();
  });

  it("refuses more than was paid, and deletes nothing", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([paidCost]);

    const result = await deleteAccommodation("acc-1", [{ costId: "c1", refundMinor: 25000, refundedAt: null }]);

    expect(result).toEqual({ success: false, errors: { _: [REFUND_MESSAGES.tooMuch] } });
    expect(accDeleteMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });

  it("deletes and passes a valid answer through to the converted cost", async () => {
    accFindUniqueMock.mockResolvedValue({ id: "acc-1", tripId: "trip-1", forkId: null, name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([paidCost, { ...paidCost, id: "c2", paidMinor: null, paidAt: null }]);

    const result = await deleteAccommodation("acc-1", [{ costId: "c1", refundMinor: 15000, refundedAt: "2026-07-02" }]);

    expect(result.success).toBe(true);
    expect(accDeleteMock).toHaveBeenCalledWith({ where: { id: "acc-1" } });
    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: {
        ownerType: "OTHER",
        ownerId: null,
        label: "Grand Hotel (cancelled)",
        costMinor: 20000,
        refundMinor: 15000,
        refundedAt: new Date("2026-07-02"),
      },
    });
    expect(costDeleteManyMock).toHaveBeenCalledWith({ where: { id: { in: ["c2"] } } });
  });
});

// ---------------------------------------------------------------------------
// The inline Cost's paid currency (paid in Home)
// ---------------------------------------------------------------------------

describe("the inline Cost on an Accommodation: paid currency", () => {
  const PAID_IN_HOME = { costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: "2026-06-01" };
  const owning = (cost: Record<string, unknown>) => {
    accFindUniqueMock
      .mockResolvedValueOnce({ id: "acc-pc", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "acc-pc", name: "Grand Hotel" });
    accUpdateMock.mockResolvedValue({ id: "acc-pc", name: "Grand Hotel" });
    costFindManyMock.mockResolvedValue([
      { id: "cost-pc", costMinor: 55_000, currency: "EUR", paidMinor: null, paidAt: null, paidCurrency: null, refundMinor: null, refundedAt: null, ...cost },
    ]);
  };

  beforeEach(() => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    accCreateMock.mockResolvedValue({ id: "acc-new", name: "Grand Hotel" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });
  });

  it("creating it with a Cost paid in Home stores the paid currency", async () => {
    const result = await createAccommodation({ ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "aud" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).toMatchObject({ currency: "EUR", paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("creating it with a paid currency equal to the Cost's stores it as null", async () => {
    const result = await createAccommodation({ ...VALID_INPUT, ...PAID_IN_HOME, paidMinor: 55_000, paidCurrency: "EUR" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("creating it with a third paid currency is refused with the message", async () => {
    const result = await createAccommodation({ ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "GBP" });

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(accCreateMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
  });

  it("creating it with a paid currency and nothing paid stores no paid currency", async () => {
    const result = await createAccommodation({ ...VALID_INPUT, costMinor: 55_000, currency: "EUR", paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing it with Paid unticked keeps the paid amount and its currency", async () => {
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });

    const result = await updateAccommodation("acc-pc", { ...VALID_INPUT, costMinor: 55_000, currency: "EUR", paidMinor: undefined, paidAt: null });

    expect(result.success).toBe(true);
    const data = costUpdateMock.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("paidMinor");
    expect(data.paidAt).toBeNull();
    expect(data.paidCurrency).toBe("AUD");
  });

  it("editing it to paid in Home writes the paid currency", async () => {
    owning({});

    const result = await updateAccommodation("acc-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("editing it naming the Cost's own currency as paid writes no paid currency", async () => {
    owning({});

    const result = await updateAccommodation("acc-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidMinor: 55_000, paidCurrency: "EUR" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing a Cost with no paid currency, paid and naming none, writes no paid currency", async () => {
    owning({});

    const result = await updateAccommodation("acc-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidMinor: 55_000 });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing a Cost with no paid currency to another currency, paid and naming none, writes no paid currency", async () => {
    owning({});

    const result = await updateAccommodation("acc-pc", { ...VALID_INPUT, ...PAID_IN_HOME, costMinor: 8_000_000, currency: "JPY", paidMinor: 8_000_000 });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ currency: "JPY" });
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing it with a third paid currency is refused with the message and writes nothing", async () => {
    owning({});

    const result = await updateAccommodation("acc-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "GBP" });

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(accUpdateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });

  it("editing a Cost paid in Home to another currency keeps the paid currency, and to Home stores it as null", async () => {
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });
    await updateAccommodation("acc-pc", { ...VALID_INPUT, costMinor: 8_000_000, currency: "JPY" });
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });
    await updateAccommodation("acc-pc", { ...VALID_INPUT, costMinor: 90_512, currency: "AUD" });

    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ currency: "JPY", paidCurrency: "AUD" });
    expect(costUpdateMock.mock.calls[1][0].data).toMatchObject({ currency: "AUD", paidCurrency: null });
  });

  it("editing a Cost left paid in an old Home currency keeps it", async () => {
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "GBP" });
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });

    const result = await updateAccommodation("acc-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidCurrency: "AUD" });
  });
});
