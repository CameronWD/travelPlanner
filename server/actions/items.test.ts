import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REFUND_MESSAGES } from "@/lib/money/refund";
import { PAID_CURRENCY_MESSAGE } from "@/lib/money/paid-currency";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

/**
 * Tests for items server actions.
 *
 * Mocks: lib/db, lib/guards, next/cache
 */

const {
  requireTripAccessMock,
  requirePlanAccessMock,
  revalidateTripMock,
  geocodePlaceDetailedMock,
  locateVenueMock,
  itemFindUniqueMock,
  itemFindFirstMock,
  itemFindManyMock,
  itemCreateMock,
  itemUpdateMock,
  itemUpdateManyMock,
  itemDeleteMock,
  stopFindUniqueMock,
  stopFindManyMock,
  stopFindFirstMock,
  tripFindUniqueMock,
  costFindManyMock,
  costCreateMock,
  costUpdateMock,
  costDeleteManyMock,
  attachmentFindManyMock,
  attachmentDeleteManyMock,
  noteDeleteManyMock,
  deletedBlobCreateManyMock,
  resolveRateForTripMock,
  persistRateMock,
  transactionMock,
  reminderDeleteManyMock,
  itemQueryRawMock,
  markerFindUniqueMock,
  getUserGlobeMock,
} = vi.hoisted(() => {
  const costCreateMock = vi.fn().mockResolvedValue({ id: "cost-1" });
  const costUpdateMock = vi.fn().mockResolvedValue({ id: "cost-1" });
  const costDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const costFindManyMock = vi.fn().mockResolvedValue([]);
  const itemDeleteMock = vi.fn();
  const attachmentFindManyMock = vi.fn().mockResolvedValue([]);
  const attachmentDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const noteDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  // ARCH-DAT-3 (fix round 1, I3): cleanupTargetSideDataTx runs for real here
  // (not stubbed below) and now schedules blob retention INSIDE the tx via
  // scheduleBlobDeletion(keys, tx) — the fake tx needs deletedBlob.createMany
  // so that call has somewhere real to land instead of silently erroring.
  const deletedBlobCreateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  // setOpeningHours (CONTEXT.md "Opening hours") writes the edited row and
  // shares the family inside one $transaction — the fake tx's `item` shares
  // the same update/updateMany spies as the top-level db.item mock, so
  // either call site is observable the same way.
  const itemUpdateMock = vi.fn();
  const itemUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  // CONTEXT.md "Try list": the family's rows are locked (SELECT … FOR UPDATE,
  // raw SQL) and the family read runs on the transaction, so the fake tx has
  // both. The family lookup shares itemFindManyMock with db.item.findMany.
  const itemQueryRawMock = vi.fn().mockResolvedValue([]);
  const itemFindManyMock = vi.fn().mockResolvedValue([]);
  const reminderDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const transactionMock = vi.fn(async (arg: unknown) => {
    if (typeof arg === "function") {
      return (arg as (tx: unknown) => unknown)({
        item: { delete: itemDeleteMock, update: itemUpdateMock, updateMany: itemUpdateManyMock, findMany: itemFindManyMock },
        reminder: { deleteMany: reminderDeleteManyMock },
        activity: { updateMany: activityUpdateManyMock },
        $queryRaw: itemQueryRawMock,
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
    requirePlanAccessMock: vi.fn(async (_tripId: string, forkId?: string | null) => ({
      user: { id: "user-1" },
      membership: { role: "owner" },
      plan: forkId ?? null,
    })),
    revalidateTripMock: vi.fn(),
    geocodePlaceDetailedMock: vi.fn().mockResolvedValue(null),
    locateVenueMock: vi.fn().mockResolvedValue(null),
    itemFindUniqueMock: vi.fn(),
    itemFindFirstMock: vi.fn(),
    // Opening hours (CONTEXT.md "Opening hours"; fix round 1): the family-
    // recipients lookup, before the Surprise boundary check narrows it.
    itemFindManyMock,
    itemCreateMock: vi.fn(),
    itemUpdateMock,
    itemUpdateManyMock,
    itemDeleteMock,
    stopFindUniqueMock: vi.fn(),
    stopFindManyMock: vi.fn().mockResolvedValue([]),
    stopFindFirstMock: vi.fn(),
    tripFindUniqueMock: vi.fn().mockResolvedValue({ homeCurrency: "AUD" }),
    costFindManyMock,
    costCreateMock,
    costUpdateMock,
    costDeleteManyMock,
    attachmentFindManyMock,
    attachmentDeleteManyMock,
    noteDeleteManyMock,
    deletedBlobCreateManyMock,
    resolveRateForTripMock: vi.fn().mockResolvedValue({ rate: 0.6, persist: null }),
    persistRateMock: vi.fn().mockResolvedValue(undefined),
    transactionMock,
    reminderDeleteManyMock,
    itemQueryRawMock,
    markerFindUniqueMock: vi.fn(),
    getUserGlobeMock: vi.fn(),
  };
});

const requireOutsideSurpriseMock = vi.hoisted(() => vi.fn().mockResolvedValue(null));
// Opening hours (CONTEXT.md "Opening hours"; fix round 1): the family write
// never crosses a Surprise. Defaults to "not a Surprise" (null); tests that
// exercise the boundary resolve it per item id.
const surpriseRootForMock = vi.hoisted(() => vi.fn().mockResolvedValue(null));
const insideSurpriseEntityIdsMock = vi.hoisted(() => vi.fn().mockResolvedValue([]));
const activityUpdateManyMock = vi.hoisted(() => vi.fn().mockResolvedValue({ count: 0 }));
// requireItemAccess is now a thin adapter over requireRowAccess (Task 4) —
// forward to the same itemFindUniqueMock/requireTripAccessMock/
// requireOutsideSurpriseMock every test already seeds, so existing
// mockResolvedValueOnce chains for the guard's own lookup keep working
// unchanged.
const requireRowAccessMock = vi.hoisted(() =>
  vi.fn(async () => {
    const row = await itemFindUniqueMock();
    // Mirror the real guard's load → notFound() short-circuit: this file
    // never mocks next/navigation, so reach for the real notFound(), which
    // throws the same Error (message/digest "NEXT_HTTP_ERROR_FALLBACK;404")
    // production does.
    if (!row) {
      const { notFound } = await import("next/navigation");
      notFound();
    }
    const { user, membership } = await requireTripAccessMock(row.tripId);
    const surpriseOf = await requireOutsideSurpriseMock(user.id, { itemId: row.id });
    return { row, user, membership, surpriseOf };
  }),
);
vi.mock("@/lib/guards", () => ({
  requireTripAccess: requireTripAccessMock,
  requirePlanAccess: requirePlanAccessMock,
  requireRowAccess: requireRowAccessMock,
}));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: revalidateTripMock }));
vi.mock("@/lib/geocode", () => ({ geocodePlaceDetailed: geocodePlaceDetailedMock, locateVenue: locateVenueMock }));
vi.mock("@/lib/globe", () => ({ getUserGlobe: getUserGlobeMock }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/surprise-guard", () => ({
  requireOutsideSurprise: requireOutsideSurpriseMock,
  surpriseRootFor: surpriseRootForMock,
  surpriseRootForEntity: vi.fn().mockResolvedValue(null),
  insideSurpriseEntityIds: insideSurpriseEntityIdsMock,
}));
vi.mock("@/lib/money/fx", () => ({
  resolveRateForTrip: resolveRateForTripMock,
  persistRate: persistRateMock,
}));
vi.mock("@/lib/db", () => ({
  db: {
    item: {
      findUnique: itemFindUniqueMock,
      findFirst: itemFindFirstMock,
      findMany: itemFindManyMock,
      create: itemCreateMock,
      update: itemUpdateMock,
      updateMany: itemUpdateManyMock,
      delete: itemDeleteMock,
    },
    stop: {
      findUnique: stopFindUniqueMock,
      findMany: stopFindManyMock,
      findFirst: stopFindFirstMock,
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
    marker: {
      findUnique: markerFindUniqueMock,
    },
    tripMember: { findMany: (...a: unknown[]) => tripMemberFindManyMock(...a) },
    activity: { updateMany: activityUpdateManyMock },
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

const { setSurpriseMock, revealSurpriseMock, tripMemberFindManyMock } = vi.hoisted(() => ({
  tripMemberFindManyMock: vi.fn().mockResolvedValue([]),
  setSurpriseMock: vi.fn().mockResolvedValue({ success: true }),
  revealSurpriseMock: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/surprise", () => ({ setSurprise: setSurpriseMock, revealSurprise: revealSurpriseMock }));

const { copyItemPhotoMock } = vi.hoisted(() => ({
  copyItemPhotoMock: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/item-photo-copy", () => ({ copyItemPhoto: copyItemPhotoMock }));

import {
  createItem,
  updateItem,
  deleteItem,
  scheduleItem,
  unscheduleItem,
  rescheduleItem,
  addMarkerToWishlist,
  placeIdeaAtStop,
  setOpeningHours,
  setTryList,
  tickTryEntry,
  setItemSkipped,
  canSkipItem,
} from "./items";
import { serializeOpeningHours } from "@/lib/validations/opening-hours";
import { serializeTryList } from "@/lib/validations/try-list";
import { recordActivity } from "@/lib/activity-record";

const VALID_INPUT = {
  title: "Visit the Museum",
  category: "SIGHTSEEING" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
  getUserGlobeMock.mockResolvedValue({ id: "g1" });
  requireOutsideSurpriseMock.mockResolvedValue(null);
  surpriseRootForMock.mockResolvedValue(null);
  itemFindManyMock.mockResolvedValue([]);
});

afterEach(() => {
  vi.clearAllMocks();
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
});

// ---------------------------------------------------------------------------
// createItem
// ---------------------------------------------------------------------------

describe("plan-scope: createItem sortOrder", () => {
  it("computes sortOrder within the real plan only (forkId null)", async () => {
    itemFindFirstMock.mockResolvedValue({ sortOrder: 4 });
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    await createItem("trip-1", VALID_INPUT);

    expect(itemFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: null }),
      }),
    );
  });
});

describe("plan-scope: createItem stop FK validation", () => {
  it("validates stopId is a real-plan stop (forkId null) when provided", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    await createItem("trip-1", { ...VALID_INPUT, stopId: "stop-1" });

    expect(stopFindUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "stop-1" }),
        select: expect.objectContaining({ forkId: true }),
      }),
    );
  });

  it("rejects a stop that belongs to a fork (forkId non-null)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: "fork-abc" });
    itemFindFirstMock.mockResolvedValue(null);

    const result = await createItem("trip-1", { ...VALID_INPUT, stopId: "stop-1" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.stopId).toBeDefined();
    }
    expect(itemCreateMock).not.toHaveBeenCalled();
  });
});

describe("plan-scope: createItem with forkId", () => {
  it("creates an item in the given fork with fork-scoped sortOrder", async () => {
    itemFindFirstMock.mockResolvedValue({ sortOrder: 3 });
    itemCreateMock.mockResolvedValue({ id: "item-9" });

    await createItem("trip-1", VALID_INPUT, "fork-9");

    expect(itemFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: "fork-9" }) }),
    );
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: "fork-9", sortOrder: 4 }),
    });
  });

  it("creates a plan-owned dateless stop thing-to-do (stopId set, date null, forkId carried) — ADR 0022", async () => {
    // Stop belongs to the fork; item is attached to it with no date.
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: "fork-9" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "todo-1" });

    const result = await createItem("trip-1", { ...VALID_INPUT, stopId: "stop-1" }, "fork-9");

    expect(result.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        forkId: "fork-9",
        stopId: "stop-1",
        date: null,
      }),
    });
  });

  it("writes forkId: null on create when no forkId is passed (real plan)", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    await createItem("trip-1", VALID_INPUT);

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: null }),
    });
  });

  it("rejects a stop from a different plan when forkId is passed", async () => {
    // Stop is real-plan (forkId: null) but creating item in fork-9
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    itemFindFirstMock.mockResolvedValue(null);

    const result = await createItem("trip-1", { ...VALID_INPUT, stopId: "stop-1" }, "fork-9");

    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.stopId).toBeDefined();
    expect(itemCreateMock).not.toHaveBeenCalled();
  });
});

describe("createItem", () => {
  // Task 9 review fix: cheap action-level coverage alongside the update test.
  it("persists hiddenFromShares: true to db.item.create", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    await createItem("trip-1", { ...VALID_INPUT, hiddenFromShares: true });

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ hiddenFromShares: true }),
    });
  });

  it("creates an item with sortOrder = max + 1", async () => {
    itemFindFirstMock.mockResolvedValue({ sortOrder: 4 });
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    const result = await createItem("trip-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalledOnce();
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: "trip-1",
        title: "Visit the Museum",
        category: "SIGHTSEEING",
        sortOrder: 5,
      }),
    });
  });

  it("sets sortOrder to 0 when no existing items", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    const result = await createItem("trip-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 0 }),
    });
  });

  it("revalidates the trip's plan and money scopes (inline cost edits reach Budget)", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    await createItem("trip-1", VALID_INPUT);

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("createItem returns the new Item's id", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-new" });
    expect(await createItem("trip-1", VALID_INPUT)).toEqual({ success: true, id: "item-new" });
  });

  it("access-checks via requirePlanAccess", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    await createItem("trip-99", VALID_INPUT);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-99", undefined);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, itemCreateMock);
  });

  it("rejects a stopId that belongs to a different trip", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-OTHER" });
    itemFindFirstMock.mockResolvedValue(null);

    const result = await createItem("trip-1", {
      ...VALID_INPUT,
      stopId: "stop-1",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.stopId).toBeDefined();
    }
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("accepts a stopId that belongs to the same trip", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    const result = await createItem("trip-1", {
      ...VALID_INPUT,
      stopId: "stop-1",
    });

    expect(result.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ stopId: "stop-1" }),
    });
  });

  it("returns validation error for empty title and does not write", async () => {
    const result = await createItem("trip-1", { ...VALID_INPUT, title: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.title).toBeDefined();
    }
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });

  it("returns validation error for unknown category and does not write", async () => {
    const result = await createItem("trip-1", {
      ...VALID_INPUT,
      // @ts-expect-error intentional bad category
      category: "INVALID",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.category).toBeDefined();
    }
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("locates the address when present and stores coords", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });
    locateVenueMock.mockResolvedValue({
      lat: 48.8566,
      lng: 2.3522,
      city: "Paris",
      country: "France",
      countryCode: "fr",
      name: "Eiffel Tower, Paris",
    });

    const result = await createItem("trip-1", {
      ...VALID_INPUT,
      address: "Eiffel Tower, Paris",
    });

    expect(result.success).toBe(true);
    expect(locateVenueMock).toHaveBeenCalledOnce();
    expect(locateVenueMock).toHaveBeenCalledWith("Visit the Museum", "Eiffel Tower, Paris", { near: undefined });
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: 48.8566, lng: 2.3522, countryCode: "fr" }),
    });
  });

  it("looks nothing up and stores null coords/countryCode when no address", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    const result = await createItem("trip-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(locateVenueMock).not.toHaveBeenCalled();
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: null, lng: null, countryCode: null }),
    });
  });

  it("still creates the item when the lookup finds nothing (null coords/countryCode)", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });
    locateVenueMock.mockResolvedValue(null);

    const result = await createItem("trip-1", {
      ...VALID_INPUT,
      address: "Some Unknown Place",
    });

    expect(result.success).toBe(true);
    expect(locateVenueMock).toHaveBeenCalledOnce();
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: null, lng: null, countryCode: null }),
    });
  });

  it("lowercases an uppercase countryCode from the lookup", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });
    locateVenueMock.mockResolvedValue({
      lat: 48.8566,
      lng: 2.3522,
      city: "Paris",
      country: "France",
      countryCode: "FR",
      name: "Eiffel Tower, Paris",
    });

    await createItem("trip-1", { ...VALID_INPUT, address: "Eiffel Tower, Paris" });

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ countryCode: "fr" }),
    });
  });

  it("records CREATED activity with the item title as entityLabel", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1", title: "Visit the Museum" });

    await createItem("trip-1", VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "ITEM", entityLabel: "Visit the Museum" }),
    );
  });
});

// ---------------------------------------------------------------------------
// updateItem
// ---------------------------------------------------------------------------

describe("updateItem", () => {
  it("updates and revalidates", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });
    itemUpdateMock.mockResolvedValue({});

    const result = await updateItem("item-1", {
      ...VALID_INPUT,
      title: "Updated Museum",
    });

    expect(result.success).toBe(true);
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: expect.objectContaining({ title: "Updated Museum" }),
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  // Task 9: an Item hidden from shares
  it("persists hiddenFromShares on update", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });
    itemUpdateMock.mockResolvedValue({});

    const result = await updateItem("item-1", { ...VALID_INPUT, hiddenFromShares: true });

    expect(result.success).toBe(true);
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: expect.objectContaining({ hiddenFromShares: true }),
    });
  });

  it("defaults hiddenFromShares to false on update when not provided", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });
    itemUpdateMock.mockResolvedValue({});

    await updateItem("item-1", VALID_INPUT);

    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: expect.objectContaining({ hiddenFromShares: false }),
    });
  });

  it("access-checks via item's tripId", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-5" });
    itemUpdateMock.mockResolvedValue({});

    await updateItem("item-1", VALID_INPUT);

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-5");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, itemUpdateMock);
  });

  it("rejects with notFound and writes nothing when the item doesn't exist", async () => {
    itemFindUniqueMock.mockResolvedValue(null);

    await expect(updateItem("missing-item", VALID_INPUT)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");

    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("returns validation error and does not write", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });

    const result = await updateItem("item-1", { ...VALID_INPUT, title: "" });

    expect(result.success).toBe(false);
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  // I2 — a fork item can be reassigned to a stop in its OWN plan (the fork).
  it("allows reassigning a fork item to a fork stop (same plan)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "fi-1", tripId: "trip-1", forkId: "fork-9" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "fi-1", title: "Old", category: "SIGHTSEEING" }); // before row
    stopFindUniqueMock.mockResolvedValue({ id: "stop-f", tripId: "trip-1", forkId: "fork-9" });
    itemUpdateMock.mockResolvedValue({ id: "fi-1", title: "Visit the Museum", category: "SIGHTSEEING" });

    const result = await updateItem("fi-1", { ...VALID_INPUT, stopId: "stop-f" });

    expect(result.success).toBe(true);
    expect(itemUpdateMock).toHaveBeenCalled();
  });

  it("rejects reassigning a fork item to a real-plan stop (cross-plan)", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "fi-2", tripId: "trip-1", forkId: "fork-9" });
    // Stop is real-plan (forkId null) but item lives in fork-9.
    stopFindUniqueMock.mockResolvedValue({ id: "stop-r", tripId: "trip-1", forkId: null });

    const result = await updateItem("fi-2", { ...VALID_INPUT, stopId: "stop-r" });

    expect(result.success).toBe(false);
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("rejects reassigning a real-plan item to a fork stop (cross-plan)", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "ri-1", tripId: "trip-1", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-f", tripId: "trip-1", forkId: "fork-9" });

    const result = await updateItem("ri-1", { ...VALID_INPUT, stopId: "stop-f" });

    expect(result.success).toBe(false);
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("locates a new address on update", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });
    itemUpdateMock.mockResolvedValue({});
    locateVenueMock.mockResolvedValue({
      lat: 51.5074,
      lng: -0.1278,
      city: "London",
      country: "United Kingdom",
      countryCode: "gb",
      name: "London Eye, London",
    });

    const result = await updateItem("item-1", {
      ...VALID_INPUT,
      address: "London Eye, London",
    });

    expect(result.success).toBe(true);
    expect(locateVenueMock).toHaveBeenCalledOnce();
    expect(locateVenueMock).toHaveBeenCalledWith("Visit the Museum", "London Eye, London", { near: undefined });
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: expect.objectContaining({ lat: 51.5074, lng: -0.1278, countryCode: "gb" }),
    });
  });

  it("stores null coords/countryCode on update when no address", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });
    itemUpdateMock.mockResolvedValue({});

    const result = await updateItem("item-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(locateVenueMock).not.toHaveBeenCalled();
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: expect.objectContaining({ lat: null, lng: null, countryCode: null }),
    });
  });

  it("records UPDATED activity with changes array", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "item-1", title: "Old Title", category: "SIGHTSEEING" }); // before row
    itemUpdateMock.mockResolvedValue({ id: "item-1", title: "New Title", category: "SIGHTSEEING" });

    await updateItem("item-1", { ...VALID_INPUT, title: "New Title" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "ITEM",
        entityLabel: "New Title",
        changes: expect.arrayContaining([expect.objectContaining({ field: "title" })]),
      }),
    );
  });
});

describe("updateItem (PATCH, ADR 0075)", () => {
  const row = { id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1", title: "Colosseum", category: "SIGHTSEEING", date: "2026-05-02", startTime: "09:00", endTime: "11:00", address: "Rome, Italy", link: null, booking: null, notes: "old notes", hiddenFromShares: true, bookingState: "NONE", bookingStateSet: false, bookBy: null };
  beforeEach(() => {
    itemFindUniqueMock.mockResolvedValue(row); // guard row, then the held row
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    itemUpdateMock.mockResolvedValue(row);
  });
  it("with only notes keeps the other fields, including hiddenFromShares and the times", async () => {
    await updateItem("item-1", { notes: "new notes" });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: expect.objectContaining({
      title: "Colosseum", category: "SIGHTSEEING", stopId: "stop-1", date: "2026-05-02", startTime: "09:00", endTime: "11:00",
      address: "Rome, Italy", notes: "new notes", hiddenFromShares: true,
    }) });
  });
  it("clearing the date (null) drops the times with it", async () => {
    await updateItem("item-1", { date: null });
    expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ date: null, startTime: null, endTime: null }) }));
  });
  it("an omitted surpriseForIds leaves the Surprise alone", async () => {
    await updateItem("item-1", { notes: "x" });
    expect(setSurpriseMock).not.toHaveBeenCalled();
  });
  it("refuses a book-by date on something it makes Booked, and writes nothing (spec R2)", async () => {
    const result = await updateItem("item-1", { bookingState: "BOOKED", bookBy: "2027-05-01" });
    expect(result).toEqual({ success: false, errors: { bookBy: ["A book-by date is only for something still to book."] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });
  it("writes the effective Booking state: a chosen To book with its book-by date", async () => {
    await updateItem("item-1", { bookingState: "TO_BOOK", bookBy: "2027-05-01" });
    expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ bookingState: "TO_BOOK", bookingStateSet: true, bookBy: "2027-05-01" }),
    }));
  });
});

// ---------------------------------------------------------------------------
// deleteItem
// ---------------------------------------------------------------------------

describe("deleteItem", () => {
  it("deletes and revalidates", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });
    itemDeleteMock.mockResolvedValue({});

    const result = await deleteItem("item-1");

    expect(result.success).toBe(true);
    expect(itemDeleteMock).toHaveBeenCalledWith({ where: { id: "item-1" } });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("access-checks via item's tripId", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-7" });
    itemDeleteMock.mockResolvedValue({});

    await deleteItem("item-1");

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-7");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, itemDeleteMock);
  });

  it("records DELETED activity with the snapshotted title as entityLabel", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ title: "Visit the Museum" }); // doomed label
    itemDeleteMock.mockResolvedValue({});

    await deleteItem("item-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "ITEM", entityLabel: "Visit the Museum" }),
    );
  });

  it("runs delete, cost cleanup and side-data cleanup in one transaction", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", title: "Colosseum" });
    attachmentFindManyMock.mockResolvedValue([{ storageKey: "k1" }]);
    costFindManyMock.mockResolvedValue([]);

    const result = await deleteItem("item-1");

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledTimes(1); // one tx wraps it all
    expect(itemDeleteMock).toHaveBeenCalledWith({ where: { id: "item-1" } });
    expect(attachmentDeleteManyMock).toHaveBeenCalled(); // inside the tx
    expect(noteDeleteManyMock).toHaveBeenCalled();
  });

  it("removes the Item's photo attachment and schedules its blob for deletion", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", title: "Colosseum" });
    attachmentFindManyMock.mockResolvedValue([
      { storageKey: "trips/trip-1/photo-att-1-colosseum.jpg" },
    ]);
    costFindManyMock.mockResolvedValue([]);

    await deleteItem("item-1");

    // cleanupTargetSideDataTx (real, unmocked) looked up this Item's
    // Attachments (which includes its photo — targetType ITEM, targetId
    // item-1, same row Item.photoAttachmentId points at), deleted them, and
    // scheduled the blob for retention/sweep (ARCH-DAT-3) inside the tx.
    expect(attachmentFindManyMock).toHaveBeenCalledWith({
      where: { tripId: "trip-1", targetType: "ITEM", targetId: "item-1" },
      select: { storageKey: true, smallKey: true },
    });
    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({
      where: { tripId: "trip-1", targetType: "ITEM", targetId: "item-1" },
    });
    expect(deletedBlobCreateManyMock).toHaveBeenCalledWith({
      data: [{ storageKey: "trips/trip-1/photo-att-1-colosseum.jpg" }],
      skipDuplicates: true,
    });
  });

  it("converts the item's paid cost to an Other cost", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", title: "Colosseum" });
    costFindManyMock.mockResolvedValue([
      { id: "c1", paidMinor: 4000, paidAt: null, label: null, ownerType: "ITEM", ownerId: "item-1" },
    ]);

    await deleteItem("item-1");

    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { ownerType: "OTHER", ownerId: null, label: "Colosseum (deleted)" },
    });
  });
});

// ---------------------------------------------------------------------------
// scheduleItem
// ---------------------------------------------------------------------------

describe("scheduleItem", () => {
  // New behaviour (ADR 0019): scheduling a wishlist idea (date===null, forkId===null)
  // creates a placed COPY; scheduling an already-placed item (date != null) keeps in-place update.

  it("scheduling a wishlist idea (date null) creates a placed copy with date and times", async () => {
    // Two findUnique calls: requireItemAccess (returns {id, tripId}), then full item fetch
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Visit the Museum", category: "SIGHTSEEING" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1", title: "Visit the Museum" });

    const result = await scheduleItem("item-1", {
      date: "2026-08-10",
      startTime: "10:00",
      endTime: "12:00",
    }, null);

    expect(result.success).toBe(true);
    expect(itemUpdateMock).not.toHaveBeenCalled(); // idea untouched
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        date: "2026-08-10",
        startTime: "10:00",
        endTime: "12:00",
        sourceItemId: "item-1",
      }),
    });
  });

  it("carries hiddenFromShares from the Wishlist idea onto the placed copy (review fix)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({
        id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null,
        title: "Anniversary dinner", category: "FOOD", hiddenFromShares: true,
      });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await scheduleItem("item-1", { date: "2026-08-10" }, null);

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ hiddenFromShares: true }),
    });
  });

  it("carries the idea's Opening hours onto the placed copy (spec 2026-10-17 R4)", async () => {
    const hours = '{"week":{"mon":[]},"seasons":[],"closed":[]}';
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({
        id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null,
        title: "Uffizi", category: "SIGHTSEEING", openingHours: hours,
      });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await scheduleItem("item-1", { date: "2026-08-10" }, null);

    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ openingHours: hours }) });
  });

  it("carries the idea's Try list, ticks included, onto the placed copy (spec 2026-10-17 R6)", async () => {
    const list = JSON.stringify([{ id: "aaaa1111", text: "Drei im Weggla", tried: true }]);
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({
        id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null,
        title: "Christkindlesmarkt", category: "FOOD", tryList: list,
      });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await scheduleItem("item-1", { date: "2026-12-05" }, null);

    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ tryList: list }) });
  });

  it("rescheduling an already-placed item (date non-null) keeps in-place update", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1", forkId: null, date: "2026-08-01", title: "Visit the Museum", category: "SIGHTSEEING" });
    itemUpdateMock.mockResolvedValue({ id: "placed-1", date: "2026-08-10", startTime: "10:00", endTime: "12:00" });

    const result = await scheduleItem("placed-1", {
      date: "2026-08-10",
      startTime: "10:00",
      endTime: "12:00",
    }, null);

    expect(result.success).toBe(true);
    expect(itemCreateMock).not.toHaveBeenCalled(); // no copy created
    // ADR 0049 rule 4: the in-place branch now writes stopId too (there are
    // no stops here, so resolveOwningStop has nothing to preserve or resolve
    // to and returns null) — it used to leave stopId untouched entirely.
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "placed-1" },
      data: {
        date: "2026-08-10",
        stopId: null,
        startTime: "10:00",
        endTime: "12:00",
        skipped: false,
      },
    });
  });

  it("allows scheduling without times (wishlist idea path)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Visit the Museum", category: "SIGHTSEEING" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    const result = await scheduleItem("item-1", { date: "2026-08-10" }, null);

    expect(result.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        date: "2026-08-10",
        startTime: null,
        endTime: null,
      }),
    });
  });

  it("revalidates the trip's plan scope", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Visit the Museum", category: "SIGHTSEEING" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await scheduleItem("item-1", { date: "2026-08-10" }, null);

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("access-checks via item's tripId", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-3" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-3", forkId: null, date: null, stopId: null, title: "Visit the Museum", category: "SIGHTSEEING" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await scheduleItem("item-1", { date: "2026-08-10" }, null);

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-3");
    expectAccessCheckedBeforeWrite(requireTripAccessMock, itemCreateMock);
  });

  it("returns validation error for invalid date format", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });

    const result = await scheduleItem("item-1", {
      date: "not-a-date",
    }, null);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.date).toBeDefined();
    }
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("refuses a date that matches the format but is not a calendar date", async () => {
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" });
    const result = await scheduleItem("item-1", { date: "2026-02-30" }, null);
    expect(result).toMatchObject({ success: false, errors: { date: ["Date must be a real calendar date"] } });
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  // ADR 0049 rule 4 — an Item keeps its owning Stop while that Stop still
  // covers the date, including a Changeover day the next Stop also claims.
  it("in-place reschedule onto a shared changeover day KEEPS the owning stop", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "i1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "i1", tripId: "trip-1", forkId: null, date: "2026-12-09", stopId: "munich", title: "Dinner" });
    stopFindManyMock.mockResolvedValue([
      { id: "munich", name: "Munich", timezone: "Europe/Berlin", arriveDate: "2026-12-05", departDate: "2026-12-10", sortOrder: 0 },
      { id: "strasbourg", name: "Strasbourg", timezone: "Europe/Paris", arriveDate: "2026-12-10", departDate: "2026-12-12", sortOrder: 1 },
    ]);
    itemUpdateMock.mockResolvedValue({ id: "i1" });

    await scheduleItem("i1", { date: "2026-12-10" }, null);

    expect(itemUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ date: "2026-12-10", stopId: "munich" }) }),
    );
  });

  it("in-place reschedule past the owner's stay re-files to the covering stop", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "i1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "i1", tripId: "trip-1", forkId: null, date: "2026-12-10", stopId: "munich", title: "Dinner" });
    stopFindManyMock.mockResolvedValue([
      { id: "munich", name: "Munich", timezone: "Europe/Berlin", arriveDate: "2026-12-05", departDate: "2026-12-10", sortOrder: 0 },
      { id: "strasbourg", name: "Strasbourg", timezone: "Europe/Paris", arriveDate: "2026-12-10", departDate: "2026-12-12", sortOrder: 1 },
    ]);
    itemUpdateMock.mockResolvedValue({ id: "i1" });

    await scheduleItem("i1", { date: "2026-12-11" }, null);

    expect(itemUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ stopId: "strasbourg" }) }),
    );
  });
});

// ---------------------------------------------------------------------------
// unscheduleItem
// ---------------------------------------------------------------------------

describe("unscheduleItem", () => {
  // New behaviour (ADR 0019): unschedule DELETES the placed copy, leaving the idea intact.

  it("deletes the placed copy (not update/clear)", async () => {
    // Two findUnique calls: requireItemAccess (returns {id, tripId}), then full item fetch
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, date: "2026-08-10", sourceItemId: "idea-1" });
    itemDeleteMock.mockResolvedValue({});

    const result = await unscheduleItem("item-1");

    expect(result.success).toBe(true);
    expect(itemUpdateMock).not.toHaveBeenCalled(); // no update — it's a delete
    expect(itemDeleteMock).toHaveBeenCalledWith({ where: { id: "item-1" } });
  });

  it("revalidates the trip's plan scope", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, date: "2026-08-10", sourceItemId: "idea-1" });
    itemDeleteMock.mockResolvedValue({});

    await unscheduleItem("item-1");

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("access-checks via item's tripId", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-8" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-8", forkId: null, date: "2026-08-10", sourceItemId: null });
    itemDeleteMock.mockResolvedValue({});
    itemUpdateMock.mockResolvedValue({});

    await unscheduleItem("item-1");

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-8");
    // sourceItemId: null takes the "unslotted" branch, which writes via
    // item.update (clearing the date) rather than item.delete.
    expectAccessCheckedBeforeWrite(requireRowAccessMock, itemUpdateMock);
  });

  it("unscheduleItem records DELETED activity", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, date: "2026-07-03", sourceItemId: "idea-1", title: "Louvre" }); // full item row
    itemDeleteMock.mockResolvedValue({});

    await unscheduleItem("item-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "DELETED",
        entityType: "ITEM",
        entityId: "item-1",
      }),
    );
  });

  // Merged from the former "unscheduleItem semantics (P1-5, grilling 2026-09-07)"
  // describe block (final-review Finding 8): same subject, kept as one block.
  it("deletes only the placement when the item is a placed copy", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1", sourceItemId: "idea-1", date: "2026-07-02", title: "Colosseum" });
    itemDeleteMock.mockResolvedValue({});

    const result = await unscheduleItem("placed-1");

    expect(result).toMatchObject({ success: true, mode: "placement-removed", sourceItemId: "idea-1" });
    expect(itemDeleteMock).toHaveBeenCalledWith({ where: { id: "placed-1" } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("clears only the date on a direct-created item (un-slot, ADR 0038)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "direct-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "direct-1", tripId: "trip-1", sourceItemId: null, date: "2026-07-02", stopId: "stop-1", title: "Dinner" });

    const result = await unscheduleItem("direct-1");

    expect(result).toMatchObject({ success: true, mode: "unslotted", sourceItemId: null });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "direct-1" }, data: { date: null, skipped: false } });
    expect(itemDeleteMock).not.toHaveBeenCalled();
  });

  // Final-review Finding 1: the placement-removed branch used to be a bare
  // db.item.delete, orphaning the placement's Notes/Attachments/Costs. It must
  // now mirror deleteItem's shape: one tx wrapping the delete + cost cleanup +
  // side-data cleanup, then best-effort blob deletion after commit.
  it("wraps the placement-removed delete in a transaction with cost and side-data cleanup", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1", sourceItemId: "idea-1", date: "2026-07-02", title: "Colosseum" });
    attachmentFindManyMock.mockResolvedValue([{ storageKey: "k1" }]);
    costFindManyMock.mockResolvedValue([]);

    const result = await unscheduleItem("placed-1");

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledTimes(1); // one tx wraps it all
    expect(itemDeleteMock).toHaveBeenCalledWith({ where: { id: "placed-1" } });
    expect(attachmentDeleteManyMock).toHaveBeenCalled(); // inside the tx
    expect(noteDeleteManyMock).toHaveBeenCalled();
  });

  it("converts the placement's paid cost to an Other cost instead of orphaning it", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1", sourceItemId: "idea-1", date: "2026-07-02", title: "Colosseum" });
    costFindManyMock.mockResolvedValue([
      { id: "c1", paidMinor: 4000, paidAt: null, label: null, ownerType: "ITEM", ownerId: "placed-1" },
    ]);

    await unscheduleItem("placed-1");

    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { ownerType: "OTHER", ownerId: null, label: "Colosseum (deleted)" },
    });
  });
});

// ---------------------------------------------------------------------------
// scheduleItem records activity
// ---------------------------------------------------------------------------

describe("scheduleItem records activity", () => {
  it("scheduleItem records an ITEM CREATED activity when scheduling a wishlist idea", async () => {
    // New behaviour: scheduling a wishlist idea (date===null, forkId===null) creates a copy
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Louvre", category: "SIGHTSEEING" }); // full item row
    itemFindFirstMock.mockResolvedValue({ sortOrder: 0 });
    itemCreateMock.mockResolvedValue({ id: "placed-1", title: "Louvre" });

    await scheduleItem("item-1", { date: "2026-07-03" }, null);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "CREATED",
        entityType: "ITEM",
      }),
    );
  });

  it("scheduleItem records an ITEM UPDATED activity when rescheduling an already-placed item", async () => {
    // Already placed item (has a date) → keep in-place update behaviour.
    // fullItem is reused as the before snapshot (no second findUnique needed).
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1", forkId: null, date: "2026-07-01", title: "Louvre", category: "SIGHTSEEING", startTime: null, endTime: null }); // full item (determines path AND serves as before)
    itemUpdateMock.mockResolvedValue({ id: "placed-1", title: "Louvre", date: "2026-07-03", startTime: null, endTime: null });

    await scheduleItem("placed-1", { date: "2026-07-03" }, null);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "ITEM",
        entityId: "placed-1",
        changes: expect.arrayContaining([
          expect.objectContaining({ field: "date" }),
        ]),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// scheduleItem copy-in placement (ADR 0019)
// ---------------------------------------------------------------------------

describe("scheduleItem copy-in placement", () => {
  it("scheduling a wishlist idea creates a placed copy and leaves the idea", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Louvre", category: "SIGHTSEEING" }); // full item row
    itemFindFirstMock.mockResolvedValue({ sortOrder: 0 });
    itemCreateMock.mockResolvedValue({ id: "placed-1" });
    const res = await scheduleItem("idea-1", { date: "2026-07-02" }, null);
    expect(itemUpdateMock).not.toHaveBeenCalled();          // idea untouched
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ tripId: "trip-1", forkId: null, sourceItemId: "idea-1", date: "2026-07-02", title: "Louvre" }),
    });
    expect(res).toMatchObject({ success: true });
  });

  it("scheduling into a fork places the copy in that fork", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Louvre", category: "SIGHTSEEING" }); // full item row
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-2" });
    await scheduleItem("idea-1", { date: "2026-07-02" }, "fork-9");
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ forkId: "fork-9", sourceItemId: "idea-1" }) });
  });

  it("unscheduling a placed item deletes the copy, not the idea", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1", forkId: null, date: "2026-07-02", sourceItemId: "idea-1" }); // full item row
    itemDeleteMock.mockResolvedValue({});
    await unscheduleItem("placed-1");
    expect(itemDeleteMock).toHaveBeenCalledWith({ where: { id: "placed-1" } });
  });

  it("copy inherits title, category, lat, lng, countryCode, address, link, notes from idea", async () => {
    // A genuine Wishlist idea can never carry a stopId (ADR 0022 / CONTEXT.md:
    // "attached to no Stop and no day"). The COPY is a different thing: it is
    // dated, so it sits in a Stop's stay and is filed there (ADR 0049 rule 5).
    // With no stops mocked, nothing covers the date and it stays null.
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({
        id: "idea-1", tripId: "trip-1", forkId: null, date: null,
        title: "Eiffel Tower", category: "SIGHTSEEING",
        stopId: null, lat: 48.8584, lng: 2.2945, countryCode: "fr",
        address: "Paris", link: "https://example.com", notes: "bring camera",
      }); // full item row
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-3" });
    await scheduleItem("idea-1", { date: "2026-07-02", startTime: "10:00", endTime: "12:00" }, null);
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        stopId: null, lat: 48.8584, lng: 2.2945, countryCode: "fr",
        address: "Paris", link: "https://example.com", notes: "bring camera",
        startTime: "10:00", endTime: "12:00",
      }),
    });
  });

  it("a wishlist placement is filed under the stop covering its date (ADR 0049)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Louvre", category: "SIGHTSEEING" });
    stopFindManyMock.mockResolvedValue([
      { id: "munich", name: "Munich", timezone: "Europe/Berlin", arriveDate: "2026-12-05", departDate: "2026-12-10", sortOrder: 0 },
    ]);
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await scheduleItem("idea-1", { date: "2026-12-07" }, null);

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ stopId: "munich", date: "2026-12-07" }),
    });
  });

  it("a wishlist placement on a gap day no stop covers stays stop-less", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Louvre", category: "SIGHTSEEING" });
    stopFindManyMock.mockResolvedValue([
      { id: "munich", name: "Munich", timezone: "Europe/Berlin", arriveDate: "2026-12-05", departDate: "2026-12-10", sortOrder: 0 },
    ]);
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-2" });

    await scheduleItem("idea-1", { date: "2026-12-20" }, null);

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ stopId: null }),
    });
  });

  it("sortOrder for placed copy is max existing placed sortOrder + 1 (scoped to plan)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "X", category: "SIGHTSEEING" });
    itemFindFirstMock.mockResolvedValue({ sortOrder: 7 });
    itemCreateMock.mockResolvedValue({ id: "placed-4" });
    await scheduleItem("idea-1", { date: "2026-07-02" }, null);
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 8 }),
    });
  });

  it("copies the idea's photo onto the placed copy with its own Attachment (CONTEXT.md 'Item photo')", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({
        id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null,
        title: "Louvre", category: "SIGHTSEEING", photoAttachmentId: "idea-att-1",
      }); // full item row
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-5" });
    copyItemPhotoMock.mockResolvedValue("placed-att-1");

    await scheduleItem("idea-1", { date: "2026-07-02" }, null);

    expect(copyItemPhotoMock).toHaveBeenCalledWith({
      tripId: "trip-1",
      sourcePhotoAttachmentId: "idea-att-1",
      targetItemId: "placed-5",
    });
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "placed-5" },
      data: { photoAttachmentId: "placed-att-1" },
    });
    // The copy's attachment must be its own, never the idea's.
    const call = itemUpdateMock.mock.calls.find((c) => c[0].where.id === "placed-5");
    expect(call?.[0].data.photoAttachmentId).not.toBe("idea-att-1");
  });

  it("leaves the placed copy with no photo, without failing, when copyItemPhoto returns null (copy failed)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({
        id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null,
        title: "Louvre", category: "SIGHTSEEING", photoAttachmentId: "idea-att-1",
      }); // full item row
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-6" });
    copyItemPhotoMock.mockResolvedValue(null); // storage.copy failed, best-effort

    const res = await scheduleItem("idea-1", { date: "2026-07-02" }, null);

    expect(res).toMatchObject({ success: true });
    expect(copyItemPhotoMock).toHaveBeenCalled();
    // Never a dangling photoAttachmentId: no update call sets one.
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("does not call copyItemPhoto when the idea has no photo", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" })
      .mockResolvedValueOnce({
        id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null,
        title: "Louvre", category: "SIGHTSEEING", photoAttachmentId: null,
      });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-7" });

    await scheduleItem("idea-1", { date: "2026-07-02" }, null);

    expect(copyItemPhotoMock).not.toHaveBeenCalled();
  });

  it("unscheduling a directly-created placed item (sourceItemId null) un-slots it instead of deleting (grilling 2026-09-07)", async () => {
    // Superseded assumption from the pre-fix design: a direct-created item used
    // to be deleted outright on unschedule. Decision 2 (2026-09-07) changed this
    // to clear the date in place so the item survives as a thing-to-do/Wishlist
    // idea rather than being destroyed. See the "unscheduleItem" describe block
    // below for the full mode-classification coverage.
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-direct", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "placed-direct", tripId: "trip-1", forkId: null, date: "2026-07-02", sourceItemId: null, stopId: null }); // full item row
    itemUpdateMock.mockResolvedValue({});
    const result = await unscheduleItem("placed-direct");
    expect(result).toMatchObject({ success: true, mode: "unslotted", sourceItemId: null });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "placed-direct" }, data: { date: null, skipped: false } });
    expect(itemDeleteMock).not.toHaveBeenCalled();
  });
});

describe("scheduleItem classification", () => {
  it("treats a stop-attached thing-to-do as in-place scheduling, not copy-in", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "todo-1", date: null, stopId: "stop-1", forkId: null, title: "Dinner" });
    await scheduleItem("todo-1", { date: "2026-07-02" });
    expect(itemCreateMock).not.toHaveBeenCalled();       // no copy
    expect(itemUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "todo-1" } }),
    );
  });

  it("still copies in a true wishlist idea (no date, no stop)", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "idea-1", date: null, stopId: null, forkId: null, title: "Idea", category: "SIGHTSEEING" });
    itemFindFirstMock.mockResolvedValue({ sortOrder: 4 });
    await scheduleItem("idea-1", { date: "2026-07-02" });
    expect(itemCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sourceItemId: "idea-1", date: "2026-07-02" }) }),
    );
  });
});

// ---------------------------------------------------------------------------
// placeIdeaAtStop (ADR 0022) — copy a Wishlist idea into a Stop's things to do
// ---------------------------------------------------------------------------

describe("placeIdeaAtStop", () => {
  const IDEA = {
    id: "idea-1",
    tripId: "trip-1",
    date: null,
    stopId: null,
    forkId: null,
    lat: 41.89,
    lng: 12.49,
    address: null,
    hiddenFromShares: true,
    photoAttachmentId: "ph1",
    title: "Colosseum",
    category: "SIGHTSEEING",
  };

  it("copies the idea onto the Stop's things to do with no date", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce(IDEA); // full item row
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue(null); // no existing things-to-do
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    const result = await placeIdeaAtStop("idea-1", "s1");

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sourceItemId: "idea-1",
        stopId: "s1",
        date: null,
        lat: 41.89,
        lng: 12.49,
        address: null,
        hiddenFromShares: true,
        forkId: null,
      }),
    });
    expect(copyItemPhotoMock).toHaveBeenCalledWith(
      expect.objectContaining({ targetItemId: "placed-1" }),
    );
    expect(result).toMatchObject({ success: true, placedItemId: "placed-1" });
  });

  it("carries the idea's Opening hours onto the thing to do; none copies as null", async () => {
    const hours = '{"week":{"tue":[["10:00","18:00"]]},"seasons":[],"closed":[]}';
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ ...IDEA, openingHours: hours });
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });
    await placeIdeaAtStop("idea-1", "s1");
    expect(itemCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ openingHours: hours }) });

    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA); // no openingHours on the row
    await placeIdeaAtStop("idea-1", "s1");
    expect(itemCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ openingHours: null }) });
  });

  it("carries the idea's Try list onto the thing to do; none copies as null", async () => {
    const list = JSON.stringify([{ id: "aaaa1111", text: "Lebkuchen", tried: false }]);
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ ...IDEA, tryList: list });
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });
    await placeIdeaAtStop("idea-1", "s1");
    expect(itemCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ tryList: list }) });

    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA); // no tryList on the row
    await placeIdeaAtStop("idea-1", "s1");
    expect(itemCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ tryList: null }) });
  });

  it("refuses a Stop from another trip (no create)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA);
    stopFindFirstMock.mockResolvedValue(null); // query scoped to trip-1 found nothing

    const result = await placeIdeaAtStop("idea-1", "s-other-trip");

    expect(result.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("refuses a Stop whose forkId does not match the passed forkId (no create)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA);
    stopFindFirstMock.mockResolvedValue(null); // scoped query excludes the mismatched fork

    const result = await placeIdeaAtStop("idea-1", "s1", "fork-9");

    expect(result.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(stopFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "s1", tripId: "trip-1", forkId: "fork-9" }),
      }),
    );
  });

  it("refuses an item that is not a Wishlist idea (already has a date)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ ...IDEA, id: "placed-1", date: "2026-07-02" });

    const result = await placeIdeaAtStop("placed-1", "s1");

    expect(result.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(stopFindFirstMock).not.toHaveBeenCalled();
  });

  it("refuses an item that is not a Wishlist idea (already a thing-to-do with a stopId)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "todo-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ ...IDEA, id: "todo-1", stopId: "s0" });

    const result = await placeIdeaAtStop("todo-1", "s1");

    expect(result.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("refuses an item that is not a Wishlist idea (already has a forkId)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "fork-item-1", tripId: "trip-1", forkId: "fork-1" })
      .mockResolvedValueOnce({ ...IDEA, id: "fork-item-1", forkId: "fork-1" });

    const result = await placeIdeaAtStop("fork-item-1", "s1", "fork-1");

    expect(result.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("access-checks via the item's tripId before writing", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA);
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await placeIdeaAtStop("idea-1", "s1");

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-1");
    expectAccessCheckedBeforeWrite(requireTripAccessMock, itemCreateMock);
  });

  it("sortOrder is max existing thing-to-do sortOrder on that Stop + 1", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA);
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue({ sortOrder: 3 });
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await placeIdeaAtStop("idea-1", "s1");

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 4 }),
    });
  });

  it("records a CREATED/ITEM activity", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA);
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1", title: "Colosseum" });

    await placeIdeaAtStop("idea-1", "s1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "ITEM", entityId: "placed-1" }),
    );
  });

  it("places the copy into the given fork", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce(IDEA);
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await placeIdeaAtStop("idea-1", "s1", "fork-9");

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: "fork-9" }),
    });
  });
});

// ---------------------------------------------------------------------------
// rescheduleItem
// ---------------------------------------------------------------------------

describe("rescheduleItem", () => {
  it("rescheduleItem records the new date", async () => {
    // before-row { date: "2026-07-03" }; update → { date: "2026-07-04", title: "Louvre" }
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "item-1", title: "Louvre", date: "2026-07-03", startTime: null, endTime: null }); // before row
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: "2026-07-10" });
    stopFindManyMock.mockResolvedValue([]);
    itemUpdateMock.mockResolvedValue({ id: "item-1", title: "Louvre", date: "2026-07-04", startTime: null, endTime: null });

    await rescheduleItem("item-1", "2026-07-04");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "ITEM",
        entityId: "item-1",
        changes: expect.arrayContaining([
          expect.objectContaining({ field: "date", to: expect.stringContaining("Jul") }),
        ]),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// fork-silent: activity must NOT fire for fork-scoped mutations
// ---------------------------------------------------------------------------

describe("fork-silent: createItem in a fork does NOT record activity", () => {
  it("does not call recordActivity when forkId is set (fork-scoped create)", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "fi-1" });

    await createItem("trip-1", VALID_INPUT, "fork-x");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when forkId is null (real-plan create)", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "ri-1", title: "Visit the Museum" });

    await createItem("trip-1", VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "ITEM" }),
    );
  });
});

describe("fork-silent: updateItem in a fork does NOT record activity", () => {
  it("does not call recordActivity when item.forkId is non-null (fork-scoped update)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "fi-2", tripId: "trip-1", forkId: "fork-x" }) // requireItemAccess
      .mockResolvedValueOnce({ id: "fi-2", title: "Old", forkId: "fork-x" }); // before snapshot
    itemUpdateMock.mockResolvedValue({ id: "fi-2", title: "New" });

    await updateItem("fi-2", VALID_INPUT);

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when item.forkId is null (real-plan update)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "ri-2", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce({ id: "ri-2", title: "Old", forkId: null }); // before snapshot
    itemUpdateMock.mockResolvedValue({ id: "ri-2", title: "New" });

    await updateItem("ri-2", VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "UPDATED", entityType: "ITEM" }),
    );
  });
});

describe("fork-silent: deleteItem in a fork does NOT record activity", () => {
  it("does not call recordActivity when item.forkId is non-null (fork-scoped delete)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "fi-3", tripId: "trip-1", forkId: "fork-x" }) // requireItemAccess
      .mockResolvedValueOnce({ title: "Visit the Museum" }); // label fetch
    itemDeleteMock.mockResolvedValue({});

    await deleteItem("fi-3");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when item.forkId is null (real-plan delete)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "ri-3", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce({ title: "Visit the Museum" }); // label fetch
    itemDeleteMock.mockResolvedValue({});

    await deleteItem("ri-3");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "ITEM" }),
    );
  });
});

// ---------------------------------------------------------------------------
// Inline cost: createItem with cost fields
// ---------------------------------------------------------------------------

describe("createItem: inline cost creation", () => {
  it("creates a Cost with ownerType ITEM and the new item id when costMinor+currency are provided", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-cost-1", title: "Visit the Museum" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });

    const result = await createItem("trip-1", {
      ...VALID_INPUT,
      costMinor: 12000,
      currency: "EUR",
    });

    expect(result.success).toBe(true);
    expect(tripFindUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "trip-1" } }),
    );
    expect(resolveRateForTripMock).toHaveBeenCalledWith(
      "trip-1",
      "EUR",
      "AUD",
      expect.anything(),
    );
    expect(transactionMock).toHaveBeenCalled();
    expect(costCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerType: "ITEM",
          ownerId: "item-cost-1",
          costMinor: 12000,
          currency: "EUR",
          rateToHome: 0.6,
        }),
      }),
    );
  });

  it("persists the Settlement on the inline Cost, BEFORE when none is sent", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-s", title: "Dinner" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 1, persist: null });

    await createItem("trip-1", { ...VALID_INPUT, costMinor: 8000, currency: "AUD", settlement: "ON_TRIP" });
    expect(costCreateMock.mock.calls[0][0].data.settlement).toBe("ON_TRIP");

    await createItem("trip-1", { ...VALID_INPUT, costMinor: 8000, currency: "AUD" });
    expect(costCreateMock.mock.calls[1][0].data.settlement).toBe("BEFORE");
  });

  it("does NOT create a Cost when no costMinor is provided", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-no-cost", title: "Visit the Museum" });

    await createItem("trip-1", VALID_INPUT);

    expect(transactionMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
  });

  it("snapshots rateToHome=1 when cost currency equals home currency", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-same-cur", title: "Visit the Museum" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 1, persist: null });

    await createItem("trip-1", {
      ...VALID_INPUT,
      costMinor: 5000,
      currency: "AUD",
    });

    expect(costCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ rateToHome: 1 }),
      }),
    );
  });

  it("persists the FX rate inside the transaction when resolveRateForTrip returns a persist descriptor", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-persist", title: "Visit the Museum" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({
      rate: 0.55,
      persist: { base: "USD", quote: "AUD", rate: 0.55 },
    });

    await createItem("trip-1", {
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
// Inline cost: updateItem with cost fields
// ---------------------------------------------------------------------------

describe("updateItem: inline cost update/create", () => {
  it("creates a Cost when item has 0 existing costs and costMinor is provided", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "iu-1", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce({ id: "iu-1", title: "Visit the Museum", category: "SIGHTSEEING" }); // before snapshot
    itemUpdateMock.mockResolvedValue({ id: "iu-1", title: "Visit the Museum", category: "SIGHTSEEING" });
    costFindManyMock.mockResolvedValue([]); // 0 existing costs
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });

    const result = await updateItem("iu-1", {
      ...VALID_INPUT,
      costMinor: 7500,
      currency: "EUR",
    });

    expect(result.success).toBe(true);
    expect(costCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerType: "ITEM",
          ownerId: "iu-1",
          costMinor: 7500,
          currency: "EUR",
        }),
      }),
    );
  });

  it("updates the existing Cost when item has exactly 1 cost and costMinor is provided", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "iu-2", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce({ id: "iu-2", title: "Visit the Museum", category: "SIGHTSEEING" }); // before snapshot
    itemUpdateMock.mockResolvedValue({ id: "iu-2", title: "Visit the Museum", category: "SIGHTSEEING" });
    costFindManyMock.mockResolvedValue([
      { id: "existing-cost-1", ownerType: "ITEM", ownerId: "iu-2" },
    ]); // exactly 1 existing cost
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.65, persist: null });

    const result = await updateItem("iu-2", {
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
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "iu-2b", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "iu-2b", title: "Visit the Museum", category: "SIGHTSEEING" });
    itemUpdateMock.mockResolvedValue({ id: "iu-2b", title: "Visit the Museum", category: "SIGHTSEEING" });
    costFindManyMock.mockResolvedValue([
      { id: "existing-cost-2b", ownerType: "ITEM", ownerId: "iu-2b" },
    ]);
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.65, persist: null });

    const result = await updateItem("iu-2b", {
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

  it("refuses cost fields when item has >1 existing costs (CostEditor authoritative)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "iu-3", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce({ id: "iu-3", title: "Visit the Museum", category: "SIGHTSEEING" }); // before snapshot
    itemUpdateMock.mockResolvedValue({ id: "iu-3", title: "Visit the Museum", category: "SIGHTSEEING" });
    costFindManyMock.mockResolvedValue([
      { id: "c-a", ownerType: "ITEM", ownerId: "iu-3" },
      { id: "c-b", ownerType: "ITEM", ownerId: "iu-3" },
    ]); // >1 costs

    const result = await updateItem("iu-3", {
      ...VALID_INPUT,
      costMinor: 5000,
      currency: "AUD",
    });

    // Deviation 9 (card 3.L): refused for every caller, not silently skipped.
    expect(result).toMatchObject({ success: false, errors: { costMinor: [expect.stringMatching(/more than one Cost/)] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("does NOT create or update costs when costMinor is absent (even with 0 existing costs)", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "iu-4", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce({ id: "iu-4", title: "Visit the Museum", category: "SIGHTSEEING" }); // before snapshot
    itemUpdateMock.mockResolvedValue({ id: "iu-4", title: "Visit the Museum", category: "SIGHTSEEING" });
    costFindManyMock.mockResolvedValue([]); // 0 existing costs

    await updateItem("iu-4", VALID_INPUT);

    // Fix round 1: updateItem now wraps its own row write in a transaction
    // (so the Opening hours family write can share it), so transactionMock
    // itself is called regardless — the Cost-specific mocks are what this
    // test is actually about.
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// addMarkerToWishlist
// ---------------------------------------------------------------------------

const MARKER = {
  id: "m1",
  globeId: "g1",
  title: "Tokyo Tower",
  category: "SIGHTSEEING",
  note: null,
  link: null,
  timing: "late Sept",
  lat: 35.6586,
  lng: 139.7454,
  city: "Tokyo",
  country: "Japan",
  countryCode: "jp",
};

describe("addMarkerToWishlist", () => {
  it("returns an error and creates nothing when the marker is not on the user's globe", async () => {
    markerFindUniqueMock.mockResolvedValue({ ...MARKER, globeId: "other" });
    const res = await addMarkerToWishlist("m1", "t1");
    expect(res.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("returns an error when the user has no globe", async () => {
    getUserGlobeMock.mockResolvedValueOnce(null);
    markerFindUniqueMock.mockResolvedValue(MARKER);
    const res = await addMarkerToWishlist("m1", "t1");
    expect(res.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("creates an unscheduled wishlist item from the marker with provenance", async () => {
    markerFindUniqueMock.mockResolvedValue(MARKER);
    itemFindFirstMock
      .mockResolvedValueOnce(null) // dedupe check: none exists
      .mockResolvedValueOnce({ sortOrder: 4 }); // max sortOrder
    itemCreateMock.mockResolvedValue({ id: "i1", title: "Tokyo Tower" });

    const res = await addMarkerToWishlist("m1", "t1");

    expect(res).toEqual({ success: true, id: "i1" });
    expect(itemCreateMock).toHaveBeenCalledTimes(1);
    const data = itemCreateMock.mock.calls[0][0].data;
    expect(data).toMatchObject({
      tripId: "t1",
      forkId: null,
      stopId: null,
      date: null,
      sourceMarkerId: "m1",
      title: "Tokyo Tower",
      category: "SIGHTSEEING",
      lat: 35.6586,
      lng: 139.7454,
      countryCode: "jp",
      address: "Tokyo, Japan",
      notes: "(when: late Sept)",
      sortOrder: 5,
    });
  });

  it("logs the same CREATED/ITEM activity as a manual add", async () => {
    markerFindUniqueMock.mockResolvedValue(MARKER);
    itemFindFirstMock.mockResolvedValueOnce(null).mockResolvedValueOnce({ sortOrder: 0 });
    itemCreateMock.mockResolvedValue({ id: "i1", title: "Tokyo Tower" });

    await addMarkerToWishlist("m1", "t1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ tripId: "t1", verb: "CREATED", entityType: "ITEM", entityId: "i1" }),
    );
  });

  it("is idempotent — does not duplicate when the marker is already in the wishlist", async () => {
    markerFindUniqueMock.mockResolvedValue(MARKER);
    itemFindFirstMock.mockResolvedValueOnce({ id: "existing" }); // dedupe hit
    const res = await addMarkerToWishlist("m1", "t1");
    expect(res.success).toBe(true);
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("returns the existing idea's id when the Marker is already in this trip's Wishlist", async () => {
    markerFindUniqueMock.mockResolvedValue(MARKER);
    itemFindFirstMock.mockResolvedValueOnce({ id: "already-1" });
    const res = await addMarkerToWishlist("m1", "t1");
    expect(res).toEqual({ success: true, id: "already-1" });
    expect(itemCreateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Google place on save: a pick wins, a lookup runs only when the address changed
// ---------------------------------------------------------------------------

describe("Item place on save (Google)", () => {
  const PICK = { placeId: "ichiran-id", lat: 35.6614, lng: 139.7006, countryCode: "JP", businessStatus: "OPERATIONAL" as const };
  const STOP = { id: "stop-1", tripId: "trip-1", forkId: null, timezone: "Asia/Tokyo", lat: 35.68, lng: 139.76 };
  const FOUND = { name: "Ichiran Shibuya", lat: 35.661, lng: 139.701, city: "Tokyo", country: "Japan", countryCode: "JP", placeId: "found-id", address: "1-22-7 Jinnan, Shibuya" };

  it("createItem with a picked place stores placeId and coordinates and looks nothing up", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });

    const result = await createItem("trip-1", { ...VALID_INPUT, address: "1-22-7 Jinnan, Shibuya", ...PICK });

    expect(result.success).toBe(true);
    expect(locateVenueMock).not.toHaveBeenCalled();
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ placeId: "ichiran-id", lat: 35.6614, lng: 139.7006, countryCode: "jp", businessStatus: "OPERATIONAL" }),
    });
  });

  it("createItem with a picked status stamps statusCheckedAt; no pick leaves it null", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });
    await createItem("trip-1", { ...VALID_INPUT, address: "1-22-7 Jinnan, Shibuya", ...PICK });
    expect(itemCreateMock.mock.calls[0][0].data.statusCheckedAt).toBeInstanceOf(Date);

    itemCreateMock.mockClear();
    stopFindUniqueMock.mockResolvedValue(STOP);
    locateVenueMock.mockResolvedValue(FOUND);
    await createItem("trip-1", { ...VALID_INPUT, address: "1-22-7 Jinnan, Shibuya" });
    expect(itemCreateMock.mock.calls[0][0].data.statusCheckedAt).toBeNull();
  });

  it("createItem with only an address calls locateVenue near the Stop and stores its placeId", async () => {
    stopFindUniqueMock.mockResolvedValue(STOP);
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });
    locateVenueMock.mockResolvedValue(FOUND);

    await createItem("trip-1", { ...VALID_INPUT, stopId: "stop-1", address: "Shibuya" });

    expect(locateVenueMock).toHaveBeenCalledWith("Visit the Museum", "Shibuya", { near: { lat: 35.68, lng: 139.76 } });
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ placeId: "found-id", lat: 35.661, lng: 139.701, countryCode: "jp", businessStatus: null }),
    });
  });

  it("createItem whose lookup finds nothing saves without a place", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1" });
    locateVenueMock.mockResolvedValue(null);

    const result = await createItem("trip-1", { ...VALID_INPUT, address: "Nowhere" });

    expect(result.success).toBe(true);
    expect(locateVenueMock).toHaveBeenCalledWith("Visit the Museum", "Nowhere", { near: undefined });
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ placeId: null, lat: null, lng: null, countryCode: null, businessStatus: null }),
    });
  });

  describe("Ends at", () => {
    it("createItem stores the end address with the picked place", async () => {
      itemFindFirstMock.mockResolvedValue(null);
      itemCreateMock.mockResolvedValue({ id: "item-1" });

      await createItem("trip-1", { ...VALID_INPUT, endAddress: "Westminster Bridge", endPlaceId: "wb-id", endLat: 51.5008, endLng: -0.122 });

      expect(locateVenueMock).not.toHaveBeenCalled();
      expect(itemCreateMock).toHaveBeenCalledWith({
        data: expect.objectContaining({ endAddress: "Westminster Bridge", endPlaceId: "wb-id", endLat: 51.5008, endLng: -0.122 }),
      });
    });

    it("createItem with only an end address looks it up, without the title", async () => {
      itemFindFirstMock.mockResolvedValue(null);
      itemCreateMock.mockResolvedValue({ id: "item-1" });
      locateVenueMock.mockResolvedValue(FOUND);

      await createItem("trip-1", { ...VALID_INPUT, endAddress: "Westminster Bridge" });

      expect(locateVenueMock).toHaveBeenCalledWith("", "Westminster Bridge", { near: undefined });
      expect(itemCreateMock).toHaveBeenCalledWith({
        data: expect.objectContaining({ endAddress: "Westminster Bridge", endPlaceId: "found-id", endLat: 35.661, endLng: 139.701 }),
      });
    });

    it("createItem refuses end coordinates without a picked end place", async () => {
      const result = await createItem("trip-1", { ...VALID_INPUT, endLat: 1, endLng: 2 });
      expect(result.success).toBe(false);
    });

    describe("updateItem", () => {
      const row = {
        id: "item-1", tripId: "trip-1", forkId: null, stopId: null, title: "Walk", category: "ACTIVITY",
        date: null, startTime: null, endTime: null, address: null, link: null, booking: null, notes: null,
        hiddenFromShares: false, bookingState: "NONE", bookingStateSet: false, bookBy: null,
        lat: null, lng: null, countryCode: null, placeId: null, businessStatus: null,
        endAddress: "Westminster Bridge", endLat: 51.5008, endLng: -0.122, endPlaceId: "wb-id",
      };
      beforeEach(() => {
        itemFindUniqueMock.mockResolvedValue(row);
        itemUpdateMock.mockResolvedValue(row);
      });

      it("keeps the end place and looks nothing up while the end address is unchanged", async () => {
        await updateItem("item-1", { notes: "bring water" });

        expect(locateVenueMock).not.toHaveBeenCalled();
        expect(itemUpdateMock.mock.calls[0][0].data).toMatchObject({ endAddress: "Westminster Bridge", endLat: 51.5008, endLng: -0.122, endPlaceId: "wb-id" });
      });

      it("clearing the end address nulls all four fields", async () => {
        await updateItem("item-1", { endAddress: null });

        expect(locateVenueMock).not.toHaveBeenCalled();
        expect(itemUpdateMock.mock.calls[0][0].data).toMatchObject({ endAddress: null, endLat: null, endLng: null, endPlaceId: null });
      });

      it("a new end pick replaces the stored end place", async () => {
        await updateItem("item-1", { endAddress: "Lambeth Bridge", endPlaceId: "lb-id", endLat: 51.4947, endLng: -0.1235 });

        expect(itemUpdateMock.mock.calls[0][0].data).toMatchObject({ endAddress: "Lambeth Bridge", endLat: 51.4947, endLng: -0.1235, endPlaceId: "lb-id" });
      });
    });
  });

  describe("updateItem", () => {
    const row = {
      id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1", title: "Colosseum", category: "SIGHTSEEING",
      date: null, startTime: null, endTime: null, address: "Piazza del Colosseo, Rome", link: null, booking: null, notes: null,
      hiddenFromShares: false, bookingState: "NONE", bookingStateSet: false, bookBy: null,
      lat: 41.8902, lng: 12.4922, countryCode: "it", placeId: "colosseum-id", businessStatus: "OPERATIONAL",
    };
    beforeEach(() => {
      itemFindUniqueMock.mockResolvedValue(row);
      stopFindUniqueMock.mockResolvedValue({ ...STOP, lat: 41.9, lng: 12.5 });
      itemUpdateMock.mockResolvedValue(row);
    });

    it("updateItem with an unchanged address calls no lookup and keeps the place", async () => {
      await updateItem("item-1", { notes: "bring water" });
      await updateItem("item-1", { title: "Colosseum", category: "SIGHTSEEING", address: "Piazza del Colosseo, Rome", notes: "bring water" });

      expect(locateVenueMock).not.toHaveBeenCalled();
      expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
      for (const [call] of itemUpdateMock.mock.calls) {
        expect(call.data).toMatchObject({ lat: 41.8902, lng: 12.4922, countryCode: "it", placeId: "colosseum-id", businessStatus: "OPERATIONAL" });
      }
    });

    it("updateItem with a changed address re-locates and clears businessStatus", async () => {
      locateVenueMock.mockResolvedValue(FOUND);

      await updateItem("item-1", { address: "Via Sacra, Rome" });

      expect(locateVenueMock).toHaveBeenCalledWith("Colosseum", "Via Sacra, Rome", { near: { lat: 41.9, lng: 12.5 } });
      expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ placeId: "found-id", lat: 35.661, lng: 139.701, countryCode: "jp", businessStatus: null }),
      }));
    });

    it("a changed address the lookup can't find clears the old place", async () => {
      locateVenueMock.mockResolvedValue(null);

      await updateItem("item-1", { address: "Somewhere else" });

      expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ placeId: null, lat: null, lng: null, countryCode: null, businessStatus: null }),
      }));
    });

    it("a new pick with the same address is stored and looks nothing up", async () => {
      await updateItem("item-1", { address: "Piazza del Colosseo, Rome", placeId: "other-id", lat: 41.89, lng: 12.49, businessStatus: "CLOSED_TEMPORARILY" });

      expect(locateVenueMock).not.toHaveBeenCalled();
      expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ placeId: "other-id", lat: 41.89, lng: 12.49, countryCode: null, businessStatus: "CLOSED_TEMPORARILY" }),
      }));
      expect(itemUpdateMock.mock.calls[0][0].data.statusCheckedAt).toBeInstanceOf(Date);
    });

    it("an unchanged address on a row with no coordinates is looked up", async () => {
      itemFindUniqueMock.mockResolvedValue({ ...row, lat: null, lng: null, placeId: null, businessStatus: null });
      locateVenueMock.mockResolvedValue(FOUND);

      await updateItem("item-1", { notes: "x" });

      expect(locateVenueMock).toHaveBeenCalledOnce();
      expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ placeId: "found-id" }) }));
    });

    it("a row with a place and no address keeps it when the address stays empty", async () => {
      itemFindUniqueMock.mockResolvedValue({ ...row, address: null });

      await updateItem("item-1", { notes: "x" });

      expect(locateVenueMock).not.toHaveBeenCalled();
      expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ address: null, lat: 41.8902, lng: 12.4922, placeId: "colosseum-id" }),
      }));
    });

    it("clearing the address clears the place", async () => {
      await updateItem("item-1", { address: null });

      expect(locateVenueMock).not.toHaveBeenCalled();
      expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ address: null, placeId: null, lat: null, lng: null, countryCode: null, businessStatus: null }),
      }));
    });

    it("an update that only changes placeId records no Activity field line", async () => {
      itemUpdateMock.mockResolvedValue({ ...row, placeId: "other-id", lat: 41.89, lng: 12.49, businessStatus: null });

      await updateItem("item-1", { address: "Piazza del Colosseo, Rome", placeId: "other-id", lat: 41.89, lng: 12.49 });

      expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ verb: "UPDATED", changes: [] }));
    });
  });

  it("placing an idea keeps its placeId and businessStatus", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Ichiran", category: "FOOD", lat: 35.66, lng: 139.7, placeId: "ichiran-id", businessStatus: "OPERATIONAL" });
    stopFindFirstMock.mockResolvedValue({ id: "s1" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await placeIdeaAtStop("idea-1", "s1");

    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sourceItemId: "idea-1", placeId: "ichiran-id", businessStatus: "OPERATIONAL" }),
    });
  });

  it("scheduling an idea keeps its placeId", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Ichiran", category: "FOOD", placeId: "ichiran-id" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });

    await scheduleItem("idea-1", { date: "2026-07-02" }, null);

    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ placeId: "ichiran-id", businessStatus: null }) });
  });

  it("a Marker pulled into the Wishlist keeps its placeId", async () => {
    markerFindUniqueMock.mockResolvedValue({ ...MARKER, placeId: "tower-id" });
    itemFindFirstMock.mockResolvedValueOnce(null).mockResolvedValueOnce({ sortOrder: 0 });
    itemCreateMock.mockResolvedValue({ id: "i1", title: "Tokyo Tower" });

    await addMarkerToWishlist("m1", "t1");

    expect(markerFindUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({ placeId: true }) }));
    expect(itemCreateMock.mock.calls[0][0].data).toMatchObject({ placeId: "tower-id" });
  });
});

// ---------------------------------------------------------------------------
// Surprise (CONTEXT.md): the write guard
// ---------------------------------------------------------------------------

describe("Surprise write guard", () => {
  it("refuses a surprised viewer before the write (the Item is inside a Surprise)", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", forkId: null });
    requireOutsideSurpriseMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));

    await expect(deleteItem("item-1")).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { itemId: "item-1" });
    expect(itemDeleteMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("createItem refuses filing into a Stop the caller is surprised by", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-9", tripId: "trip-1", forkId: null });
    requireOutsideSurpriseMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));

    await expect(createItem("trip-1", { ...VALID_INPUT, stopId: "stop-9" })).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { stopId: "stop-9" });
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("updateItem refuses moving an Item into a Stop the caller is surprised by", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", forkId: null });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-9", tripId: "trip-1", forkId: null });
    requireOutsideSurpriseMock.mockImplementation(async (_v: string, ref: { stopId?: string }) => {
      if (ref.stopId === "stop-9") throw new Error("NEXT_NOT_FOUND");
      return null;
    });

    await expect(updateItem("item-1", { ...VALID_INPUT, stopId: "stop-9" })).rejects.toThrow("NEXT_NOT_FOUND");

    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("placeIdeaAtStop refuses a target Stop the caller is surprised by", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "idea-1", tripId: "trip-1", forkId: null, date: null, stopId: null });
    stopFindFirstMock.mockResolvedValue({ id: "stop-9" });
    requireOutsideSurpriseMock.mockImplementation(async (_v: string, ref: { stopId?: string }) => {
      if (ref.stopId === "stop-9") throw new Error("NEXT_NOT_FOUND");
      return null;
    });

    await expect(placeIdeaAtStop("idea-1", "stop-9")).rejects.toThrow("NEXT_NOT_FOUND");

    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("passes the Surprise root to the Activity record on delete", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null }) // requireItemAccess
      .mockResolvedValueOnce({ title: "Dinner" }); // doomed label
    itemDeleteMock.mockResolvedValue({});
    requireOutsideSurpriseMock.mockResolvedValue({ type: "STOP", id: "stop-1" });

    await deleteItem("item-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "ITEM", surpriseOf: { type: "STOP", id: "stop-1" } }),
    );
  });

  it("a Surprise Item's delete takes its Reminders, before the row goes", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ title: "Dinner" });
    itemDeleteMock.mockResolvedValue({});
    requireOutsideSurpriseMock.mockResolvedValue({ type: "ITEM", id: "item-1" });

    await deleteItem("item-1");

    expect(reminderDeleteManyMock).toHaveBeenCalledWith({ where: { itemId: "item-1" } });
    expect(reminderDeleteManyMock.mock.invocationCallOrder[0]).toBeLessThan(itemDeleteMock.mock.invocationCallOrder[0]);
  });

  it("an ordinary Item's delete leaves its Reminders alone", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ title: "Dinner" });
    itemDeleteMock.mockResolvedValue({});
    requireOutsideSurpriseMock.mockResolvedValue(null);

    await deleteItem("item-1");

    expect(reminderDeleteManyMock).not.toHaveBeenCalled();
  });

  it("a Surprise Item's own delete is unstamped", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ title: "Dinner" });
    itemDeleteMock.mockResolvedValue({});
    requireOutsideSurpriseMock.mockResolvedValue({ type: "ITEM", id: "item-1" });

    await deleteItem("item-1");

    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ verb: "DELETED", surpriseOf: null }));
  });
});

// ---------------------------------------------------------------------------
// Surprise for… on the Item form (CONTEXT.md Surprise)
// ---------------------------------------------------------------------------

describe("an Item moved into a live Surprise Stop takes its Activity with it", () => {
  const ROOT = { type: "STOP", id: "stop-9" };
  const STAMP = {
    where: { tripId: "trip-1", entityId: { in: ["item-1", "attach-1", "note-1"] }, surpriseOfId: null },
    data: { surpriseOfType: "STOP", surpriseOfId: "stop-9" },
  };
  const STOPS = [
    { id: "stop-1", arriveDate: "2026-07-01", departDate: "2026-07-05", sortOrder: 0 },
    { id: "stop-9", arriveDate: "2026-07-06", departDate: "2026-07-10", sortOrder: 1 },
  ];

  beforeEach(() => {
    insideSurpriseEntityIdsMock.mockResolvedValue(["item-1", "attach-1", "note-1"]);
    requireOutsideSurpriseMock.mockImplementation(async (_v: string, ref: { stopId?: string }) => (ref.stopId === "stop-9" ? ROOT : null));
    stopFindUniqueMock.mockImplementation(async ({ where }: { where: { id: string } }) => ({ id: where.id, tripId: "trip-1", forkId: null }));
    itemUpdateMock.mockResolvedValue({ id: "item-1" });
  });

  it("updateItem: a new stopId inside a live Surprise stamps the Item's and its attachments' unstamped rows", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1" });
    await updateItem("item-1", { ...VALID_INPUT, stopId: "stop-9" });
    expect(insideSurpriseEntityIdsMock).toHaveBeenCalledWith("ITEM", "item-1");
    expect(activityUpdateManyMock).toHaveBeenCalledWith(STAMP);
  });

  it("updateItem: the move and the stamp are one transaction, so a stamp that fails records no move", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1" });
    const txUpdate = vi.fn().mockResolvedValue({ id: "item-1" });
    transactionMock.mockImplementationOnce(async (cb: unknown) =>
      (cb as (tx: unknown) => Promise<unknown>)({ item: { update: txUpdate }, activity: { updateMany: vi.fn().mockRejectedValue(new Error("stamp failed")) } }),
    );
    await expect(updateItem("item-1", { ...VALID_INPUT, stopId: "stop-9" })).rejects.toThrow("stamp failed");
    expect(txUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "item-1" }, data: expect.objectContaining({ stopId: "stop-9" }) }));
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("updateItem: a new ordinary Stop stamps nothing", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-9" });
    await updateItem("item-1", { ...VALID_INPUT, stopId: "stop-1" });
    expect(activityUpdateManyMock).not.toHaveBeenCalled();
  });

  it("updateItem: a Fork's Item has no Activity to stamp", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", forkId: "fork-1", stopId: "stop-1" });
    stopFindUniqueMock.mockResolvedValue({ id: "stop-9", tripId: "trip-1", forkId: "fork-1" });
    await updateItem("item-1", { ...VALID_INPUT, stopId: "stop-9" });
    expect(activityUpdateManyMock).not.toHaveBeenCalled();
  });

  it("scheduleItem: re-dating a placed Item into a live Surprise Stop stamps the same rows", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1", date: "2026-07-02", title: "Louvre", startTime: null, endTime: null });
    stopFindManyMock.mockResolvedValue(STOPS);
    await scheduleItem("item-1", { date: "2026-07-07" }, null);
    expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ stopId: "stop-9" }) }));
    expect(activityUpdateManyMock).toHaveBeenCalledWith(STAMP);
  });

  it("scheduleItem: re-dating within an ordinary Stop stamps nothing", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1", date: "2026-07-02", title: "Louvre", startTime: null, endTime: null });
    stopFindManyMock.mockResolvedValue(STOPS);
    await scheduleItem("item-1", { date: "2026-07-03" }, null);
    expect(activityUpdateManyMock).not.toHaveBeenCalled();
  });

  it("rescheduleItem: dragging an Item into a live Surprise Stop stamps the same rows", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1" })
      .mockResolvedValueOnce({ id: "item-1", title: "Louvre", date: "2026-07-02", stopId: "stop-1", startTime: null, endTime: null });
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: "2026-07-10" });
    stopFindManyMock.mockResolvedValue(STOPS);
    await rescheduleItem("item-1", "2026-07-08");
    expect(activityUpdateManyMock).toHaveBeenCalledWith(STAMP);
  });
});

describe("createItem / updateItem with surpriseForIds", () => {
  beforeEach(() => {
    setSurpriseMock.mockResolvedValue({ success: true });
    revealSurpriseMock.mockResolvedValue({ success: true });
    tripMemberFindManyMock.mockResolvedValue([{ userId: "user-1" }, { userId: "sam" }, { userId: "alex" }]);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("createItem makes the new Item a Surprise for the ticked Travellers", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-9" });
    const result = await createItem("trip-1", { ...VALID_INPUT, date: "2099-01-01", surpriseForIds: ["sam"] });
    expect(result.success).toBe(true);
    expect(setSurpriseMock).toHaveBeenCalledWith({ kind: "ITEM", id: "item-9", forIds: ["sam"] });
  });

  it("createItem refuses a Surprise that is already over, and creates nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
    itemFindFirstMock.mockResolvedValue(null);
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null, timezone: "Europe/Paris" });
    const result = await createItem("trip-1", { ...VALID_INPUT, stopId: "stop-1", date: "2026-10-11", surpriseForIds: ["sam"] });
    expect(result).toEqual({ success: false, errors: { surpriseForIds: ["This is already over."] } });
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(setSurpriseMock).not.toHaveBeenCalled();
  });

  it("createItem lets a Surprise on today through (it reveals tomorrow)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-9" });
    const result = await createItem("trip-1", { ...VALID_INPUT, date: "2026-10-12", surpriseForIds: ["sam"] });
    expect(result.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalled();
  });

  it("createItem refuses someone not on the Trip, or the planner, and creates nothing", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    for (const forIds of [["stranger"], ["user-1"]]) {
      const result = await createItem("trip-1", { ...VALID_INPUT, date: "2099-01-01", surpriseForIds: forIds });
      expect(result).toEqual({ success: false, errors: { surpriseForIds: ["Choose Travellers on this trip, other than yourself."] } });
    }
    expect(itemCreateMock).not.toHaveBeenCalled();
  });

  it("createItem still succeeds when setSurprise refuses after the create (a race): the Item is saved", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-9" });
    setSurpriseMock.mockResolvedValue({ success: false, errors: { forIds: ["Choose Travellers on this trip, other than yourself."] } });
    const result = await createItem("trip-1", { ...VALID_INPUT, date: "2099-01-01", surpriseForIds: ["sam"] });
    expect(result).toEqual({ success: true, id: "item-9" });
    expect(itemCreateMock).toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalled();
  });

  it("createItem refuses a wishlist idea (no Stop and no date) as a Surprise, and creates nothing", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    const result = await createItem("trip-1", { ...VALID_INPUT, surpriseForIds: ["sam"] });
    expect(result).toEqual({ success: false, errors: { surpriseForIds: ["A wishlist idea can't be a surprise. Place it first."] } });
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(setSurpriseMock).not.toHaveBeenCalled();
  });

  it("createItem with none ticked makes no Surprise", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-9" });
    await createItem("trip-1", { ...VALID_INPUT, date: "2099-01-01", surpriseForIds: [] });
    await createItem("trip-1", VALID_INPUT);
    expect(setSurpriseMock).not.toHaveBeenCalled();
    expect(revealSurpriseMock).not.toHaveBeenCalled();
  });

  it("updateItem sets the Surprise after the write", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", surprisePlannerId: null });
    itemUpdateMock.mockResolvedValue({});
    const result = await updateItem("item-1", { ...VALID_INPUT, surpriseForIds: ["sam", "alex"] });
    expect(result.success).toBe(true);
    expect(itemUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(setSurpriseMock.mock.invocationCallOrder[0]);
    expect(setSurpriseMock).toHaveBeenCalledWith({ kind: "ITEM", id: "item-1", forIds: ["sam", "alex"] });
  });

  it("updateItem with every box cleared on an existing Surprise reveals it", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", surprisePlannerId: "user-1", surpriseRevealedAt: null });
    itemUpdateMock.mockResolvedValue({});
    const result = await updateItem("item-1", { ...VALID_INPUT, surpriseForIds: [] });
    expect(result.success).toBe(true);
    expect(revealSurpriseMock).toHaveBeenCalledWith({ kind: "ITEM", id: "item-1" });
    expect(setSurpriseMock).not.toHaveBeenCalled();
  });

  it("updateItem without surpriseForIds leaves the Surprise alone", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", surprisePlannerId: "user-1", surpriseRevealedAt: null });
    itemUpdateMock.mockResolvedValue({});
    await updateItem("item-1", VALID_INPUT);
    expect(setSurpriseMock).not.toHaveBeenCalled();
    expect(revealSurpriseMock).not.toHaveBeenCalled();
  });

  it("surfaces setSurprise's refusal (a helper cannot change the set) on the field", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", surprisePlannerId: "cam", surpriseRevealedAt: null });
    itemUpdateMock.mockResolvedValue({});
    setSurpriseMock.mockResolvedValue({ success: false, errors: { _: ["Only the planner can change a surprise."] } });
    const result = await updateItem("item-1", { ...VALID_INPUT, surpriseForIds: ["sam"] });
    expect(result).toEqual({ success: false, errors: { surpriseForIds: ["Only the planner can change a surprise."] } });
  });
});


// ---------------------------------------------------------------------------
// Slot time (spec 2026-10-17 R3): written by create/update; start defaults
// ---------------------------------------------------------------------------

describe("createItem: Slot time (R3)", () => {
  beforeEach(() => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1", title: "Lodge tour" });
  });
  it("persists the slot fields; refundable defaults to not known (null)", async () => {
    await createItem("trip-1", { ...VALID_INPUT, slotTime: "12:00", arriveByMinutes: 15 });
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ slotTime: "12:00", arriveByMinutes: 15, refundable: null, startTime: null }),
    });
  });
  it("a dated Item with a slot and no start starts at slot − arrive-by", async () => {
    await createItem("trip-1", { ...VALID_INPUT, date: "2027-06-02", slotTime: "12:00", arriveByMinutes: 15, refundable: false });
    expect(itemCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ date: "2027-06-02", startTime: "11:45", slotTime: "12:00", refundable: false }),
    });
  });
  it("never overwrites an explicit start", async () => {
    await createItem("trip-1", { ...VALID_INPUT, date: "2027-06-02", startTime: "11:00", slotTime: "12:00", arriveByMinutes: 15 });
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ startTime: "11:00" }) });
  });
  it("refuses an arrive-by margin without a slot", async () => {
    const r = await createItem("trip-1", { ...VALID_INPUT, arriveByMinutes: 15 });
    expect(r.success).toBe(false);
    expect(itemCreateMock).not.toHaveBeenCalled();
  });
});

describe("updateItem: Slot time (R3, PATCH)", () => {
  const row = {
    id: "item-1", tripId: "trip-1", forkId: null, stopId: null, title: "Lodge tour", category: "ACTIVITY", date: "2027-06-02",
    startTime: "11:00", endTime: null, address: null, link: null, booking: null, notes: null, hiddenFromShares: false,
    slotTime: "12:00", arriveByMinutes: 15, refundable: false,
  };
  beforeEach(() => {
    itemFindUniqueMock.mockResolvedValue(row);
    itemUpdateMock.mockResolvedValue(row);
  });
  it("a notes-only patch keeps the slot fields", async () => {
    await updateItem("item-1", { notes: "x" });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: expect.objectContaining({
      slotTime: "12:00", arriveByMinutes: 15, refundable: false, startTime: "11:00",
    }) });
  });
  it("moving the slot keeps an existing start", async () => {
    await updateItem("item-1", { slotTime: "14:00" });
    expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ slotTime: "14:00", startTime: "11:00" }) }));
  });
  it("clearing the start with a slot set re-defaults it", async () => {
    await updateItem("item-1", { startTime: null });
    expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ startTime: "11:45" }) }));
  });
  it("null clears the slot and the margin; null refundable goes back to not known", async () => {
    await updateItem("item-1", { slotTime: null, arriveByMinutes: null, refundable: null });
    expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      slotTime: null, arriveByMinutes: null, refundable: null, startTime: "11:00",
    }) }));
  });
  it("clearing only the slot leaves a margin without one: refused", async () => {
    const r = await updateItem("item-1", { slotTime: null });
    expect(r.success).toBe(false);
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });
});

describe("scheduleItem: Slot time (R3)", () => {
  const idea = {
    id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Fado night", category: "NIGHTLIFE",
    slotTime: "20:00", arriveByMinutes: 10, refundable: false, photoAttachmentId: null,
  };
  it("a placed copy carries the idea's slot and starts at slot − arrive-by when no start is given", async () => {
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }).mockResolvedValueOnce(idea);
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1", title: "Fado night" });
    await scheduleItem("item-1", { date: "2027-06-02" }, null);
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({
      sourceItemId: "item-1", date: "2027-06-02", startTime: "19:50", slotTime: "20:00", arriveByMinutes: 10, refundable: false,
    }) });
  });
  it("a slot given to the schedule call wins over the idea's, and an explicit start is kept", async () => {
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }).mockResolvedValueOnce(idea);
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });
    await scheduleItem("item-1", { date: "2027-06-02", startTime: "19:00", slotTime: "21:00" }, null);
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ startTime: "19:00", slotTime: "21:00", arriveByMinutes: 10 }) });
  });
  it("an idea without a slot places with no start, as before", async () => {
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ ...idea, slotTime: null, arriveByMinutes: null, refundable: null });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });
    await scheduleItem("item-1", { date: "2027-06-02" }, null);
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({
      startTime: null, slotTime: null, arriveByMinutes: null, refundable: null,
    }) });
  });
  it("an in-place move with no start defaults it from the row's slot; slot fields are written only when sent", async () => {
    const placed = { ...idea, id: "placed-1", date: "2027-06-01", stopId: null, startTime: null };
    itemFindUniqueMock.mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" }).mockResolvedValueOnce(placed);
    itemUpdateMock.mockResolvedValue({ ...placed, date: "2027-06-02", startTime: "19:50" });
    await scheduleItem("placed-1", { date: "2027-06-02" }, null);
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "placed-1" }, data: { date: "2027-06-02", stopId: null, startTime: "19:50", endTime: null, skipped: false } });
  });
  it("an in-place move that names a slot writes it", async () => {
    const placed = { ...idea, id: "placed-1", date: "2027-06-01", stopId: null, startTime: null };
    itemFindUniqueMock.mockResolvedValueOnce({ id: "placed-1", tripId: "trip-1" }).mockResolvedValueOnce(placed);
    itemUpdateMock.mockResolvedValue(placed);
    await scheduleItem("placed-1", { date: "2027-06-02", slotTime: "18:00", arriveByMinutes: 30 }, null);
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "placed-1" }, data: {
      date: "2027-06-02", stopId: null, startTime: "17:30", endTime: null, slotTime: "18:00", arriveByMinutes: 30, skipped: false,
    } });
  });
  it("refuses a malformed slot or an out-of-range margin", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1" });
    expect((await scheduleItem("item-1", { date: "2027-06-02", slotTime: "25:00" }, null)).success).toBe(false);
    expect((await scheduleItem("item-1", { date: "2027-06-02", slotTime: "12:00", arriveByMinutes: 999 }, null)).success).toBe(false);
    // a margin with no slot on the call or the row
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ ...idea, slotTime: null, arriveByMinutes: null });
    expect(await scheduleItem("item-1", { date: "2027-06-02", arriveByMinutes: 15 }, null)).toEqual({
      success: false, errors: { arriveByMinutes: ["Be there early needs a slot time"] },
    });
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });
  it("placeIdeaAtStop copies the slot fields (no date, so no start)", async () => {
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null }).mockResolvedValueOnce(idea);
    stopFindFirstMock.mockResolvedValue({ id: "stop-1" });
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-2" });
    await placeIdeaAtStop("item-1", "stop-1", null);
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ startTime: null, slotTime: "20:00", arriveByMinutes: 10, refundable: false }) });
  });
});

describe("Slot time with an end time and no start (R3, fix round 1)", () => {
  it("createItem: the defaulted start satisfies the end-needs-start rule", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-1", title: "Tour" });
    const r = await createItem("trip-1", { ...VALID_INPUT, date: "2027-06-02", slotTime: "12:00", arriveByMinutes: 15, endTime: "14:00" });
    expect(r.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ startTime: "11:45", endTime: "14:00" }) });
  });
  it("createItem: an end earlier than the defaulted start is still refused", async () => {
    const r = await createItem("trip-1", { ...VALID_INPUT, date: "2027-06-02", slotTime: "12:00", arriveByMinutes: 15, endTime: "11:30" });
    expect(r).toMatchObject({ success: false, errors: { endTime: ["End time must be on or after start time"] } });
    expect(itemCreateMock).not.toHaveBeenCalled();
  });
  it("updateItem: clearing the start on a row with an end re-defaults it", async () => {
    const row = {
      id: "item-1", tripId: "trip-1", forkId: null, stopId: null, title: "Tour", category: "ACTIVITY", date: "2027-06-02",
      startTime: "11:00", endTime: "14:00", address: null, link: null, booking: null, notes: null, hiddenFromShares: false,
      slotTime: "12:00", arriveByMinutes: 15, refundable: null,
    };
    itemFindUniqueMock.mockResolvedValue(row);
    itemUpdateMock.mockResolvedValue(row);
    expect(await updateItem("item-1", { startTime: null })).toEqual({ success: true });
    expect(itemUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ startTime: "11:45", endTime: "14:00" }) }));
  });
  const idea = {
    id: "item-1", tripId: "trip-1", forkId: null, date: null, stopId: null, title: "Tour", category: "ACTIVITY",
    slotTime: "12:00", arriveByMinutes: 15, refundable: null, photoAttachmentId: null,
  };
  it("scheduleItem: an end with the idea's slot and no start places at 11:45", async () => {
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }).mockResolvedValueOnce(idea);
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "placed-1" });
    const r = await scheduleItem("item-1", { date: "2027-06-02", endTime: "14:00" }, null);
    expect(r.success).toBe(true);
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ startTime: "11:45", endTime: "14:00" }) });
  });
  it("scheduleItem: an end earlier than the defaulted start, or an end with no start and no slot, is refused", async () => {
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" }).mockResolvedValueOnce(idea);
    expect(await scheduleItem("item-1", { date: "2027-06-02", endTime: "11:30" }, null)).toEqual({
      success: false, errors: { endTime: ["End time must be on or after start time"] },
    });
    itemFindUniqueMock.mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ ...idea, slotTime: null, arriveByMinutes: null });
    expect(await scheduleItem("item-1", { date: "2027-06-02", endTime: "14:00" }, null)).toEqual({
      success: false, errors: { startTime: ["Start time is required when an end time is set"] },
    });
    expect(itemCreateMock).not.toHaveBeenCalled();
  });
});

// Adapted from task-D.3-brief.md to Section S's actual shape (d-as-built.md):
// the brief assumed a Json column (raw objects in Prisma calls, Prisma.DbNull
// to clear); S stores Item.openingHours as a JSON string, so the Prisma data
// carries serializeOpeningHours(...)'s string (or plain `null` to clear, a
// SQL NULL on a String? column — no Prisma.DbNull needed). setOpeningHours
// also writes inside one $transaction (ruling), so itemUpdateMock/
// itemUpdateManyMock are wired into the fake tx too (see the hoisted mocks).
//
// Fix round 1 (controller ruling): the family write now goes through
// itemFamilyRecipients (lib/item-family.ts), which reads the candidate ids via
// db.item.findMany (itemFindManyMock) before excluding anything inside a
// live Surprise, so the family updateMany targets `{ id: { in: [...] } }`
// rather than the raw family `where` — itemFindManyMock stands in for the
// real family membership query throughout this block.
describe("opening hours (CONTEXT.md Opening hours: shared by a thing to do and its placed copies)", () => {
  const span = [["10:00", "18:00"]] as [string, string][];
  // Key order matches weekHoursSchema's own field order (sun first): zod's
  // strictObject output is reordered to the schema's declared key order, so
  // this must match production's parsed value for the JSON strings to be
  // byte-identical.
  const HOURS = { week: { sun: [], mon: span, tue: span, wed: span, thu: span, fri: span, sat: span }, seasons: [], closed: [] };
  const STORED_HOURS = serializeOpeningHours(HOURS);
  const row = {
    id: "copy-1", tripId: "trip-1", forkId: null, stopId: "stop-1", sourceItemId: "idea-1", title: "Lello", category: "SIGHTSEEING",
    date: "2027-06-02", startTime: null, endTime: null, address: null, link: null, booking: null, notes: null,
    hiddenFromShares: false, openingHours: null,
  };

  beforeEach(() => {
    itemFindUniqueMock.mockResolvedValue(row);
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    itemUpdateMock.mockResolvedValue(row);
    // The family's only other member, as db.item.findMany would return it
    // (id only — itemFamilyRecipients (lib/item-family.ts) selects nothing else).
    itemFindManyMock.mockResolvedValue([{ id: "idea-1" }]);
  });

  it("updateItem with hours writes the row and every other row of the family", async () => {
    expect(await updateItem("copy-1", { openingHours: HOURS })).toMatchObject({ success: true });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: expect.objectContaining({ openingHours: STORED_HOURS }) });
    expect(itemFindManyMock).toHaveBeenCalledWith({
      where: { tripId: "trip-1", OR: [{ id: "idea-1" }, { sourceItemId: "idea-1" }], id: { not: "copy-1" } },
      select: { id: true },
    });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { openingHours: STORED_HOURS } });
  });

  it("updateItem that names no hours keeps them and leaves the family alone", async () => {
    itemFindUniqueMock.mockResolvedValue({ ...row, openingHours: STORED_HOURS });
    await updateItem("copy-1", { notes: "book ahead" });
    const call = itemUpdateMock.mock.calls[0][0] as { where: unknown; data: Record<string, unknown> };
    expect(call).toMatchObject({ where: { id: "copy-1" }, data: { notes: "book ahead" } });
    // Fix round 1: the patch never named the hours, so the key is entirely
    // absent from the write — not re-included with the same value.
    expect(call.data).not.toHaveProperty("openingHours");
    expect(itemFindManyMock).not.toHaveBeenCalled(); // never even looks up the family
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("a notes-only edit never re-serialises (and so never wipes) corrupt stored hours", async () => {
    // Fix round 1: before.openingHours doesn't parse (parseOpeningHours → null),
    // so if the write ever re-serialised it, the corrupt value would be wiped
    // to SQL NULL even though the patch never named openingHours.
    itemFindUniqueMock.mockResolvedValue({ ...row, openingHours: "not valid json" });
    await updateItem("copy-1", { notes: "book ahead" });
    const call = itemUpdateMock.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data).not.toHaveProperty("openingHours");
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("updateItem with null clears them for the family, as SQL NULL", async () => {
    itemFindUniqueMock.mockResolvedValue({ ...row, openingHours: STORED_HOURS });
    await updateItem("copy-1", { openingHours: null });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: expect.objectContaining({ openingHours: null }) });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { openingHours: null } });
  });

  it("refuses hours with three spans in a day and writes nothing", async () => {
    const bad = { ...HOURS, week: { ...HOURS.week, mon: [["08:00", "09:00"], ["10:00", "11:00"], ["12:00", "13:00"]] } };
    const result = await setOpeningHours("copy-1", bad as never);
    expect(result).toMatchObject({ success: false, errors: { openingHours: expect.any(Array) } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("setOpeningHours writes only the hours, shares them, and revalidates the plan", async () => {
    expect(await setOpeningHours("copy-1", HOURS)).toEqual({ success: true });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: { openingHours: STORED_HOURS } });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { openingHours: STORED_HOURS } });
    expect(itemUpdateManyMock).toHaveBeenCalledTimes(1);
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
    expect(locateVenueMock).not.toHaveBeenCalled();
  });

  it("setOpeningHours checks access before writing", async () => {
    await setOpeningHours("copy-1", HOURS);
    expectAccessCheckedBeforeWrite(requireRowAccessMock, itemUpdateMock);
  });

  it("setOpeningHours records an Activity entry", async () => {
    // The mock's `update` doesn't simulate a real write, so hand it back the
    // row as it would actually look afterwards — recordUpdate diffs
    // before/after, and `before` (row) still carries openingHours: null.
    itemUpdateMock.mockResolvedValue({ ...row, openingHours: STORED_HOURS });
    await setOpeningHours("copy-1", HOURS);
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "ITEM",
        entityId: "copy-1",
        changes: expect.arrayContaining([expect.objectContaining({ field: "openingHours" })]),
      }),
    );
  });

  // Fix round 2 (controller ruling): recordActivity writes through the
  // global db, not tx (lib/activity-record.ts) — recording must wait until
  // the transaction actually commits, or a family write that fails leaves a
  // phantom UPDATED entry for a row change that never landed.
  it("updateItem: when the family updateMany throws, no Activity is recorded and nothing downstream runs", async () => {
    itemFindManyMock.mockResolvedValue([{ id: "idea-1" }]);
    itemUpdateManyMock.mockRejectedValueOnce(new Error("boom"));
    await expect(updateItem("copy-1", { openingHours: HOURS })).rejects.toThrow("boom");
    expect(recordActivity).not.toHaveBeenCalled();
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });

  // Fix round 1 (controller ruling): the hours family never crosses a
  // Surprise (CONTEXT.md "Surprise"; ADR 0072) — one test per direction.
  describe("the family never crosses a Surprise", () => {
    it("a visible idea edit leaves a hidden copy untouched", async () => {
      itemFindManyMock.mockResolvedValue([{ id: "idea-1" }, { id: "hidden-copy" }]);
      surpriseRootForMock.mockImplementation(async (ref: { itemId?: string }) =>
        ref.itemId === "hidden-copy" ? { type: "ITEM", id: "hidden-copy" } : null,
      );
      await updateItem("copy-1", { openingHours: HOURS });
      expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { openingHours: STORED_HOURS } });
    });

    it("a hidden copy edit leaves the visible idea and its visible siblings untouched", async () => {
      itemFindManyMock.mockResolvedValue([{ id: "idea-1" }, { id: "other-copy" }]);
      surpriseRootForMock.mockImplementation(async (ref: { itemId?: string }) =>
        ref.itemId === "copy-1" ? { type: "ITEM", id: "copy-1" } : null,
      );
      await updateItem("copy-1", { openingHours: HOURS });
      // The edited row is itself a Surprise: the write reaches only it, and
      // never even looks up the rest of the family.
      expect(itemFindManyMock).not.toHaveBeenCalled();
      expect(itemUpdateManyMock).not.toHaveBeenCalled();
      expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: expect.objectContaining({ openingHours: STORED_HOURS }) });
    });
  });

  it("createItem stores hours given on create", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "new-1", title: "Lello" });
    await createItem("trip-1", { ...VALID_INPUT, title: "Lello", openingHours: HOURS });
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ openingHours: STORED_HOURS }) });
  });
});

// ---------------------------------------------------------------------------
// Try list (CONTEXT.md Try list; spec 2026-10-17 R6)
// ---------------------------------------------------------------------------

// Adapted from task-T.3-brief.md to Section S's actual exports: ids are minted
// inside lib/try-list.ts applyTryListInput (newTryEntryId is not injectable),
// so a new entry's id is checked by shape, not by value.
describe("Try list (CONTEXT.md Try list: shared by a thing to do and its placed copies)", () => {
  const LIST = [
    { id: "e1", text: "Lebkuchen", tried: true },
    { id: "e2", text: "Drei im Weggla", tried: false },
  ];
  const STORED = serializeTryList(LIST);
  const row = {
    id: "copy-1", tripId: "trip-1", forkId: null, stopId: "stop-1", sourceItemId: "idea-1", title: "Nuremberg market", category: "FOOD",
    date: "2027-12-02", startTime: null, endTime: null, address: null, link: null, booking: null, notes: null,
    hiddenFromShares: false, openingHours: null, tryList: STORED,
  };
  const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?");
  const written = (mock: typeof itemUpdateMock, n = 0) =>
    JSON.parse((mock.mock.calls[n][0] as { data: { tryList: string } }).data.tryList) as unknown;
  const freshId = expect.stringMatching(/^[a-z0-9]{8}$/);

  beforeEach(() => {
    itemFindUniqueMock.mockResolvedValue(row);
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null });
    itemUpdateMock.mockResolvedValue(row);
    itemFindManyMock.mockResolvedValue([{ id: "idea-1" }]); // the family's other member
    itemQueryRawMock.mockResolvedValue([{ id: "copy-1", tryList: STORED }, { id: "idea-1", tryList: STORED }]);
  });

  it("updateItem merges the list onto the locked one and writes the row and its family", async () => {
    expect(await updateItem("copy-1", { tryList: [{ id: "e2", text: "Drei im Weggla" }, { text: "Schäufele" }] })).toMatchObject({ success: true });
    const sql = sqlOf(itemQueryRawMock.mock.calls[0]);
    expect(sql).toMatch(/FOR UPDATE/);
    expect(sql).toMatch(/ORDER BY "id"/);
    expect(itemQueryRawMock.mock.calls[0].slice(1)).toEqual([expect.objectContaining({ values: ["copy-1", "idea-1"] })]);
    expect(written(itemUpdateMock)).toEqual([
      { id: "e2", text: "Drei im Weggla", tried: false },
      { id: freshId, text: "Schäufele", tried: false },
    ]);
    const next = (itemUpdateMock.mock.calls[0][0] as { data: { tryList: string } }).data.tryList;
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { tryList: next } });
    // The family read ran on the transaction, before the lock.
    expect(itemFindManyMock.mock.invocationCallOrder[0]).toBeLessThan(itemQueryRawMock.mock.invocationCallOrder[0]);
  });

  it("an edit from a dialog opened before a tick keeps the tick (it reads the locked row, not the one it held)", async () => {
    // The held row says e2 is untried; the locked row says the partner has just ticked it.
    const ticked = serializeTryList([LIST[0], { ...LIST[1], tried: true }]);
    itemQueryRawMock.mockResolvedValue([{ id: "copy-1", tryList: ticked }, { id: "idea-1", tryList: ticked }]);
    await updateItem("copy-1", { tryList: [{ id: "e1", text: "Lebkuchen" }, { id: "e2", text: "Drei im Weggla (Bratwurst)" }] });
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "copy-1" },
      data: expect.objectContaining({
        tryList: serializeTryList([
          { id: "e1", text: "Lebkuchen", tried: true },
          { id: "e2", text: "Drei im Weggla (Bratwurst)", tried: true },
        ]),
      }),
    });
  });

  it("updateItem that names no Try list leaves it, and the family, alone", async () => {
    await updateItem("copy-1", { notes: "cash only" });
    const call = itemUpdateMock.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data).not.toHaveProperty("tryList");
    expect(itemQueryRawMock).not.toHaveBeenCalled();
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("a notes-only edit never blocks on, or rewrites, a stored list that no longer parses", async () => {
    itemFindUniqueMock.mockResolvedValue({ ...row, tryList: "not json" });
    expect(await updateItem("copy-1", { notes: "cash only" })).toMatchObject({ success: true });
    expect(itemUpdateMock.mock.calls[0][0]).not.toHaveProperty("data.tryList");
  });

  it("a save that also makes the Item a Surprise keeps its list and hours off the family (I1)", async () => {
    setSurpriseMock.mockResolvedValue({ success: true });
    await updateItem("copy-1", { tryList: [{ id: "e1", text: "Lebkuchen" }, { text: "Secret" }], surpriseForIds: ["partner-1"] });
    expect(written(itemUpdateMock)).toEqual([LIST[0], { id: freshId, text: "Secret", tried: false }]);
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
    expect(itemQueryRawMock.mock.calls[0].slice(1)).toEqual([expect.objectContaining({ values: ["copy-1"] })]);
  });

  it("a save that also moves the Item into a live Surprise's Stop keeps its list and hours off the family (I1)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "hidden-stop", tripId: "trip-1", forkId: null });
    surpriseRootForMock.mockImplementation(async (ref: { stopId?: string }) => (ref.stopId === "hidden-stop" ? { type: "STOP", id: "hidden-stop" } : null));
    await updateItem("copy-1", {
      stopId: "hidden-stop",
      tryList: [{ id: "e1", text: "Lebkuchen" }],
      openingHours: { week: { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] }, seasons: [], closed: [] },
    });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: expect.objectContaining({ stopId: "hidden-stop", tryList: serializeTryList([LIST[0]]) }) });
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("updateItem with hours only shares the hours, not the list", async () => {
    await updateItem("copy-1", { openingHours: { week: { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] }, seasons: [], closed: [] } });
    expect(itemUpdateMock.mock.calls[0][0]).not.toHaveProperty("data.tryList");
    expect(itemUpdateManyMock.mock.calls[0][0]).not.toHaveProperty("data.tryList");
  });

  it("updateItem with null clears the list for the family", async () => {
    await updateItem("copy-1", { tryList: null });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: expect.objectContaining({ tryList: null }) });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { tryList: null } });
  });

  it("refuses a 31-entry list on the field and writes nothing", async () => {
    const r = await updateItem("copy-1", { tryList: Array.from({ length: 31 }, (_, i) => ({ text: `Thing ${i}` })) });
    expect(r).toMatchObject({ success: false, errors: { tryList: ["At most 30 things to try"] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("updateItem records the edit after commit, against the locked list", async () => {
    // The partner renamed e2 after the dialog's row was read: the Activity
    // line starts from the locked list, so it names only this edit.
    const renamed = serializeTryList([LIST[0], { ...LIST[1], text: "Weggla" }]);
    itemQueryRawMock.mockResolvedValue([{ id: "copy-1", tryList: renamed }, { id: "idea-1", tryList: renamed }]);
    itemUpdateMock.mockResolvedValue({ ...row, tryList: serializeTryList([LIST[0], { ...LIST[1], text: "Weggla" }, { id: "e3", text: "Schäufele", tried: false }]) });
    await updateItem("copy-1", { tryList: [{ id: "e1", text: "Lebkuchen" }, { id: "e2", text: "Weggla" }, { text: "Schäufele" }] });
    expect(recordActivity).toHaveBeenCalledTimes(1);
    // `from` is the locked list ("Weggla"), not the pre-read row's ("Drei im Weggla").
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: [{ field: "tryList", label: "Try list", from: "Lebkuchen, Weggla", to: "Lebkuchen, Weggla, Schäufele" }],
      }),
    );
    expect(transactionMock.mock.invocationCallOrder[0]).toBeLessThan((recordActivity as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]);
  });

  it("createItem stores a list given on create, with fresh ids, ticks as given", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "new-item", title: "Market" });
    await createItem("trip-1", { title: "Market", category: "FOOD", tryList: [{ text: "Lebkuchen", tried: true }, { text: "Glühwein" }] });
    const data = (itemCreateMock.mock.calls[0][0] as { data: { tryList: string } }).data;
    expect(JSON.parse(data.tryList)).toEqual([
      { id: freshId, text: "Lebkuchen", tried: true },
      { id: freshId, text: "Glühwein", tried: false },
    ]);
  });

  it("createItem with no list stores none", async () => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "new-item", title: "Market" });
    await createItem("trip-1", { title: "Market", category: "FOOD" });
    expect(itemCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ tryList: null }) });
  });

  it("setTryList writes only the list, shares it, records the edit, and revalidates the plan", async () => {
    itemUpdateMock.mockResolvedValue({ ...row, tryList: serializeTryList([LIST[0]]) });
    expect(await setTryList("copy-1", [{ id: "e1", text: "Lebkuchen" }])).toEqual({ success: true });
    expect(sqlOf(itemQueryRawMock.mock.calls[0])).toMatch(/FOR UPDATE/);
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: { tryList: serializeTryList([LIST[0]]) } });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { tryList: serializeTryList([LIST[0]]) } });
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ verb: "UPDATED", entityType: "ITEM", entityId: "copy-1" }));
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
    expect(locateVenueMock).not.toHaveBeenCalled();
  });

  it("setTryList's Activity line reads as the list; a tick-only change carries no change (lib/activity-record drops it)", async () => {
    itemUpdateMock.mockResolvedValue({ ...row, tryList: serializeTryList([...LIST, { id: "e3", text: "Schäufele", tried: false }]) });
    await setTryList("copy-1", [{ id: "e1", text: "Lebkuchen" }, { id: "e2", text: "Drei im Weggla" }, { text: "Schäufele" }]);
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: [{ field: "tryList", label: "Try list", from: "Lebkuchen, Drei im Weggla", to: "Lebkuchen, Drei im Weggla, Schäufele" }],
      }),
    );
    vi.mocked(recordActivity).mockClear();
    itemUpdateMock.mockResolvedValue({ ...row, tryList: serializeTryList([LIST[0], { ...LIST[1], tried: true }]) });
    await setTryList("copy-1", [{ id: "e1", text: "Lebkuchen" }, { id: "e2", text: "Drei im Weggla", tried: true }]);
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ changes: [] }));
  });

  it("setTryList with null clears the list for the family", async () => {
    await setTryList("copy-1", null);
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: { tryList: null } });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { tryList: null } });
  });

  it("setTryList checks access before writing, and a refused list writes nothing", async () => {
    await setTryList("copy-1", null);
    expectAccessCheckedBeforeWrite(requireRowAccessMock, itemUpdateMock);
    itemUpdateMock.mockClear();
    expect(await setTryList("copy-1", [{ text: "" }])).toMatchObject({ success: false, errors: { tryList: expect.any(Array) } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("setTryList: when the family write throws, no Activity is recorded", async () => {
    itemUpdateManyMock.mockRejectedValueOnce(new Error("boom"));
    await expect(setTryList("copy-1", [{ id: "e1", text: "Lebkuchen" }])).rejects.toThrow("boom");
    expect(recordActivity).not.toHaveBeenCalled();
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });

  it("tickTryEntry ticks one entry on the locked list and writes the row and its family, with no Activity", async () => {
    expect(await tickTryEntry("copy-1", "e2", true)).toEqual({ success: true });
    const next = serializeTryList([LIST[0], { ...LIST[1], tried: true }]);
    expect(sqlOf(itemQueryRawMock.mock.calls[0])).toMatch(/FOR UPDATE/);
    expect(itemQueryRawMock.mock.calls[0].slice(1)).toEqual([expect.objectContaining({ values: ["copy-1", "idea-1"] })]);
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: { tryList: next } });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { tryList: next } });
    expect(recordActivity).not.toHaveBeenCalled();
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("tickTryEntry builds on the locked list, so a tick made meanwhile on another entry is kept", async () => {
    const partnerTicked = serializeTryList([{ ...LIST[0], tried: false }, { ...LIST[1], tried: true }]);
    itemQueryRawMock.mockResolvedValue([{ id: "copy-1", tryList: partnerTicked }, { id: "idea-1", tryList: partnerTicked }]);
    await tickTryEntry("copy-1", "e1", true);
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "copy-1" },
      data: { tryList: serializeTryList([{ ...LIST[0], tried: true }, { ...LIST[1], tried: true }]) },
    });
  });

  it("an untick writes the list with the entry untried", async () => {
    await tickTryEntry("copy-1", "e1", false);
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: { tryList: serializeTryList([{ ...LIST[0], tried: false }, LIST[1]]) } });
  });

  it("a tick to the state it already has writes nothing", async () => {
    expect(await tickTryEntry("copy-1", "e1", true)).toEqual({ success: true });
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("a tick on an entry that is gone is refused on the field", async () => {
    expect(await tickTryEntry("copy-1", "gone", true)).toEqual({ success: false, errors: { tryList: ["That one is no longer on the list."] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
    itemQueryRawMock.mockResolvedValue([{ id: "copy-1", tryList: null }, { id: "idea-1", tryList: null }]);
    expect(await tickTryEntry("copy-1", "e1", true)).toMatchObject({ success: false });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("a tick reaches each family row on its own list: a diverged copy keeps its extra entry, a row without the entry is left alone (I2)", async () => {
    itemFindManyMock.mockResolvedValue([{ id: "idea-1" }, { id: "revealed" }, { id: "other" }]);
    const diverged = [...LIST, { id: "e9", text: "Feuerzangenbowle", tried: false }];
    itemQueryRawMock.mockResolvedValue([
      { id: "copy-1", tryList: STORED },
      { id: "idea-1", tryList: STORED },
      { id: "other", tryList: serializeTryList([{ id: "x1", text: "Something else", tried: false }]) },
      { id: "revealed", tryList: serializeTryList(diverged) },
    ]);
    expect(await tickTryEntry("copy-1", "e2", true)).toEqual({ success: true });
    const ticked = (list: typeof LIST) => serializeTryList(list.map((e) => (e.id === "e2" ? { ...e, tried: true } : e)));
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "copy-1" }, data: { tryList: ticked(LIST) } });
    expect(itemUpdateManyMock).toHaveBeenCalledTimes(2);
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["idea-1"] } }, data: { tryList: ticked(LIST) } });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { id: { in: ["revealed"] } }, data: { tryList: ticked(diverged) } });
  });

  it("a family row whose entry already has the tick is not written", async () => {
    itemQueryRawMock.mockResolvedValue([
      { id: "copy-1", tryList: STORED },
      { id: "idea-1", tryList: serializeTryList([LIST[0], { ...LIST[1], tried: true }]) },
    ]);
    await tickTryEntry("copy-1", "e2", true);
    expect(itemUpdateMock).toHaveBeenCalledTimes(1);
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("a tick revalidates the plan on every outcome, so a stale page reconciles (I3)", async () => {
    await tickTryEntry("copy-1", "e1", true); // unchanged: a partner already ticked it
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
    revalidateTripMock.mockClear();
    await tickTryEntry("copy-1", "gone", true);
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("tickTryEntry checks access before writing", async () => {
    await tickTryEntry("copy-1", "e2", true);
    expectAccessCheckedBeforeWrite(requireRowAccessMock, itemUpdateMock);
  });

  it("a tick on a Surprise row stays on it", async () => {
    surpriseRootForMock.mockResolvedValue({ kind: "ITEM", id: "copy-1" });
    itemQueryRawMock.mockResolvedValue([{ id: "copy-1", tryList: STORED }]);
    await tickTryEntry("copy-1", "e2", true);
    expect(itemUpdateMock).toHaveBeenCalledTimes(1);
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("a Surprise row's list reaches only itself, and locks only itself", async () => {
    surpriseRootForMock.mockResolvedValue({ kind: "ITEM", id: "copy-1" });
    itemQueryRawMock.mockResolvedValue([{ id: "copy-1", tryList: STORED }]);
    await setTryList("copy-1", [{ id: "e1", text: "Lebkuchen" }]);
    expect(itemQueryRawMock.mock.calls[0].slice(1)).toEqual([expect.objectContaining({ values: ["copy-1"] })]);
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });
});

describe("deleteItem with refund answers", () => {
  const paidCost = { id: "c1", paidMinor: 20000, paidAt: new Date("2026-06-01"), label: null, ownerType: "ITEM", ownerId: "item-1" };

  it("refuses a cost that is not this owner's, and deletes nothing", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", title: "Colosseum" });
    costFindManyMock.mockResolvedValue([]);

    const result = await deleteItem("item-1", [{ costId: "not-mine", refundMinor: 100, refundedAt: null }]);

    expect(result).toEqual({ success: false, errors: { _: [REFUND_MESSAGES.notThisThing] } });
    expect(itemDeleteMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
    expect(costDeleteManyMock).not.toHaveBeenCalled();
  });

  it("refuses more than was paid, and deletes nothing", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", title: "Colosseum" });
    costFindManyMock.mockResolvedValue([paidCost]);

    const result = await deleteItem("item-1", [{ costId: "c1", refundMinor: 25000, refundedAt: null }]);

    expect(result).toEqual({ success: false, errors: { _: [REFUND_MESSAGES.tooMuch] } });
    expect(itemDeleteMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });

  it("deletes and passes a valid answer through to the converted cost", async () => {
    itemFindUniqueMock.mockResolvedValue({ id: "item-1", tripId: "trip-1", title: "Colosseum" });
    costFindManyMock.mockResolvedValue([paidCost, { ...paidCost, id: "c2", paidMinor: null, paidAt: null }]);

    const result = await deleteItem("item-1", [{ costId: "c1", refundMinor: 15000, refundedAt: "2026-07-02" }]);

    expect(result.success).toBe(true);
    expect(itemDeleteMock).toHaveBeenCalledWith({ where: { id: "item-1" } });
    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: {
        ownerType: "OTHER",
        ownerId: null,
        label: "Colosseum (cancelled)",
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

describe("the inline Cost on a thing to do: paid currency", () => {
  const PAID_IN_HOME = { costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: "2026-06-01" };
  const owning = (cost: Record<string, unknown>) => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-pc", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "item-pc", title: "Visit the Museum", category: "SIGHTSEEING" });
    itemUpdateMock.mockResolvedValue({ id: "item-pc", title: "Visit the Museum", category: "SIGHTSEEING" });
    costFindManyMock.mockResolvedValue([
      { id: "cost-pc", costMinor: 55_000, currency: "EUR", paidMinor: null, paidAt: null, paidCurrency: null, refundMinor: null, refundedAt: null, ...cost },
    ]);
  };

  beforeEach(() => {
    itemFindFirstMock.mockResolvedValue(null);
    itemCreateMock.mockResolvedValue({ id: "item-new", title: "Visit the Museum" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });
  });

  it("creating it with a Cost paid in Home stores the paid currency", async () => {
    const result = await createItem("trip-1", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "aud" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).toMatchObject({ currency: "EUR", paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("creating it with a paid currency equal to the Cost's stores it as null", async () => {
    const result = await createItem("trip-1", { ...VALID_INPUT, ...PAID_IN_HOME, paidMinor: 55_000, paidCurrency: "EUR" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("creating it with a third paid currency is refused with the message", async () => {
    const result = await createItem("trip-1", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "GBP" });

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(itemCreateMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
  });

  it("creating it with a paid currency and nothing paid stores no paid currency", async () => {
    const result = await createItem("trip-1", { ...VALID_INPUT, costMinor: 55_000, currency: "EUR", paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing it with Paid unticked keeps the paid amount and its currency", async () => {
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });

    const result = await updateItem("item-pc", { ...VALID_INPUT, costMinor: 55_000, currency: "EUR", paidMinor: undefined, paidAt: null });

    expect(result.success).toBe(true);
    const data = costUpdateMock.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("paidMinor");
    expect(data.paidAt).toBeNull();
    expect(data.paidCurrency).toBe("AUD");
  });

  it("editing it to paid in Home writes the paid currency", async () => {
    owning({});

    const result = await updateItem("item-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("editing it naming the Cost's own currency as paid writes no paid currency", async () => {
    owning({});

    const result = await updateItem("item-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidMinor: 55_000, paidCurrency: "EUR" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing a Cost with no paid currency, paid and naming none, writes no paid currency", async () => {
    owning({});

    const result = await updateItem("item-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidMinor: 55_000 });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing a Cost with no paid currency to another currency, paid and naming none, writes no paid currency", async () => {
    owning({});

    const result = await updateItem("item-pc", { ...VALID_INPUT, ...PAID_IN_HOME, costMinor: 8_000_000, currency: "JPY", paidMinor: 8_000_000 });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ currency: "JPY" });
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing it with a third paid currency is refused with the message and writes nothing", async () => {
    owning({});

    const result = await updateItem("item-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "GBP" });

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });

  it("editing a Cost paid in Home to another currency keeps the paid currency, and to Home stores it as null", async () => {
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });
    await updateItem("item-pc", { ...VALID_INPUT, costMinor: 8_000_000, currency: "JPY" });
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });
    await updateItem("item-pc", { ...VALID_INPUT, costMinor: 90_512, currency: "AUD" });

    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ currency: "JPY", paidCurrency: "AUD" });
    expect(costUpdateMock.mock.calls[1][0].data).toMatchObject({ currency: "AUD", paidCurrency: null });
  });

  it("editing a Cost left paid in an old Home currency keeps it", async () => {
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "GBP" });
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });

    const result = await updateItem("item-pc", { ...VALID_INPUT, ...PAID_IN_HOME, paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidCurrency: "AUD" });
  });
});

// ---------------------------------------------------------------------------
// Skipped (CONTEXT.md Skipped)
// ---------------------------------------------------------------------------

describe("setItemSkipped", () => {
  const guardRow = (over: Record<string, unknown> = {}) => ({ id: "item-1", tripId: "trip-1", forkId: null, stopId: "stop-1", date: "2026-07-03", ...over });
  const fullRow = (over: Record<string, unknown> = {}) => ({ ...guardRow(), title: "Louvre", category: "SIGHTSEEING", skipped: false, ...over });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 UTC on the 3rd is already the 4th in Paris.
    vi.setSystemTime(new Date("2026-07-03T23:30:00Z"));
    stopFindUniqueMock.mockResolvedValue({ timezone: "Europe/Paris" });
  });
  afterEach(() => vi.useRealTimers());

  it("marks an Item on a day that has come as Skipped and records it as Activity", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow()).mockResolvedValueOnce(fullRow());
    itemUpdateMock.mockResolvedValue(fullRow({ skipped: true }));

    const result = await setItemSkipped("item-1", true);

    expect(result).toEqual({ success: true });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { skipped: true } });
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "ITEM",
        entityId: "item-1",
        changes: [expect.objectContaining({ field: "skipped", from: "No", to: "Yes" })],
      }),
    );
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("reads today in the Item's Stop's own zone: the Paris day just begun can be skipped", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow({ date: "2026-07-04" })).mockResolvedValueOnce(fullRow({ date: "2026-07-04" }));
    itemUpdateMock.mockResolvedValue(fullRow({ date: "2026-07-04", skipped: true }));

    expect(await setItemSkipped("item-1", true)).toEqual({ success: true });
    expect(stopFindUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "stop-1" } }));
  });

  it("un-skips", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow()).mockResolvedValueOnce(fullRow({ skipped: true }));
    itemUpdateMock.mockResolvedValue(fullRow({ skipped: false }));

    expect(await setItemSkipped("item-1", false)).toEqual({ success: true });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { skipped: false } });
  });

  it("un-skips even on a day still to come (a Stop ripple can carry a Skipped Item there)", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow({ date: "2026-07-09" })).mockResolvedValueOnce(fullRow({ date: "2026-07-09", skipped: true }));
    itemUpdateMock.mockResolvedValue(fullRow({ date: "2026-07-09", skipped: false }));

    expect(await setItemSkipped("item-1", false)).toEqual({ success: true });
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { skipped: false } });
  });

  it("refuses to un-skip an Item with no day", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow({ date: null }));

    expect(await setItemSkipped("item-1", false)).toEqual({ success: false, errors: { _: ["Only a day that has come can be skipped."] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("refuses a day that has not come yet, and writes nothing", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow({ date: "2026-07-05" }));

    const result = await setItemSkipped("item-1", true);

    expect(result).toEqual({ success: false, errors: { _: ["Only a day that has come can be skipped."] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("refuses an Item with no day", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow({ date: null }));

    const result = await setItemSkipped("item-1", true);

    expect(result).toEqual({ success: false, errors: { _: ["Only a day that has come can be skipped."] } });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("with no Stop, reads the Trip's own today", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow({ stopId: null, date: "2026-07-04" }));
    tripFindUniqueMock.mockResolvedValue({ homeTimezone: null, stops: [] });

    const result = await setItemSkipped("item-1", true);

    // No dated Stop and no Home zone: the Trip's today is UTC's, still the 3rd.
    expect(result).toEqual({ success: false, errors: { _: ["Only a day that has come can be skipped."] } });
    expect(tripFindUniqueMock).toHaveBeenCalled();
  });

  it("refuses a Traveller surprised by the Item before anything is read or written", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow());
    requireOutsideSurpriseMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));

    await expect(setItemSkipped("item-1", true)).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { itemId: "item-1" });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("canSkipItem judges the day the Item is about to move to, and writes nothing", async () => {
    itemFindUniqueMock.mockResolvedValueOnce(guardRow()).mockResolvedValueOnce(guardRow({ date: "2026-07-09" }));

    expect(await canSkipItem("item-1", { date: "2026-07-05" })).toEqual({ success: false, errors: { _: ["Only a day that has come can be skipped."] } });
    expect(await canSkipItem("item-1", { date: "2026-07-04" })).toEqual({ success: true });
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });
});

describe("a Skipped Item moved off its day is no longer Skipped", () => {
  it("rescheduleItem clears it", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", forkId: null, stopId: null, date: "2026-07-03" })
      .mockResolvedValueOnce({ id: "item-1", title: "Louvre", date: "2026-07-03", skipped: true });
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: "2026-07-10" });
    stopFindManyMock.mockResolvedValue([]);
    itemUpdateMock.mockResolvedValue({ id: "item-1", title: "Louvre", date: "2026-07-04", skipped: false });

    await rescheduleItem("item-1", "2026-07-04");

    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { date: "2026-07-04", stopId: null, skipped: false } });
  });

  it("scheduleItem onto another day clears it; a time change on the same day keeps it", async () => {
    const row = { id: "item-1", tripId: "trip-1", forkId: null, stopId: null, date: "2026-07-03", title: "Louvre", category: "SIGHTSEEING", startTime: null, endTime: null, skipped: true };
    itemFindUniqueMock.mockResolvedValue(row);
    itemUpdateMock.mockResolvedValue(row);

    await scheduleItem("item-1", { date: "2026-07-04" }, null);
    expect(itemUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ date: "2026-07-04", skipped: false }) }));

    await scheduleItem("item-1", { date: "2026-07-03", startTime: "10:00" }, null);
    expect(itemUpdateMock.mock.lastCall![0].data).not.toHaveProperty("skipped");
  });

  it("unscheduleItem back to things to do clears it", async () => {
    itemFindUniqueMock
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1" })
      .mockResolvedValueOnce({ id: "item-1", tripId: "trip-1", sourceItemId: null, date: "2026-07-03", stopId: "stop-1", title: "Louvre", skipped: true });

    await unscheduleItem("item-1");

    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { date: null, skipped: false } });
  });

  it("updateItem onto another day clears it; an edit that keeps the day keeps it", async () => {
    const row = { id: "item-1", tripId: "trip-1", forkId: null, stopId: null, title: "Louvre", category: "SIGHTSEEING", date: "2026-07-03", startTime: null, endTime: null, address: null, link: null, booking: null, notes: null, hiddenFromShares: false, bookingState: "NONE", bookingStateSet: false, bookBy: null, skipped: true };
    itemFindUniqueMock.mockResolvedValue(row);
    itemUpdateMock.mockResolvedValue(row);

    await updateItem("item-1", { date: "2026-07-05" });
    expect(itemUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ date: "2026-07-05", skipped: false }) }));

    await updateItem("item-1", { notes: "x" });
    expect(itemUpdateMock.mock.lastCall![0].data).not.toHaveProperty("skipped");
  });
});
