import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";
import { stop } from "@/test/builders";

/**
 * Tests for the stops server actions.
 *
 * Mocks:
 *   - lib/db          → assert Prisma call shapes without hitting the database
 *   - lib/guards      → requireTripAccess returns a predictable membership
 *   - lib/revalidate   → revalidateTrip is a spy
 *   - lib/geocode     → never hits the network
 *   - lib/firm-up     → flowDates is tested in isolation; here we just verify wiring
 */

const {
  requireTripAccessMock,
  requirePlanAccessMock,
  revalidateTripMock,
  geocodePlaceDetailedMock,
  stopFindFirstMock,
  stopFindUniqueMock,
  stopFindManyMock,
  stopFindUniqueTxMock,
  stopCreateMock,
  stopUpdateMock,
  stopDeleteMock,
  queryRawMock,
  transactionMock,
  reminderDeleteManyMock,
  itemUpdateManyMock,
  tripFindUniqueMock,
  tripUpdateMock,
  chapterUpdateMock,
  chapterFindUniqueMock,
  chapterFindManyMock,
  accommodationFindManyMock,
  accommodationUpdateMock,
  itemFindManyMock,
  itemUpdateMock,
  costFindManyMock,
  costUpdateMock,
  costDeleteManyMock,
  attachmentFindManyMock,
  attachmentDeleteManyMock,
  attachmentCountMock,
  noteDeleteManyMock,
  noteCountMock,
  transportFindManyMock,
} = vi.hoisted(() => {
  const stopFindFirstMock = vi.fn();
  const stopFindUniqueMock = vi.fn();
  const stopFindManyMock = vi.fn();
  // shiftStopPayloadTx reads the re-dated Stop's own plan (tripId/forkId) to
  // load the Stops that cover each day (ADR 0055). Kept separate from
  // `stopFindUniqueMock` so it never consumes the `mockResolvedValueOnce`
  // queues the actions' own `before` reads rely on.
  const stopFindUniqueTxMock = vi.fn();
  const stopCreateMock = vi.fn();
  const stopUpdateMock = vi.fn();
  const stopDeleteMock = vi.fn();
  const queryRawMock = vi.fn();
  const accommodationFindManyMock = vi.fn();
  const accommodationUpdateMock = vi.fn();
  const itemFindManyMock = vi.fn();
  const itemUpdateMock = vi.fn();
  const costFindManyMock = vi.fn().mockResolvedValue([]);
  const costUpdateMock = vi.fn().mockResolvedValue({ id: "cost-1" });
  const costDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const attachmentFindManyMock = vi.fn().mockResolvedValue([]);
  const attachmentDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const attachmentCountMock = vi.fn().mockResolvedValue(0);
  const noteDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const noteCountMock = vi.fn().mockResolvedValue(0);
  const transportFindManyMock = vi.fn().mockResolvedValue([]);
  // ARCH-DAT-3 (fix round 1, I3): cleanupTargetSideDataTx runs for real here
  // (see the comment below the target-cleanup mock) and now schedules blob
  // retention INSIDE the tx via scheduleBlobDeletion(keys, tx) — the fake tx
  // needs deletedBlob.createMany so that call has somewhere real to land
  // instead of silently erroring.
  const deletedBlobCreateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const reminderDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const itemUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const transactionMock = vi.fn(async (arg: unknown) => {
    // Interactive form: invoke the callback with a tx client.
    if (typeof arg === "function") {
      return (arg as (tx: unknown) => unknown)({
        $queryRaw: queryRawMock,
        stop: { update: stopUpdateMock, create: stopCreateMock, findMany: stopFindManyMock, findUnique: stopFindUniqueTxMock, delete: stopDeleteMock },
        chapter: { findMany: chapterFindManyMock, findUnique: chapterFindUniqueMock, update: chapterUpdateMock },
        item: { findMany: itemFindManyMock, update: itemUpdateMock, updateMany: itemUpdateManyMock },
        accommodation: { findMany: accommodationFindManyMock, update: accommodationUpdateMock },
        trip: { findUnique: tripFindUniqueMock, update: tripUpdateMock },
        cost: { findMany: costFindManyMock, update: costUpdateMock, deleteMany: costDeleteManyMock },
        attachment: { findMany: attachmentFindManyMock, deleteMany: attachmentDeleteManyMock },
        note: { deleteMany: noteDeleteManyMock },
        reminder: { deleteMany: reminderDeleteManyMock },
        deletedBlob: { createMany: deletedBlobCreateManyMock },
      });
    }
    // Array form (kept for any batch-transaction callers).
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg;
  });
  const tripFindUniqueMock = vi.fn();
  const tripUpdateMock = vi.fn();
  const chapterUpdateMock = vi.fn();
  const chapterFindUniqueMock = vi.fn();
  const chapterFindManyMock = vi.fn();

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
    geocodePlaceDetailedMock: vi.fn().mockResolvedValue({ lat: 1, lng: 2, city: "Tokyo", country: "Japan", countryCode: "jp", name: "Tokyo" }),
    stopFindFirstMock,
    stopFindUniqueMock,
    stopFindManyMock,
    stopFindUniqueTxMock,
    stopCreateMock,
    stopUpdateMock,
    stopDeleteMock,
    queryRawMock,
    transactionMock,
    reminderDeleteManyMock,
    itemUpdateManyMock,
    tripFindUniqueMock,
    tripUpdateMock,
    chapterUpdateMock,
    chapterFindUniqueMock,
    chapterFindManyMock,
    accommodationFindManyMock,
    accommodationUpdateMock,
    itemFindManyMock,
    itemUpdateMock,
    costFindManyMock,
    costUpdateMock,
    costDeleteManyMock,
    attachmentFindManyMock,
    attachmentDeleteManyMock,
    attachmentCountMock,
    noteDeleteManyMock,
    noteCountMock,
    transportFindManyMock,
  };
});

const requireOutsideSurpriseMock = vi.hoisted(() => vi.fn());
// requireStopAccess is now a thin adapter over requireRowAccess (Task 4) —
// forward to the same stopFindUniqueMock/requireTripAccessMock/
// requireOutsideSurpriseMock every test already seeds, so existing
// mockResolvedValueOnce chains for the guard's own lookup keep working
// unchanged.
const requireRowAccessMock = vi.hoisted(() =>
  vi.fn(async () => {
    const row = await stopFindUniqueMock();
    // Mirror the real guard's load → notFound() short-circuit: this file
    // never mocks next/navigation, so reach for the real notFound(), which
    // throws the same Error (message/digest "NEXT_HTTP_ERROR_FALLBACK;404")
    // production does.
    if (!row) {
      const { notFound } = await import("next/navigation");
      notFound();
    }
    const { user, membership } = await requireTripAccessMock(row.tripId);
    const surpriseOf = await requireOutsideSurpriseMock(user.id, { stopId: row.id });
    return { row, user, membership, surpriseOf };
  }),
);
vi.mock("@/lib/guards", async () => {
  // isTripOwnerOrAdmin (ARCH-BND-3) lives in lib/access.ts, which is
  // framework/db-free, so it can be imported for real here — unlike
  // lib/guards.ts itself, which also imports lib/auth (Better Auth →
  // next/server), a module graph this test file never otherwise loads. Only
  // requireTripAccess needs db mocking (see trips.test.ts / invites.test.ts
  // for the same pattern).
  const { isTripOwnerOrAdmin } = await import("@/lib/access");
  return {
    requireTripAccess: requireTripAccessMock,
    requirePlanAccess: requirePlanAccessMock,
    requireRowAccess: requireRowAccessMock,
    isTripOwnerOrAdmin,
  };
});
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: revalidateTripMock }));
vi.mock("@/lib/geocode", () => ({ geocodePlaceDetailed: geocodePlaceDetailedMock }));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/surprise-guard", () => ({
  requireOutsideSurprise: requireOutsideSurpriseMock,
  surpriseRootFor: vi.fn().mockResolvedValue(null),
  surpriseRootForEntity: vi.fn().mockResolvedValue(null),
}));
// F4: the soft-end rule is tested on its own (lib/soft-end.test.ts) and
// against Postgres (test/integration/soft-end-date.test.ts); here we only
// check that each dating write runs it for its plan, and revalidates the
// layout when it grew.
const growTripEndTxMock = vi.hoisted(() => vi.fn(async (): Promise<string | null> => null));
vi.mock("@/server/actions/trip-window", () => ({
  growTripEndTx: growTripEndTxMock,
  tripWindowScopes: (g: string | null) => (g ? ["trip"] : []),
}));
vi.mock("@/lib/db", () => ({
  db: {
    stop: {
      findFirst: stopFindFirstMock,
      findUnique: stopFindUniqueMock,
      findMany: stopFindManyMock,
      create: stopCreateMock,
      update: stopUpdateMock,
      delete: stopDeleteMock,
    },
    transport: {
      findMany: transportFindManyMock,
    },
    trip: {
      findUnique: tripFindUniqueMock,
      update: tripUpdateMock,
    },
    chapter: {
      update: chapterUpdateMock,
      findUnique: chapterFindUniqueMock,
      findMany: chapterFindManyMock,
    },
    accommodation: {
      findMany: accommodationFindManyMock,
      update: accommodationUpdateMock,
    },
    item: {
      findMany: itemFindManyMock,
      update: itemUpdateMock,
    },
    cost: {
      findMany: costFindManyMock,
    },
    attachment: {
      count: attachmentCountMock,
    },
    note: {
      count: noteCountMock,
    },
    $transaction: transactionMock,
  },
}));

// Partial mock: cleanupTargetSideDataTx runs for REAL against the tx fixture
// above (mirrors Task 2's accommodation/items/transport test approach) so
// deleteStop's tx-scoped cleanup — including its ARCH-DAT-3 blob-retention
// scheduling, now done inside that same tx (fix round 1, I3) — is exercised
// end-to-end; only the legacy non-tx cleanupTargetSideData is stubbed.
// deleteBlobsBestEffort was deleted (fix round 1, I4) — its post-commit
// scheduling call moved inside cleanupTargetSideDataTx itself.
vi.mock("@/server/actions/target-cleanup", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/actions/target-cleanup")>();
  return {
    ...real,
    cleanupTargetSideData: vi.fn().mockResolvedValue(undefined),
  };
});

// Partial mock: planTripFirmUp defaults to its REAL implementation (wrapped in
// a spy) so every existing firmUpTrip test keeps exercising real flow logic.
// One Task 9 test overrides it via mockReturnValueOnce to drive firmUpTrip's
// write loop with a result the real flowDates would never organically produce
// (an already-scheduled stop being re-dated), in order to unit-test the new
// shiftStopPayloadTx guard in isolation — mirroring this file's documented
// philosophy that flowDates/planTripFirmUp are tested in isolation elsewhere
// and this file "just verifies wiring".
vi.mock("@/lib/firm-up", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/firm-up")>();
  return { ...actual, planTripFirmUp: vi.fn(actual.planTripFirmUp) };
});

// Partial mock: the lone-Stop rule (ADR 0073) is tested in stop-flow.test.ts;
// here it is a spy so each write path's call is observable without the tx
// fixture needing stop.count/trip reads. Every other stop-flow helper runs for real.
vi.mock("./stop-flow", async (importOriginal) => {
  const mod = await importOriginal<typeof import("./stop-flow")>();
  return { ...mod, scheduleLoneStopTx: vi.fn().mockResolvedValue(false) };
});

import {
  createStop,
  updateStop,
  deleteStop,
  previewStopDeletion,
  moveStop,
  reorderStops,
  restoreStops,
  setStopDates,
  firmUpSegment,
  firmUpTrip,
  toggleStopPin,
  makeStopRough,
  setStopNotes,
  setStopLocalTravelMode,
  setStopNights,
} from "./stops";
import { recomputeChapterSpans, shiftStopPayloadTx, scheduleLoneStopTx } from "./stop-flow";
import type { Prisma } from "@prisma/client";
import { planTripFirmUp } from "@/lib/firm-up";
import { chapterSpan } from "@/lib/chapter-span";
import { recordActivity } from "@/lib/activity-record";

const VALID_INPUT = {
  mode: "scheduled" as const,
  name: "London",
  country: "United Kingdom",
  timezone: "Europe/London",
  arriveDate: "2026-07-01",
  departDate: "2026-07-05",
};

const ROUGH_INPUT = {
  mode: "rough" as const,
  name: "Rome",
  country: "Italy",
  nights: 3,
  chapterId: "ch-1",
};

beforeEach(() => {
  vi.clearAllMocks();
  // Reset requireTripAccess to always succeed
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
  // Default: nothing is inside a live Surprise.
  requireOutsideSurpriseMock.mockResolvedValue(null);
  // Default: chapter lookup returns a real-plan chapter (forkId null)
  chapterFindUniqueMock.mockResolvedValue({ id: "ch-1", tripId: "trip-1", forkId: null });
  // Default: stop.findMany returns no rows (individual tests override as needed).
  stopFindManyMock.mockResolvedValue([]);
  // Default: the in-tx stop.findUnique (shiftStopPayloadTx's plan lookup, ADR
  // 0055) resolves the re-dated stop to the real plan.
  stopFindUniqueTxMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
  // Default: $queryRaw (the FOR UPDATE lock helpers) returns no rows; tests
  // that care about the locked row set override this explicitly.
  queryRawMock.mockResolvedValue([]);
  // Default: chapter.findMany returns no chapters (recomputeChapterSpans is a no-op).
  chapterFindManyMock.mockResolvedValue([]);
  // Default: chapter.update is a no-op.
  chapterUpdateMock.mockResolvedValue({});
  // Default: accommodation.findMany returns no rows (most tests don't exercise cascade cleanup).
  accommodationFindManyMock.mockResolvedValue([]);
  // Default: accommodation.update / item.findMany / item.update are no-ops.
  accommodationUpdateMock.mockResolvedValue({});
  itemFindManyMock.mockResolvedValue([]);
  itemUpdateMock.mockResolvedValue({});
  // Default: cost.findMany returns no rows; update/deleteMany are no-ops
  // (most tests don't exercise deleteStop's cascade cost cleanup).
  costFindManyMock.mockResolvedValue([]);
  costUpdateMock.mockResolvedValue({});
  costDeleteManyMock.mockResolvedValue({ count: 0 });
  // Default: attachment/note cleanup (cleanupTargetSideDataTx) is a no-op.
  attachmentFindManyMock.mockResolvedValue([]);
  attachmentDeleteManyMock.mockResolvedValue({ count: 0 });
  noteDeleteManyMock.mockResolvedValue({ count: 0 });
  // Default: previewStopDeletion's attachment/note counts are zero.
  attachmentCountMock.mockResolvedValue(0);
  noteCountMock.mockResolvedValue(0);
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// createStop
// ---------------------------------------------------------------------------

describe("plan-scope: createStop sortOrder", () => {
  it("computes sortOrder within the real plan only (forkId null)", async () => {
    stopFindFirstMock.mockResolvedValue({ sortOrder: 2 });
    stopCreateMock.mockResolvedValue({ id: "stop-1", name: "Rome" });

    await createStop("trip-1", ROUGH_INPUT);

    expect(stopFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: null }),
      }),
    );
  });
});

describe("plan-scope: applyStopDates ripple findMany", () => {
  it("fetches following stops within the real plan only (forkId null)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "b", tripId: "trip-1", sortOrder: 1, arriveDate: null, departDate: null, nights: null, pinned: false });
    stopFindManyMock.mockResolvedValue([]);
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-07-10" });
    tripUpdateMock.mockResolvedValue({});

    await setStopDates("b", { arriveDate: "2026-07-12", departDate: "2026-07-15" });

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: null }),
      }),
    );
  });
});

describe("plan-scope: createStop with forkId", () => {
  it("creates a stop in the given fork with fork-scoped sortOrder", async () => {
    stopFindFirstMock.mockResolvedValue({ sortOrder: 1 });
    stopCreateMock.mockResolvedValue({ id: "s9", name: "Bern" });
    chapterFindUniqueMock.mockResolvedValue(null); // no chapter for this test

    await createStop("trip-1", { mode: "rough" as const, name: "Bern", nights: 2 }, "fork-9");

    expect(stopFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: "fork-9" }) }),
    );
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: "fork-9", sortOrder: 2 }),
    });
  });

  it("writes forkId: null on create when no forkId is passed (real plan)", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "s10", name: "Rome" });

    await createStop("trip-1", ROUGH_INPUT);

    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: null }),
    });
  });

  it("rejects a rough stop whose chapterId belongs to a different plan", async () => {
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-1", tripId: "trip-1", forkId: "other-fork" });
    stopFindFirstMock.mockResolvedValue(null);

    const result = await createStop("trip-1", ROUGH_INPUT, "fork-9");

    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.chapterId).toBeDefined();
    expect(stopCreateMock).not.toHaveBeenCalled();
  });

  it("TB-03: createStop refuses a Chapter from another Trip even on the real plan", async () => {
    chapterFindUniqueMock.mockResolvedValueOnce({ tripId: "trip-OTHER", forkId: null, startDate: null });
    const r = await createStop("trip-1", { mode: "rough", name: "Rome", country: "Italy", nights: 2, chapterId: "ch-other" } as never);
    expect(r).toMatchObject({ success: false, errors: { chapterId: ["Chapter does not belong to this plan"] } });
    expect(stopCreateMock).not.toHaveBeenCalled();
  });

  it("Review Focus 1: a forkId that is not this Trip's Fork is not found, nothing written", async () => {
    requirePlanAccessMock.mockRejectedValueOnce(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
    await expect(
      createStop("trip-1", { mode: "rough", name: "Rome", country: "Italy", nights: 2 } as never, "fork-x"),
    ).rejects.toThrow(/404/);
    expect(stopCreateMock).not.toHaveBeenCalled();
  });
});

describe("plan-scope: applyStopDates ripple scoped to edited stop's forkId", () => {
  it("fetches following stops scoped to the fork when the edited stop is in a fork", async () => {
    // requireStopAccess returns a fork stop
    stopFindUniqueMock.mockResolvedValue({
      id: "fork-stop-1",
      tripId: "trip-1",
      sortOrder: 0,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
      forkId: "fork-9",
    });
    stopFindManyMock.mockResolvedValue([]);
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-07-20" });
    tripUpdateMock.mockResolvedValue({});

    await setStopDates("fork-stop-1", { arriveDate: "2026-07-12", departDate: "2026-07-15" });

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: "fork-9" }),
      }),
    );
  });
});

describe("plan-scope: firmUpSegment/firmUpTrip findMany", () => {
  it("firmUpSegment fetches stops within the real plan only (forkId null)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: "it", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    chapterFindUniqueMock.mockResolvedValue({ name: "Italy", startDate: null, endDate: null });
    chapterUpdateMock.mockResolvedValue({});

    await firmUpSegment({ tripId: "trip-1", chapterId: "it" });

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: null }),
      }),
    );
  });
});

describe("createStop", () => {
  it("creates a stop with sortOrder = 0 when no stops exist", async () => {
    stopFindFirstMock.mockResolvedValue(null); // no existing stops
    stopCreateMock.mockResolvedValue({ id: "stop-1" });

    const result = await createStop("trip-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(stopCreateMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: "trip-1",
        name: "London",
        country: "United Kingdom",
        timezone: "Europe/London",
        arriveDate: "2026-07-01",
        departDate: "2026-07-05",
        sortOrder: 0,
      }),
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("sets sortOrder = max + 1 when stops already exist", async () => {
    stopFindFirstMock.mockResolvedValue({ sortOrder: 2 });
    stopCreateMock.mockResolvedValue({ id: "stop-2" });

    await createStop("trip-1", VALID_INPUT);

    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 3 }),
    });
  });

  it("returns the new Stop's id, scheduled or rough", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-new" });
    expect(await createStop("trip-1", VALID_INPUT)).toMatchObject({ success: true, id: "stop-new" });
    stopCreateMock.mockResolvedValue({ id: "stop-rough" });
    expect(await createStop("trip-1", { mode: "rough", name: "Paris", nights: 2 })).toMatchObject({ success: true, id: "stop-rough" });
  });

  it("createStop with a picked place stores placeId and looks nothing up", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });

    await createStop("trip-1", { ...VALID_INPUT, placeId: "london-id", lat: 51.5, lng: -0.12, countryCode: "gb" });
    await createStop("trip-1", { ...ROUGH_INPUT, placeId: "london-id", lat: 51.5, lng: -0.12, countryCode: "gb" });

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopCreateMock).toHaveBeenCalledTimes(2);
    for (const [arg] of stopCreateMock.mock.calls) expect(arg.data).toMatchObject({ placeId: "london-id", lat: 51.5, lng: -0.12, countryCode: "gb" });
  });

  it("createStop with a picked place after an anchor stores placeId and looks nothing up", async () => {
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });

    await createStop("trip-1", { ...ROUGH_INPUT, placeId: "london-id", lat: 51.5, lng: -0.12 }, undefined, "a");
    await createStop("trip-1", { ...VALID_INPUT, placeId: "london-id", lat: 51.5, lng: -0.12 }, undefined, "a");

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    for (const [arg] of stopCreateMock.mock.calls) expect(arg.data).toMatchObject({ placeId: "london-id", lat: 51.5, lng: -0.12 });
  });

  it("a rough createStop whose point came without a place ID still looks it up, as before", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    geocodePlaceDetailedMock.mockResolvedValue({ lat: 41.9, lng: 12.5, countryCode: "it", placeId: "found-id" });

    await createStop("trip-1", { ...ROUGH_INPUT, lat: 41.89, lng: 12.49 });

    expect(geocodePlaceDetailedMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ countryCode: "it", placeId: "found-id" }) });
  });

  it("createStop that looks its place up stores the found placeId", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    geocodePlaceDetailedMock.mockResolvedValue({ lat: 51.5074, lng: -0.1278, countryCode: "gb", placeId: "found-id" });

    await createStop("trip-1", VALID_INPUT);
    await createStop("trip-1", ROUGH_INPUT);

    for (const [arg] of stopCreateMock.mock.calls) expect(arg.data).toMatchObject({ placeId: "found-id", lat: 51.5074 });
  });

  it("calls geocodePlaceDetailed when lat/lng are not provided", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    geocodePlaceDetailedMock.mockResolvedValue({ lat: 51.5074, lng: -0.1278, city: "London", country: "United Kingdom", countryCode: "gb", name: "London, UK" });

    await createStop("trip-1", VALID_INPUT);

    expect(geocodePlaceDetailedMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: 51.5074, lng: -0.1278, countryCode: "gb" }),
    });
  });

  it("stores derived countryCode from geocodePlaceDetailed result", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    geocodePlaceDetailedMock.mockResolvedValue({ lat: 35.6762, lng: 139.6503, city: "Tokyo", country: "Japan", countryCode: "jp", name: "Tokyo, Japan" });

    await createStop("trip-1", VALID_INPUT);

    expect(geocodePlaceDetailedMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ countryCode: "jp" }),
    });
  });

  it("uses provided lat/lng and skips geocode", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });

    await createStop("trip-1", { ...VALID_INPUT, lat: 10, lng: 20 });

    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ lat: 10, lng: 20 }),
    });
  });

  it("returns validation error and does not write when name is empty", async () => {
    const result = await createStop("trip-1", { ...VALID_INPUT, name: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.name).toBeDefined();
    }
    expect(stopCreateMock).not.toHaveBeenCalled();
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });

  it("returns validation error when departDate is before arriveDate", async () => {
    const result = await createStop("trip-1", {
      ...VALID_INPUT,
      arriveDate: "2026-07-10",
      departDate: "2026-07-05",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.departDate).toBeDefined();
    }
    expect(stopCreateMock).not.toHaveBeenCalled();
  });

  it("creates a rough stop with nights, chapterId, null dates/timezone, and geocodes for countryCode", async () => {
    stopFindFirstMock.mockResolvedValue({ sortOrder: 1 });
    stopCreateMock.mockResolvedValue({ id: "stop-9" });
    // Default mock returns { lat:1, lng:2, countryCode:"jp" } — rough stops now geocode too.
    const result = await createStop("trip-1", ROUGH_INPUT);
    expect(result.success).toBe(true);
    expect(geocodePlaceDetailedMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: "trip-1",
        name: "Rome",
        country: "Italy",
        countryCode: "jp",
        nights: 3,
        chapterId: "ch-1",
        arriveDate: null,
        departDate: null,
        timezone: null,
        pinned: false,
        sortOrder: 2,
      }),
    });
  });

  it("records CREATED activity for a scheduled stop", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1", name: "London" });

    await createStop("trip-1", VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "STOP", entityLabel: "London" }),
    );
  });

  it("records CREATED activity for a rough stop", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-9", name: "Rome" });

    await createStop("trip-1", ROUGH_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "STOP", entityLabel: "Rome" }),
    );
  });
  it("is access-checked before the write", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });

    await createStop("trip-1", VALID_INPUT);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", undefined);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, stopCreateMock);
  });
});

describe("F4: dating Stop writes grow the soft end", () => {
  it("createStop (scheduled, append) runs the rule for its plan inside the create's transaction", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    growTripEndTxMock.mockResolvedValueOnce("2026-07-05");

    await createStop("trip-1", VALID_INPUT);

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
    expect(stopCreateMock.mock.invocationCallOrder[0]).toBeLessThan(growTripEndTxMock.mock.invocationCallOrder[0]);
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "trip");
  });

  it("createStop (scheduled, insert after an anchor) runs it too", async () => {
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null, arriveDate: "2026-06-25" }]);
    stopCreateMock.mockResolvedValue({ id: "stop-2" });
    chapterFindManyMock.mockResolvedValue([]);

    await createStop("trip-1", VALID_INPUT, undefined, "a");

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
  });

  it("a rough createStop dates nothing, so it doesn't run the rule", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-r" });

    await createStop("trip-1", { mode: "rough", name: "Paris", nights: 2 });

    expect(growTripEndTxMock).not.toHaveBeenCalled();
  });

  it("updateStop (scheduled) runs the rule for the Stop's plan", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", forkId: null, name: "London", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false });
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);

    // `name` is needed: the PATCH merges onto this row and the schema requires it.
    expect(await updateStop("stop-1", { departDate: "2026-07-09" })).toEqual({ success: true });

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
  });

  it("reorderStops runs it through the reflow", async () => {
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([{ id: "a", tripId: "t1", arriveDate: null }]);
    stopUpdateMock.mockResolvedValue({});

    await reorderStops("t1", [{ id: "a", chapterId: null }]);

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "t1", null);
  });

  it("restoreStops (Undo) runs it after the verbatim writes", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "a", tripId: "t1", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "a" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);
    growTripEndTxMock.mockResolvedValueOnce("2026-07-09");

    await restoreStops([{ id: "a", sortOrder: 0, chapterId: null, arriveDate: "2026-07-01", departDate: "2026-07-09" }]);

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "t1", null);
    expect(revalidateTripMock).toHaveBeenCalledWith("t1", "plan", "trip");
  });
});

// ---------------------------------------------------------------------------
// createStop — a picked place's countryCode, and the UTC timezone fallback
// (Task 19 review: picked stops arrive with coords, so the geocode that used
// to derive countryCode never runs)
// ---------------------------------------------------------------------------

describe("createStop countryCode and timezone fallback", () => {
  const PICKED = { mode: "scheduled" as const, name: "Florence", country: "Italy", timezone: "Europe/Rome", arriveDate: "2026-12-22", departDate: "2026-12-24", lat: 43.77, lng: 11.25, countryCode: "IT" };

  it("append: a picked scheduled stop stores its countryCode (lower-cased) without geocoding", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    await createStop("trip-1", PICKED);
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ countryCode: "it", lat: 43.77, lng: 11.25 }) });
  });

  it("insert: a picked scheduled stop stores its countryCode", async () => {
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Florence" });
    await createStop("trip-1", PICKED, undefined, "a");
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ countryCode: "it" }) });
  });

  it.each([["append", undefined], ["insert", "a"]] as const)("%s: a picked rough stop keeps the picked countryCode over the geocoded one", async (_, after) => {
    stopFindFirstMock.mockResolvedValue(null);
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Florence" });
    await createStop("trip-1", { mode: "rough", name: "Florence", country: "Italy", nights: 3, lat: 43.77, lng: 11.25, countryCode: "it" }, undefined, after);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ countryCode: "it" }) });
  });

  it.each([["append", undefined], ["insert", "a"]] as const)("%s: a picked scheduled stop stores the picked region", async (_, after) => {
    stopFindFirstMock.mockResolvedValue(null);
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Florence" });
    await createStop("trip-1", { ...PICKED, region: "Tuscany" }, undefined, after);
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ region: "Tuscany" }) });
  });

  it.each([["append", undefined], ["insert", "a"]] as const)("%s: a picked rough stop stores the picked region", async (_, after) => {
    stopFindFirstMock.mockResolvedValue(null);
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Florence" });
    await createStop("trip-1", { mode: "rough", name: "Florence", country: "Italy", nights: 3, lat: 43.77, lng: 11.25, countryCode: "it", placeId: "f-id", region: "Tuscany" }, undefined, after);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ region: "Tuscany" }) });
  });

  it.each([["append", undefined], ["insert", "a"]] as const)("%s: a looked-up stop stores the lookup's region", async (_, after) => {
    stopFindFirstMock.mockResolvedValue(null);
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Munich" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ lat: 48.1, lng: 11.6, countryCode: "de", region: "Bavaria", placeId: "m-id" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ lat: 48.1, lng: 11.6, countryCode: "de", region: "Bavaria", placeId: "m-id" });
    await createStop("trip-1", { mode: "scheduled", name: "Munich", timezone: "Europe/Berlin", arriveDate: "2026-12-22", departDate: "2026-12-24" }, undefined, after);
    await createStop("trip-1", { mode: "rough", name: "Munich", nights: 2 }, undefined, after);
    expect(stopCreateMock).toHaveBeenCalledTimes(2);
    for (const [arg] of stopCreateMock.mock.calls) expect(arg.data).toMatchObject({ countryCode: "de", region: "Bavaria" });
  });

  it("a stop with no region anywhere stores null", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    await createStop("trip-1", PICKED);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ region: null }) });
  });

  it("rejects a countryCode that isn't two letters", async () => {
    const result = await createStop("trip-1", { ...PICKED, countryCode: "ITA" });
    expect(result.success).toBe(false);
    expect(stopCreateMock).not.toHaveBeenCalled();
  });

  it.each([["append", undefined], ["insert", "a"]] as const)("%s: a free-text exact stop sent with the UTC fallback gets its geocoded country's timezone", async (_, after) => {
    stopFindFirstMock.mockResolvedValue(null);
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Kyoto" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ lat: 35.01, lng: 135.77, city: "Kyoto", country: "Japan", countryCode: "jp", name: "Kyoto, Japan" });
    await createStop("trip-1", { mode: "scheduled", name: "Kyoto", timezone: "UTC", arriveDate: "2026-12-22", departDate: "2026-12-24" }, undefined, after);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ timezone: "Asia/Tokyo", countryCode: "jp" }) });
  });

  it("a UTC stop with only a country name takes that country's timezone; an explicit timezone is kept", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    geocodePlaceDetailedMock.mockResolvedValueOnce(null);
    await createStop("trip-1", { mode: "scheduled", name: "Lucca", country: "Italy", timezone: "UTC", arriveDate: "2026-12-22", departDate: "2026-12-24" });
    expect(stopCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ timezone: "Europe/Rome" }) });
    await createStop("trip-1", { ...PICKED, timezone: "Europe/London" });
    expect(stopCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ timezone: "Europe/London" }) });
  });

  it("a UTC stop with no known country stays UTC", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    geocodePlaceDetailedMock.mockResolvedValueOnce(null);
    await createStop("trip-1", { mode: "scheduled", name: "Nowhere", timezone: "UTC", arriveDate: "2026-12-22", departDate: "2026-12-24" });
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ timezone: "UTC" }) });
  });

  it.each([["append", undefined], ["insert", "a"]] as const)("%s: a picked point decides the zone over the country's (F3)", async (_, after) => {
    stopFindFirstMock.mockResolvedValue(null);
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Brisbane" });
    await createStop("trip-1", { mode: "scheduled", name: "Brisbane", country: "Australia", countryCode: "au", lat: -27.47, lng: 153.03, timezone: "UTC", arriveDate: "2026-12-22", departDate: "2026-12-24" }, undefined, after);
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ timezone: "Australia/Brisbane" }) });
  });

  it.each([["append", undefined], ["insert", "a"]] as const)("%s: a geocoded point decides the zone when none was chosen", async (_, after) => {
    stopFindFirstMock.mockResolvedValue(null);
    queryRawMock.mockResolvedValue([{ id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Perth" });
    geocodePlaceDetailedMock.mockResolvedValueOnce({ name: "Perth, Australia", lat: -31.95, lng: 115.86, city: "Perth", country: "Australia", countryCode: "au" });
    await createStop("trip-1", { mode: "scheduled", name: "Perth", timezone: "UTC", arriveDate: "2026-12-22", departDate: "2026-12-24" }, undefined, after);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ timezone: "Australia/Perth", countryCode: "au" }) });
  });

  it("a chosen zone still wins over the point", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1" });
    await createStop("trip-1", { mode: "scheduled", name: "Brisbane", countryCode: "au", lat: -27.47, lng: 153.03, timezone: "Australia/Sydney", arriveDate: "2026-12-22", departDate: "2026-12-24" });
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ timezone: "Australia/Sydney" }) });
  });
});

// ---------------------------------------------------------------------------
// createStop insert path — chapter membership (Task 19 review round 2: the
// stored anchor can be a different stop from the displayed neighbour)
// ---------------------------------------------------------------------------

describe("createStop insert path chapter membership", () => {
  const CHAPTERS = [
    { id: "ch-fr", name: "France", colour: "coral", startDate: "2026-12-10", endDate: "2026-12-14", sortOrder: 0 },
    { id: "ch-it", name: "Italy", colour: "teal", startDate: "2026-12-15", endDate: "2026-12-24", sortOrder: 1 },
  ];
  // Drifted: the stored anchor "par" sits in France, but the new stop's dates are in Italy.
  const SIBLINGS = [
    { id: "rom", sortOrder: 0, chapterId: "ch-it", chapterSortOrder: 0, arriveDate: "2026-12-15" },
    { id: "par", sortOrder: 1, chapterId: "ch-fr", chapterSortOrder: 0, arriveDate: "2026-12-10" },
  ];
  const SCHEDULED = { mode: "scheduled" as const, name: "Florence", timezone: "Europe/Rome", arriveDate: "2026-12-22", departDate: "2026-12-24", lat: 43.77, lng: 11.25 };

  it("a scheduled stop stores no chapter (membership is by dates), never the anchor's, and the covering chapter's span self-heals over it", async () => {
    queryRawMock.mockResolvedValue(SIBLINGS);
    chapterFindManyMock.mockResolvedValue(CHAPTERS);
    // What recomputeChapterSpans reads back once the stop is written: Rome
    // (explicitly Italy) and the new Florence, stored with no chapter.
    stopFindManyMock.mockResolvedValue([
      { id: "rom", chapterId: "ch-it", arriveDate: "2026-12-15", departDate: "2026-12-20", sortOrder: 0 },
      { id: "new-stop", chapterId: null, arriveDate: "2026-12-22", departDate: "2026-12-26", sortOrder: 2 },
    ]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Florence" });
    await createStop("trip-1", { ...SCHEDULED, departDate: "2026-12-26" }, undefined, "par");
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: null, chapterSortOrder: 0 }) });
    // recomputeChapterSpans rewrites Italy's band (by date membership) to cover Florence.
    expect(chapterUpdateMock).toHaveBeenCalledWith({ where: { id: "ch-it" }, data: { startDate: "2026-12-15", endDate: "2026-12-26" } });
  });

  it("a scheduled stop no chapter covers gets no chapter", async () => {
    queryRawMock.mockResolvedValue(SIBLINGS);
    chapterFindManyMock.mockResolvedValue(CHAPTERS);
    stopFindManyMock.mockResolvedValue([]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Florence" });
    await createStop("trip-1", { ...SCHEDULED, arriveDate: "2027-01-02", departDate: "2027-01-04" }, undefined, "par");
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: null }) });
  });

  it("a rough stop uses the explicit chapterId over the anchor's", async () => {
    queryRawMock.mockResolvedValue(SIBLINGS);
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-it", tripId: "trip-1", forkId: null });
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Lucca" });
    await createStop("trip-1", { mode: "rough", name: "Lucca", nights: 2, chapterId: "ch-it" }, undefined, "par");
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: "ch-it", chapterSortOrder: 0 }) });
  });

  // Final-review fix 1: reorderStops refuses a rough stop in a DATED chapter,
  // so createStop must never store one there (explicit or inherited).
  it("a rough stop sent an explicit DATED chapterId stores no chapter", async () => {
    queryRawMock.mockResolvedValue(SIBLINGS);
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-it", tripId: "trip-1", forkId: null, startDate: "2026-12-15" });
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Lucca" });
    const result = await createStop("trip-1", { mode: "rough", name: "Lucca", nights: 2, chapterId: "ch-it" }, undefined, "rom");
    expect(result.success).toBe(true);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: null, chapterSortOrder: 0 }) });
  });

  it("a rough stop inserted after a scheduled stop in a dated chapter does not inherit it", async () => {
    queryRawMock.mockResolvedValue(SIBLINGS);
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-it", tripId: "trip-1", forkId: null, startDate: "2026-12-15" });
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Lucca" });
    const result = await createStop("trip-1", { mode: "rough", name: "Lucca", nights: 2 }, undefined, "rom");
    expect(result.success).toBe(true);
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: null, chapterSortOrder: 0 }) });
  });

  it("a rough stop still inherits a ROUGH (undated) anchor chapter", async () => {
    queryRawMock.mockResolvedValue([{ id: "r1", sortOrder: 0, chapterId: "ch-rough", chapterSortOrder: 1, arriveDate: null }]);
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-rough", tripId: "trip-1", forkId: null, startDate: null });
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Lucca" });
    await createStop("trip-1", { mode: "rough", name: "Lucca", nights: 2 }, undefined, "r1");
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: "ch-rough", chapterSortOrder: 2 }) });
  });

  it("an appended rough stop sent a DATED chapterId stores no chapter", async () => {
    stopFindFirstMock.mockResolvedValue({ sortOrder: 1 });
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-it", tripId: "trip-1", forkId: null, startDate: "2026-12-15" });
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Lucca" });
    await createStop("trip-1", { mode: "rough", name: "Lucca", nights: 2, chapterId: "ch-it" });
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: null }) });
  });

  it("a rough stop sent with chapterId null joins no chapter (no inheritance)", async () => {
    queryRawMock.mockResolvedValue(SIBLINGS);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Lucca" });
    await createStop("trip-1", { mode: "rough", name: "Lucca", nights: 2, chapterId: null }, undefined, "par");
    expect(stopCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: null }) });
  });
});

// ---------------------------------------------------------------------------
// createStop — afterStopId (insertion anchor)
// ---------------------------------------------------------------------------

describe("createStop with afterStopId", () => {
  // The insert path uses db.$transaction + a SELECT ... FOR UPDATE raw query
  // (mirroring moveStop/reorderStops — ADR 0007). queryRawMock stands in for
  // tx.$queryRaw; stopUpdateMock and stopCreateMock are called via tx.stop.*.

  it("inserts after the anchor stop and bumps later sibling sortOrders", async () => {
    // Siblings: a(0), b(1), c(2). Anchor = "a". New stop should land at sortOrder=1; b→2, c→3.
    // The FOR UPDATE lock returns the same sibling list from queryRawMock.
    queryRawMock.mockResolvedValue([
      { id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null },
      { id: "b", sortOrder: 1, chapterId: null, chapterSortOrder: null },
      { id: "c", sortOrder: 2, chapterId: null, chapterSortOrder: null },
    ]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Rome" });
    stopUpdateMock.mockResolvedValue({});

    const result = await createStop("trip-1", { mode: "rough", name: "Rome", nights: 2 }, undefined, "a");

    expect(result.success).toBe(true);
    // The insert path must go through a transaction.
    expect(transactionMock).toHaveBeenCalledOnce();
    // FOR UPDATE lock must be issued.
    expect(queryRawMock).toHaveBeenCalledOnce();
    const sqlParts = queryRawMock.mock.calls[0][0] as string[];
    expect(sqlParts.join(" ")).toContain("FOR UPDATE");
    // ADR 0007: canonical acquisition order is by "id", not "sortOrder" — the
    // helper sorts by sortOrder in JS afterwards for caller convenience.
    expect(sqlParts.join(" ")).toContain('ORDER BY "id" ASC');
    // New stop lands at sortOrder = 1 (right after anchor "a").
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 1 }),
    });
    // Later siblings b and c are bumped.
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "b" }, data: { sortOrder: 2 } });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "c" }, data: { sortOrder: 3 } });
  });

  it("appends (no bumps) when afterStopId is null", async () => {
    stopFindFirstMock.mockResolvedValue({ sortOrder: 4 });
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Rome" });

    const result = await createStop("trip-1", { mode: "rough", name: "Rome", nights: 2 }, undefined, null);

    expect(result.success).toBe(true);
    // Append path takes no FOR UPDATE lock (its create runs in a plain
    // transaction only so the lone-Stop rule, ADR 0073, commits with it).
    expect(queryRawMock).not.toHaveBeenCalled();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 5 }),
    });
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("inherits chapterId and sets chapterSortOrder just after anchor when anchor has chapterId", async () => {
    // Anchor "anchor-1" is in chapter "ch-1" with chapterSortOrder=2.
    queryRawMock.mockResolvedValue([
      { id: "anchor-1", sortOrder: 0, chapterId: "ch-1", chapterSortOrder: 2 },
      { id: "other-1", sortOrder: 1, chapterId: "ch-1", chapterSortOrder: 3 },
    ]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Venice" });
    stopUpdateMock.mockResolvedValue({});
    // Chapter belongs to the right plan (validated before the tx for explicit chapterId).
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-1", tripId: "trip-1", forkId: null });

    const result = await createStop(
      "trip-1",
      { mode: "rough", name: "Venice", nights: 1, chapterId: "ch-1" },
      undefined,
      "anchor-1",
    );

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        chapterId: "ch-1",
        chapterSortOrder: 3, // anchor's chapterSortOrder(2) + 1
      }),
    });
  });

  it("falls back to append when afterStopId is not found in siblings", async () => {
    queryRawMock.mockResolvedValue([
      { id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null },
      { id: "b", sortOrder: 1, chapterId: null, chapterSortOrder: null },
    ]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Rome" });

    const result = await createStop("trip-1", { mode: "rough", name: "Rome", nights: 2 }, undefined, "nonexistent");

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledOnce();
    expect(stopCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 2 }),
    });
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("is access-checked before the write", async () => {
    // requireTripAccess runs BEFORE the FOR UPDATE-locked transaction opens —
    // the lock is ADR 0007 deadlock avoidance, not an access check (see
    // stop-flow.ts).
    queryRawMock.mockResolvedValue([
      { id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null },
      { id: "b", sortOrder: 1, chapterId: null, chapterSortOrder: null },
    ]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Rome" });
    stopUpdateMock.mockResolvedValue({});

    await createStop("trip-1", { mode: "rough", name: "Rome", nights: 2 }, undefined, "a");

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", undefined);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, stopCreateMock);
  });
});

// ---------------------------------------------------------------------------
// updateStop
// ---------------------------------------------------------------------------

describe("updateStop", () => {
  it("updates a stop and revalidates the path", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-1",
      tripId: "trip-1",
      sortOrder: 0,
      arriveDate: "2026-07-01",
      departDate: "2026-07-05",
      nights: null,
      pinned: false,
    });
    stopUpdateMock.mockResolvedValue({});

    const result = await updateStop("stop-1", {
      ...VALID_INPUT,
      name: "Updated London",
    });

    expect(result.success).toBe(true);
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "stop-1" },
      data: expect.objectContaining({ name: "Updated London" }),
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("returns validation error and does not write", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-1",
      tripId: "trip-1",
      sortOrder: 0,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
    });

    const result = await updateStop("stop-1", { ...VALID_INPUT, name: "" });

    expect(result.success).toBe(false);
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("updates a rough stop with null dates and timezone, and geocodes for countryCode", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-r",
      tripId: "trip-1",
      sortOrder: 2,
      arriveDate: null,
      departDate: null,
      nights: 3,
      pinned: false,
    });
    stopUpdateMock.mockResolvedValue({});

    const result = await updateStop("stop-r", ROUGH_INPUT);

    expect(result.success).toBe(true);
    // Rough stops now geocode to derive countryCode (mirrors scheduled-stop behavior).
    expect(geocodePlaceDetailedMock).toHaveBeenCalledOnce();
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "stop-r" },
      data: expect.objectContaining({
        name: "Rome",
        country: "Italy",
        countryCode: "jp",
        nights: 3,
        chapterId: "ch-1",
        arriveDate: null,
        departDate: null,
        timezone: null,
      }),
    });
  });

  it("refuses a rough edit of a dated Trip's only Stop and records no activity (ADR 0073)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false });
    stopUpdateMock.mockResolvedValue({ id: "s1", name: "Rome" });
    vi.mocked(scheduleLoneStopTx).mockResolvedValueOnce(true);
    const result = await updateStop("s1", { mode: "rough", name: "Rome", nights: 4 });
    expect(result).toEqual({ success: false, errors: { _: ["A dated Trip's only Stop keeps the Trip's dates."] } });
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("updateStop's scheduled branch records nothing when its transaction fails", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false, forkId: null });
    stopUpdateMock.mockRejectedValueOnce(new Error("write failed"));
    await expect(updateStop("s1", { mode: "scheduled", name: "Rome", timezone: "UTC", arriveDate: "2026-07-01", departDate: "2026-07-05", lat: 1, lng: 2 })).rejects.toThrow("write failed");
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("preserves notes and chapter when updating a rough stop", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false });
    stopUpdateMock.mockResolvedValue({});
    const result = await updateStop("s1", { mode: "rough", name: "Rome", nights: 4, chapterId: "it", notes: "near station" });
    expect(result.success).toBe(true);
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: expect.objectContaining({ name: "Rome", nights: 4, chapterId: "it", notes: "near station", arriveDate: null, departDate: null, timezone: null }),
    });
  });

  it("records UPDATED activity with changes for a scheduled stop", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false }) // requireStopAccess
      .mockResolvedValueOnce({ id: "stop-1", name: "London", country: "United Kingdom", arriveDate: "2026-07-01", departDate: "2026-07-05" }); // before row
    stopUpdateMock.mockResolvedValue({ id: "stop-1", name: "Updated London", country: "United Kingdom", arriveDate: "2026-07-01", departDate: "2026-07-05" });

    await updateStop("stop-1", { ...VALID_INPUT, name: "Updated London" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "STOP",
        changes: expect.arrayContaining([expect.objectContaining({ field: "name" })]),
      }),
    );
  });

  it("records UPDATED activity with changes for a rough stop", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-r", tripId: "trip-1", sortOrder: 2, arriveDate: null, departDate: null, nights: 3, pinned: false }) // requireStopAccess
      .mockResolvedValueOnce({ id: "stop-r", name: "Rome", country: "Italy", nights: 3 }); // before row
    stopUpdateMock.mockResolvedValue({ id: "stop-r", name: "Naples", country: "Italy", nights: 3 });

    await updateStop("stop-r", { ...ROUGH_INPUT, name: "Naples" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "STOP",
        changes: expect.arrayContaining([expect.objectContaining({ field: "name" })]),
      }),
    );
  });

  it("a picked place's point is kept on a rough edit — no re-geocode (spec 2026-10-06 §L)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-r", tripId: "trip-1", sortOrder: 2, arriveDate: null, departDate: null, nights: 3, pinned: false });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("stop-r", { ...ROUGH_INPUT, name: "Kyoto", country: "Japan", lat: 35.01, lng: 135.77, countryCode: "jp" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "stop-r" },
      data: expect.objectContaining({ name: "Kyoto", lat: 35.01, lng: 135.77, countryCode: "jp" }),
    });
  });

  it("a picked place's region is stored on a rough edit, and replaces the old one", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-r", tripId: "trip-1", sortOrder: 2, arriveDate: null, departDate: null, nights: 3, pinned: false, region: "Old" });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("stop-r", { ...ROUGH_INPUT, name: "Munich", country: "Germany", lat: 48.1, lng: 11.6, countryCode: "de", region: "Bavaria" });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-r" }, data: expect.objectContaining({ region: "Bavaria" }) });
    stopUpdateMock.mockClear();
    await updateStop("stop-r", { ...ROUGH_INPUT, name: "Singapore", country: "Singapore", lat: 1.3, lng: 103.8, countryCode: "sg" });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-r" }, data: expect.objectContaining({ region: null }) });
  });

  it("an edit that doesn't move the place keeps the row's region", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-r", tripId: "trip-1", sortOrder: 2, name: "Munich", country: "Germany", countryCode: "de", region: "Bavaria", lat: 48.1, lng: 11.6, placeId: "m", arriveDate: null, departDate: null, nights: 3, pinned: false });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("stop-r", { notes: "hi" });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-r" }, data: expect.objectContaining({ region: "Bavaria" }) });
  });

  it("a looked-up edit stores the lookup's region", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false });
    stopUpdateMock.mockResolvedValue({});
    geocodePlaceDetailedMock.mockResolvedValueOnce({ lat: 48.1, lng: 11.6, countryCode: "de", region: "Bavaria", placeId: "m-id" });
    await updateStop("stop-1", { ...VALID_INPUT, name: "Munich" });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-1" }, data: expect.objectContaining({ region: "Bavaria" }) });
  });

  it("a picked place's region is stored on a scheduled edit", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("stop-1", { ...VALID_INPUT, name: "Munich", lat: 48.1, lng: 11.6, countryCode: "de", region: "Bavaria" });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-1" }, data: expect.objectContaining({ region: "Bavaria" }) });
  });

  it("a picked place's countryCode is kept on a scheduled edit", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("stop-1", { ...VALID_INPUT, name: "Kyoto", lat: 35.01, lng: 135.77, countryCode: "jp" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "stop-1" },
      data: expect.objectContaining({ lat: 35.01, lng: 135.77, countryCode: "jp" }),
    });
  });
});

describe("updateStop (PATCH, ADR 0075)", () => {
  const held = { id: "s1", tripId: "trip-1", forkId: null, sortOrder: 0, pinned: false, name: "Rome", country: "Italy", countryCode: "it", lat: 41.9, lng: 12.5, notes: "old notes", nights: 2, arriveDate: null, departDate: null, timezone: null, chapterId: "chap-1" };
  it("a notes-only patch on a rough Stop keeps the chapter and the point, with no geocode", async () => {
    stopFindUniqueMock.mockResolvedValue(held);
    chapterFindUniqueMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { notes: "new notes" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s1" }, data: expect.objectContaining({ notes: "new notes", chapterId: "chap-1", lat: 41.9, lng: 12.5, countryCode: "it", nights: 2 }) });
  });
  it("an edit that sends UTC takes the geocoded country's zone, as create does", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, nights: null, arriveDate: "2026-07-01", departDate: "2026-07-05", timezone: "UTC", chapterId: null });
    geocodePlaceDetailedMock.mockResolvedValue({ lat: 35.01, lng: 135.77, countryCode: "jp" });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { mode: "scheduled", name: "Kyoto", country: "Japan", timezone: "UTC", arriveDate: "2026-07-01", departDate: "2026-07-05" });
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ timezone: "Asia/Tokyo", countryCode: "jp" }) }));
  });
  it("an edit that sends UTC takes the zone at its point (F3)", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, nights: null, arriveDate: "2026-07-01", departDate: "2026-07-05", timezone: "UTC", chapterId: null });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { mode: "scheduled", name: "Brisbane", country: "Australia", countryCode: "au", lat: -27.47, lng: 153.03, timezone: "UTC", arriveDate: "2026-07-01", departDate: "2026-07-05" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ timezone: "Australia/Brisbane" }) }));
  });
  it("TU-02: re-locating a scheduled Stop with no timezone takes the zone at the new point", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, name: "Tokyo", country: "Japan", countryCode: "jp", lat: 35.68, lng: 139.69, nights: null, arriveDate: "2026-07-01", departDate: "2026-07-05", timezone: "Asia/Tokyo", chapterId: null });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { name: "Paris", country: "France", countryCode: "fr", lat: 48.86, lng: 2.35 });
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ timezone: "Europe/Paris", countryCode: "fr" }) }));
  });
  it("first scheduling a rough Stop with no zone takes the zone at the row's point", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, countryCode: "au", country: "Australia", lat: -27.47, lng: 153.03 });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { arriveDate: "2026-07-01", departDate: "2026-07-05" });
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ timezone: "Australia/Brisbane" }) }));
  });
  it("a sent countryCode on a rough Stop wins over the geocoder's, and survives a geocode miss", async () => {
    stopFindUniqueMock.mockResolvedValue(held);
    chapterFindUniqueMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
    stopUpdateMock.mockResolvedValue({});
    geocodePlaceDetailedMock.mockResolvedValueOnce({ lat: 41.9, lng: 12.5, countryCode: "it" });
    await updateStop("s1", { countryCode: "fr" });
    expect(stopUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ countryCode: "fr" }) }));
    geocodePlaceDetailedMock.mockResolvedValueOnce(null);
    await updateStop("s1", { countryCode: "fr" });
    expect(stopUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ countryCode: "fr" }) }));
    expect(geocodePlaceDetailedMock).toHaveBeenCalledTimes(2);
  });
  it("a notes-only patch keeps the row's place ID", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, placeId: "rome-id" });
    chapterFindUniqueMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { notes: "new notes" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lat: 41.9, lng: 12.5, placeId: "rome-id" }) }));
  });
  it("a picked place is stored with its place ID and looks nothing up", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, placeId: "rome-id" });
    chapterFindUniqueMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { name: "Florence", country: "Italy", countryCode: "it", placeId: "florence-id", lat: 43.77, lng: 11.25 });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lat: 43.77, lng: 11.25, placeId: "florence-id" }) }));
  });
  it("a typed rename that says where is looked up and stores the found place ID; a miss on a rough Stop keeps the old point but drops its place ID", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, placeId: "rome-id" });
    chapterFindUniqueMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
    stopUpdateMock.mockResolvedValue({});
    geocodePlaceDetailedMock.mockResolvedValueOnce({ lat: 43.77, lng: 11.25, countryCode: "it", placeId: "florence-id" });
    await updateStop("s1", { name: "Florence", country: "Italy" });
    expect(stopUpdateMock).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ lat: 43.77, placeId: "florence-id" }) }));
    geocodePlaceDetailedMock.mockResolvedValueOnce(null);
    await updateStop("s1", { name: "Nowhere", country: "Italy" });
    const data = stopUpdateMock.mock.calls.at(-1)![0].data;
    expect(data).not.toHaveProperty("lat");
    expect(data).toMatchObject({ name: "Nowhere", placeId: null });
  });
  it("a scheduled Stop's lookup miss clears the place ID with the point", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, placeId: "rome-id", nights: null, arriveDate: "2026-07-01", departDate: "2026-07-05", timezone: "Europe/Rome", chapterId: null });
    stopUpdateMock.mockResolvedValue({});
    geocodePlaceDetailedMock.mockResolvedValue(null);
    await updateStop("s1", { name: "Nowhere", country: "Italy" });
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lat: null, lng: null, placeId: null }) }));
  });
  it("a name-only rename keeps the point (today's rule) and drops the place ID", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, placeId: "rome-id" });
    chapterFindUniqueMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { name: "Roma" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ name: "Roma", lat: 41.9, lng: 12.5, placeId: null }) }));
  });
  it("the form's save of an unchanged scheduled Stop looks nothing up and keeps its place", async () => {
    stopFindUniqueMock.mockResolvedValue({ ...held, placeId: "rome-id", nights: null, arriveDate: "2026-07-01", departDate: "2026-07-05", timezone: "Europe/Rome", chapterId: null });
    stopUpdateMock.mockResolvedValue({});
    await updateStop("s1", { mode: "scheduled", name: "Rome", country: "Italy", timezone: "Europe/Rome", arriveDate: "2026-07-01", departDate: "2026-07-05", notes: "new notes" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ lat: 41.9, lng: 12.5, countryCode: "it", placeId: "rome-id" }) }));
  });
  it("a lone date on a rough Stop is refused before anything is written", async () => {
    stopFindUniqueMock.mockResolvedValue(held);
    const r = await updateStop("s1", { arriveDate: "2026-06-01" });
    expect(r).toEqual({ success: false, errors: { arriveDate: ["Pass both arriveDate and departDate to schedule a Stop."] } });
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// deleteStop
// ---------------------------------------------------------------------------

describe("deleteStop", () => {
  it("deletes a stop and revalidates", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false }) // requireStopAccess
      .mockResolvedValueOnce({ name: "London" }); // doomed label
    stopDeleteMock.mockResolvedValue({});

    const result = await deleteStop("stop-1");

    expect(result.success).toBe(true);
    expect(stopDeleteMock).toHaveBeenCalledWith({ where: { id: "stop-1" } });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("records DELETED activity with the snapshotted label", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false }) // requireStopAccess
      .mockResolvedValueOnce({ name: "Paris" }); // doomed label
    stopDeleteMock.mockResolvedValue({});

    await deleteStop("stop-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "STOP", entityLabel: "Paris" }),
    );
  });

  it("deleteStop cleans costs and side-data for the stop's cascaded accommodations", async () => {
    accommodationFindManyMock.mockResolvedValue([{ id: "acc-1", name: "Hotel Lisboa" }]);
    stopFindUniqueMock.mockResolvedValue({ id: "stop-1", name: "Lisbon" });
    costFindManyMock.mockResolvedValue([
      { id: "c1", paidMinor: 8000, paidAt: null, label: null, ownerType: "ACCOMMODATION", ownerId: "acc-1" },
      { id: "c2", paidMinor: null, paidAt: null, label: null, ownerType: "ACCOMMODATION", ownerId: "acc-1" },
    ]);
    const result = await deleteStop("stop-1");
    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledTimes(1);
    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { ownerType: "OTHER", ownerId: null, label: "Hotel Lisboa (deleted)" },
    });
    expect(costDeleteManyMock).toHaveBeenCalledWith({ where: { id: { in: ["c2"] } } });
  });

  it("ARCH-DAT-1: a plain Traveller cannot delete a Stop", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "stop-1",
      tripId: "trip-1",
      sortOrder: 0,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
    }); // requireStopAccess
    requireTripAccessMock.mockResolvedValue({
      user: { id: "user-2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    const result = await deleteStop("stop-1");

    expect(result.success).toBe(false);
    expect(transactionMock).not.toHaveBeenCalled();
    expect(stopDeleteMock).not.toHaveBeenCalled();
  });

  it("ARCH-DAT-1: the trip owner can delete a Stop", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false }) // requireStopAccess
      .mockResolvedValueOnce({ name: "London" }); // doomed label
    requireTripAccessMock.mockResolvedValue({
      user: { id: "user-1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    stopDeleteMock.mockResolvedValue({});

    const result = await deleteStop("stop-1");

    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// previewStopDeletion (ARCH-DAT-4)
// ---------------------------------------------------------------------------

describe("previewStopDeletion", () => {
  it("ARCH-DAT-4: reports the Accommodations, unpaid Costs, attachment count and note count that deletion will destroy", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false,
    }); // requireStopAccess
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", name: "Hotel Bristol", confirmation: "ABC123" }]);
    costFindManyMock.mockResolvedValue([
      { id: "c1", label: "Hotel Bristol", costMinor: 42000, currency: "EUR", paidMinor: null, paidAt: null },
      // Ever-paid cost: deleteOwnedCostsTx converts this to an OTHER cost rather
      // than destroying it, so the preview must NOT count it as a loss.
      { id: "c2", label: "Deposit", costMinor: 10000, currency: "EUR", paidMinor: 10000, paidAt: new Date("2026-01-01") },
    ]);
    // Two separate scopes are counted (Stop's own + its cascaded
    // Accommodations') — differentiate by targetType so the test catches a
    // regression that drops either scope, rather than a single blanket value
    // that would pass even if only one scope were ever queried.
    attachmentCountMock.mockImplementation(({ where }: { where: { targetType: string } }) =>
      Promise.resolve(where.targetType === "STOP" ? 2 : 1),
    );
    noteCountMock.mockImplementation(({ where }: { where: { targetType: string } }) =>
      Promise.resolve(where.targetType === "STOP" ? 1 : 0),
    );

    const result = await previewStopDeletion("s1");

    expect(result.success).toBe(true);
    if (!result.success) throw new Error("expected success");
    expect(result.preview.accommodations).toEqual([{ id: "a1", name: "Hotel Bristol", hasConfirmation: true }]);
    expect(result.preview.unpaidCosts).toHaveLength(1);
    expect(result.preview.unpaidCosts[0]).toMatchObject({ id: "c1", label: "Hotel Bristol", costMinor: 42000, currency: "EUR" });
    expect(result.preview.attachmentCount).toBe(3); // 2 (Stop) + 1 (Accommodation)
    expect(result.preview.noteCount).toBe(1); // 1 (Stop) + 0 (Accommodation)

    expect(costFindManyMock).toHaveBeenCalledWith({
      where: { ownerType: "ACCOMMODATION", ownerId: { in: ["a1"] } },
      select: { id: true, label: true, costMinor: true, currency: true, paidMinor: true, paidAt: true },
    });
  });

  it("ARCH-DAT-4: never includes the confirmation number value, only whether one exists", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false,
    });
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", name: "Hotel Bristol", confirmation: "SECRET-REF-999" }]);

    const result = await previewStopDeletion("s1");

    expect(result.success).toBe(true);
    // The raw confirmation value must never reach the returned payload — only
    // the boolean "holds a confirmation" flag (the whole point of ARCH-DAT-4:
    // ARCH-TEN-7 already established confirmation numbers leak too easily).
    expect(JSON.stringify(result)).not.toContain("SECRET-REF-999");
    if (result.success) {
      expect(result.preview.accommodations).toEqual([{ id: "a1", name: "Hotel Bristol", hasConfirmation: true }]);
    }
  });

  it("ARCH-DAT-4: an Accommodation without a confirmation reports hasConfirmation: false", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false,
    });
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", name: "Hostel Nomad", confirmation: null }]);

    const result = await previewStopDeletion("s1");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.preview.accommodations).toEqual([{ id: "a1", name: "Hostel Nomad", hasConfirmation: false }]);
    }
  });

  it("ARCH-DAT-4: a legacy paidMinor-without-paidAt row counts as paid (excluded from unpaidCosts)", async () => {
    // owned-costs.ts's everPaid predicate is `paidMinor !== null || paidAt !== null`
    // — a legacy row that was marked paid before paidAt existed still counts as
    // paid and converts to an OTHER cost on delete rather than being destroyed.
    // previewStopDeletion's unpaidCosts filter must be the exact negation of
    // that predicate, not a simplified single-field check (paidAt === null
    // alone would wrongly call this one unpaid and report it as a loss).
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false,
    });
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", name: "Hotel Bristol", confirmation: null }]);
    costFindManyMock.mockResolvedValue([
      { id: "c1", label: "Legacy paid cost", costMinor: 8000, currency: "EUR", paidMinor: 8000, paidAt: null },
    ]);

    const result = await previewStopDeletion("s1");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.preview.unpaidCosts).toEqual([]);
    }
  });

  it("skips the Cost query when the Stop has no Accommodations", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "s2", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false,
    });
    accommodationFindManyMock.mockResolvedValue([]);

    const result = await previewStopDeletion("s2");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.preview.accommodations).toEqual([]);
      expect(result.preview.unpaidCosts).toEqual([]);
    }
    expect(costFindManyMock).not.toHaveBeenCalled();
  });

  it("ARCH-DAT-4: a plain Traveller cannot preview a Stop deletion", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false,
    }); // requireStopAccess
    requireTripAccessMock.mockResolvedValue({
      user: { id: "user-2", email: "traveller@example.com" },
      membership: { role: "member" },
    });

    const result = await previewStopDeletion("stop-1");

    expect(result.success).toBe(false);
    // Refusing before any query runs is the leak-prevention guarantee itself —
    // a non-owner must never see even the shape of what they can't delete.
    expect(accommodationFindManyMock).not.toHaveBeenCalled();
  });

  it("ARCH-DAT-4: the trip owner can preview a Stop deletion", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({
      id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false,
    });
    requireTripAccessMock.mockResolvedValue({
      user: { id: "user-1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    accommodationFindManyMock.mockResolvedValue([]);

    const result = await previewStopDeletion("stop-1");

    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// moveStop
// ---------------------------------------------------------------------------

describe("moveStop", () => {
  const stops = [
    { id: "stop-1", sortOrder: 0 },
    { id: "stop-2", sortOrder: 1 },
    { id: "stop-3", sortOrder: 2 },
  ];

  it("locks the trip's stops with FOR UPDATE inside a transaction before swapping", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-2",
      tripId: "trip-1",
      sortOrder: 1,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
      forkId: null,
    });
    queryRawMock.mockResolvedValue(stops);
    stopUpdateMock.mockResolvedValue({});

    const result = await moveStop("stop-2", "up");

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledOnce();
    expect(queryRawMock).toHaveBeenCalledOnce();
    const sqlParts = queryRawMock.mock.calls[0][0] as string[];
    expect(sqlParts.join(" ")).toContain("FOR UPDATE");
    // ADR 0007: canonical acquisition order is by "id", not "sortOrder".
    expect(sqlParts.join(" ")).toContain('ORDER BY "id" ASC');
    // First bound value is the tripId.
    expect(queryRawMock.mock.calls[0][1]).toBe("trip-1");
    // SQL must include forkId scoping.
    expect(sqlParts.join(" ")).toContain("forkId");
    // The real-plan branch must emit an IS NULL predicate — the Prisma.Sql
    // fragment for the forkId scope has NO bound values (guards against a future
    // `= NULL` regression, which would never match rows).
    const forkIdSqlArg = queryRawMock.mock.calls[0][2] as { values: unknown[] };
    expect(forkIdSqlArg).toBeTruthy();
    expect(forkIdSqlArg.values).toEqual([]);
  });

  it("moveStop scopes sibling query to the stop's forkId when moving a fork stop", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "fork-stop-2",
      tripId: "trip-1",
      sortOrder: 1,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
      forkId: "fork-9",
    });
    const forkStops = [
      { id: "fork-stop-1", sortOrder: 0 },
      { id: "fork-stop-2", sortOrder: 1 },
    ];
    queryRawMock.mockResolvedValue(forkStops);
    stopUpdateMock.mockResolvedValue({});

    const result = await moveStop("fork-stop-2", "up");

    expect(result.success).toBe(true);
    // The SQL template strings must contain the "forkId" column reference.
    const sqlParts = queryRawMock.mock.calls[0][0] as string[];
    expect(sqlParts.join(" ")).toContain("forkId");
    // The Prisma.Sql object for the = ${forkId} branch has a non-empty values array.
    // This distinguishes it from the IS NULL branch (which has no values).
    const forkIdSqlArg = queryRawMock.mock.calls[0][2] as { values: unknown[] };
    expect(forkIdSqlArg).toBeTruthy();
    expect(forkIdSqlArg.values).toEqual(["fork-9"]);
  });

  it("swaps sortOrder with the previous stop when moving up", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-2",
      tripId: "trip-1",
      sortOrder: 1,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
    });
    queryRawMock.mockResolvedValue(stops);
    stopUpdateMock.mockResolvedValue({});

    await moveStop("stop-2", "up");

    expect(stopUpdateMock).toHaveBeenCalledTimes(2);
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-2" }, data: { sortOrder: 0 } });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-1" }, data: { sortOrder: 1 } });
  });

  it("swaps sortOrder with the next stop when moving down", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-2",
      tripId: "trip-1",
      sortOrder: 1,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
    });
    queryRawMock.mockResolvedValue(stops);
    stopUpdateMock.mockResolvedValue({});

    await moveStop("stop-2", "down");

    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-2" }, data: { sortOrder: 2 } });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "stop-3" }, data: { sortOrder: 1 } });
  });

  it("is a no-op when already at the top", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-1",
      tripId: "trip-1",
      sortOrder: 0,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
    });
    queryRawMock.mockResolvedValue(stops);

    const result = await moveStop("stop-1", "up");

    expect(result.success).toBe(true);
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("is a no-op when already at the bottom", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-3",
      tripId: "trip-1",
      sortOrder: 2,
      arriveDate: null,
      departDate: null,
      nights: null,
      pinned: false,
    });
    queryRawMock.mockResolvedValue(stops);

    const result = await moveStop("stop-3", "down");

    expect(result.success).toBe(true);
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("moveStop records a reorder summary only when a swap happens", async () => {
    // requireStopAccess → { id:"s1", tripId:"trip-1", sortOrder:0, ... }
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false })
      // name findUnique → { name:"Rome" }
      .mockResolvedValueOnce({ name: "Rome" });
    // $queryRaw siblings → [{ id:"s1", sortOrder:0 }, { id:"s2", sortOrder:1 }]
    queryRawMock.mockResolvedValue([{ id: "s1", sortOrder: 0 }, { id: "s2", sortOrder: 1 }]);
    stopUpdateMock.mockResolvedValue({});

    await moveStop("s1", "down");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: "STOP",
        entityId: "s1",
        changes: { summary: expect.stringContaining("Moved Rome") },
      }),
    );
  });

  it("moveStop records nothing on a no-op (no neighbour)", async () => {
    // siblings → [{ id:"s1", sortOrder:0 }] only
    stopFindUniqueMock.mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false });
    queryRawMock.mockResolvedValue([{ id: "s1", sortOrder: 0 }]);

    await moveStop("s1", "up");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("is access-checked before the write", async () => {
    // requireStopAccess (which wraps requireTripAccess) resolves the stop
    // BEFORE the FOR UPDATE-locked transaction ever opens — the lock itself
    // is ADR 0007 deadlock avoidance, not an access check (see stop-flow.ts).
    stopFindUniqueMock.mockResolvedValue({
      id: "stop-2", tripId: "trip-1", sortOrder: 1,
      arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null,
    });
    queryRawMock.mockResolvedValue(stops);
    stopUpdateMock.mockResolvedValue({});

    await moveStop("stop-2", "up");

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-1");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, stopUpdateMock);
  });

  it("rejects with notFound and writes nothing when the stop doesn't exist", async () => {
    stopFindUniqueMock.mockResolvedValue(null);

    await expect(moveStop("missing-stop", "up")).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");

    expect(stopUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// setStopDates
// ---------------------------------------------------------------------------

describe("setStopDates", () => {
  it("records nothing when the dates transaction fails", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "S1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    stopUpdateMock.mockRejectedValueOnce(new Error("write failed"));
    await expect(setStopDates("s1", { arriveDate: "2026-06-01", departDate: "2026-06-06" })).rejects.toThrow("write failed");
    expect(recordActivity).not.toHaveBeenCalled();
  });

  // Converted from the old repack-based expectation ("ripples following dated
  // non-pinned stops" — every following dated stop was force-repacked flush
  // against its predecessor). Under ADR 0038 collision-push, a follower only
  // moves when the edit actually overlaps it; a gap absorbs the push and
  // protects everything further downstream. This test keeps the same shape
  // (edited stop + two followers, one pinned-style "protected" case) but
  // swaps the pinned follower for a gap-protected one, since collision-push
  // (not pin status) is what now decides who moves.
  it("pushes only overlapped followers and leaves gap-protected stops alone (ADR 0038)", async () => {
    // requireStopAccess → old dates 2026-06-01..2026-06-03
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: null })
      // applyStopDates before-row
      .mockResolvedValueOnce({ name: "S1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    // Followers query (others): s2 overlaps the edited stop's new stay; s3 sits
    // in the gap s2's push leaves behind and must stay untouched.
    stopFindManyMock.mockResolvedValue([
      { id: "s2", name: "S2", arriveDate: "2026-06-04", departDate: "2026-06-07", sortOrder: 1, pinned: false },
      { id: "s3", name: "S3", arriveDate: "2026-06-12", departDate: "2026-06-15", sortOrder: 2, pinned: false },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-06-01" });
    tripUpdateMock.mockResolvedValue({});

    // s1 extends its stay from 06-03 to 06-06, overlapping s2's 06-04 arrival.
    const result = await setStopDates("s1", { arriveDate: "2026-06-01", departDate: "2026-06-06" });

    expect(result.success).toBe(true);
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s1" }, data: { arriveDate: "2026-06-01", departDate: "2026-06-06" } });
    // s2 is pushed to start exactly when s1 now ends; its 3-night stay is preserved.
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s2" }, data: { arriveDate: "2026-06-06", departDate: "2026-06-09" } });
    const updatedIds = stopUpdateMock.mock.calls.map((c) => c[0].where.id);
    // s2's push (new depart 06-09) no longer reaches s3's 06-12 arrival — the
    // gap absorbs it, so s3 is never touched.
    expect(updatedIds).not.toContain("s3");
    if (result.success) {
      expect(result.changed).toEqual([{ id: "s2", arriveDate: "2026-06-06", departDate: "2026-06-09" }]);
      expect(result.conflicts).toEqual([]);
    }
    // The trip window grows through the one soft-end rule (F4), inside the
    // same transaction, after the pushes landed — no inline Trip write.
    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
    expect(stopUpdateMock.mock.invocationCallOrder.at(-1)!).toBeLessThan(growTripEndTxMock.mock.invocationCallOrder[0]);
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("returns the payload pre-images for undo", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "p1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "P1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    stopFindManyMock.mockResolvedValue([]); // no followers/preceding
    itemFindManyMock.mockResolvedValue([{ id: "item-1", date: "2026-06-02" }]); // slotted 1 day into the old stay
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-06-10" });
    tripUpdateMock.mockResolvedValue({});

    // Arrive shifts +2 days (06-01 → 06-03), same 2-night length.
    const result = await setStopDates("p1", { arriveDate: "2026-06-03", departDate: "2026-06-05" });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.payload?.items[0]).toEqual({ id: "item-1", date: "2026-06-04", prevDate: "2026-06-02" });
    }
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { date: "2026-06-04", skipped: false } });
  });

  it("flags an overlap with the preceding stop instead of moving it", async () => {
    stopFindUniqueMock
      // requireStopAccess: edited stop s2's OLD dates
      .mockResolvedValueOnce({ id: "s2", tripId: "trip-1", sortOrder: 1, arriveDate: "2026-06-05", departDate: "2026-06-07", nights: null, pinned: false, forkId: null })
      // applyStopDates before-row
      .mockResolvedValueOnce({ name: "S2", country: null, arriveDate: "2026-06-05", departDate: "2026-06-07", nights: null });
    // Preceding stop s1 departs 06-05, after the edited stop's new arrive of 06-03.
    stopFindManyMock.mockResolvedValue([
      { id: "s1", name: "Paris", arriveDate: "2026-06-01", departDate: "2026-06-05", sortOrder: 0, pinned: false },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-06-10" });
    tripUpdateMock.mockResolvedValue({});

    const result = await setStopDates("s2", { arriveDate: "2026-06-03", departDate: "2026-06-06" });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.conflicts).toEqual([
        expect.objectContaining({ stopId: "s2", message: expect.stringContaining("Paris") }),
      ]);
      expect(result.changed).toEqual([]);
    }
    // The edited stop's own dates are still written...
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s2" }, data: { arriveDate: "2026-06-03", departDate: "2026-06-06" } });
    // ...but the preceding stop is never moved.
    const updatedIds = stopUpdateMock.mock.calls.map((c) => c[0].where.id);
    expect(updatedIds).not.toContain("s1");
  });

  it("locks the WHOLE plan's stops in id order before writing dates (ADR 0007)", async () => {
    // applyStopDates (reached via setStopDates) previously wrote plan dates
    // under NO lock at all — an ABBA deadlock risk against the id-ordered
    // canonical paths and a lost-update window on the unlocked `others` read.
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "S1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    stopFindManyMock.mockResolvedValue([]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: null });
    tripUpdateMock.mockResolvedValue({});

    await setStopDates("s1", { arriveDate: "2026-06-01", departDate: "2026-06-06" });

    const lockSql = queryRawMock.mock.calls
      .map((c: unknown[]) => (c[0] as string[]).join("?"))
      .find((s: string) => s.includes("FOR UPDATE"));
    expect(lockSql).toBeDefined();
    expect(lockSql).toContain('FROM "Stop"');
    expect(lockSql).toContain('"tripId" =');
    expect(lockSql).toContain('ORDER BY "id" ASC');
    expect(lockSql).not.toContain("ANY(");
  });

  it("rejects when departDate is before arriveDate and writes nothing", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "b", tripId: "trip-1", sortOrder: 1, arriveDate: "2026-07-01", departDate: "2026-07-03", nights: null, pinned: false });
    const result = await setStopDates("b", { arriveDate: "2026-07-15", departDate: "2026-07-12" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.departDate).toBeDefined();
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("setStopDates records ONE update for the edited stop only", async () => {
    // requireStopAccess findUnique
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false })
      // before-row findUnique
      .mockResolvedValueOnce({ name: "Rome", country: "Italy", arriveDate: null, departDate: null, nights: 2 });
    stopUpdateMock.mockResolvedValue({});
    // stop.findMany (following) → [] (no ripple)
    stopFindManyMock.mockResolvedValue([]);
    // trip.findUnique → { endDate: null }
    tripFindUniqueMock.mockResolvedValue({ endDate: null });
    tripUpdateMock.mockResolvedValue({});

    await setStopDates("s1", { arriveDate: "2026-07-03", departDate: "2026-07-06" });

    expect(recordActivity).toHaveBeenCalledTimes(1);
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "STOP",
        entityId: "s1",
        changes: expect.arrayContaining([
          expect.objectContaining({ field: "arriveDate" }),
          expect.objectContaining({ field: "departDate" }),
        ]),
      }),
    );
  });

  it("is access-checked before the write", async () => {
    // setStopDates calls requireStopAccess (wrapping requireTripAccess) BEFORE
    // delegating to applyStopDates, which takes the FOR UPDATE plan lock and
    // then writes — the lock is ADR 0007 deadlock avoidance, not an access
    // check (see stop-flow.ts).
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "S1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    stopFindManyMock.mockResolvedValue([]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: null });
    tripUpdateMock.mockResolvedValue({});

    await setStopDates("s1", { arriveDate: "2026-06-01", departDate: "2026-06-06" });

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-1");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, stopUpdateMock);
  });

  it("a grown window also revalidates the trip layout (F4)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "S1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    stopFindManyMock.mockResolvedValue([]);
    stopUpdateMock.mockResolvedValue({});
    growTripEndTxMock.mockResolvedValueOnce("2026-06-08");

    await setStopDates("s1", { arriveDate: "2026-06-01", departDate: "2026-06-08" });

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "trip");
  });

  it("a Fork Stop's re-date passes its Fork (the rule leaves the Trip window alone)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "f1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: "fork-9" })
      .mockResolvedValueOnce({ name: "F1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    stopFindManyMock.mockResolvedValue([]);
    stopUpdateMock.mockResolvedValue({});

    await setStopDates("f1", { arriveDate: "2026-06-01", departDate: "2026-06-30" });

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", "fork-9");
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// firmUpSegment
// ---------------------------------------------------------------------------

describe("firmUpSegment", () => {
  it("flows rough chapter stops from the preceding scheduled stop and sets chapter dates", async () => {
    // Trip already starts 2026-07-03 but has no endDate yet.
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-03", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "a", sortOrder: 0, chapterId: null, nights: null, pinned: false, arriveDate: "2026-07-06", departDate: "2026-07-10", timezone: "Europe/Paris", name: "Paris", country: "France" },
      { id: "rome", sortOrder: 1, chapterId: "it", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
      { id: "venice", sortOrder: 2, chapterId: "it", nights: 2, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Venice", country: "Italy" },
    ]);
    geocodePlaceDetailedMock.mockResolvedValue(null);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    chapterUpdateMock.mockResolvedValue({});
    const result = await firmUpSegment({ tripId: "trip-1", chapterId: "it" });
    expect(result.success).toBe(true);
    // Conflicts are surfaced on success (none here).
    if (result.success) expect(result.conflicts).toEqual([]);
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "rome" }, data: expect.objectContaining({ arriveDate: "2026-07-10", departDate: "2026-07-13", timezone: "Europe/Paris" }) });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "venice" }, data: expect.objectContaining({ arriveDate: "2026-07-13", departDate: "2026-07-15" }) });
    expect(chapterUpdateMock).toHaveBeenCalledWith({ where: { id: "it", tripId: "trip-1", forkId: null }, data: { startDate: "2026-07-10", endDate: "2026-07-15" } });
    // The existing startDate (2026-07-03) is preserved — no Trip write of its
    // own; the end grows through the one soft-end rule (F4).
    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
  });

  it("returns an error when the trip is date-less and nothing precedes the segment", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: "it", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    const result = await firmUpSegment({ tripId: "trip-1", chapterId: "it" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.anchorDate).toBeDefined();
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(chapterUpdateMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).not.toHaveBeenCalled();
  });

  it("firmUpSegment on a chapter records ONE chapter update", async () => {
    // trip.findUnique → { startDate:"2026-07-01", endDate:null }
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    // stop.findMany → two rough stops in chap-it (arriveDate null)
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: "chap-it", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
      { id: "venice", sortOrder: 1, chapterId: "chap-it", nights: 2, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Venice", country: "Italy" },
    ]);
    geocodePlaceDetailedMock.mockResolvedValue(null);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    // chapter before findUnique → { name:"Italy", startDate:null, endDate:null }
    chapterFindUniqueMock.mockResolvedValue({ name: "Italy", startDate: null, endDate: null });
    chapterUpdateMock.mockResolvedValue({});

    await firmUpSegment({ tripId: "trip-1", chapterId: "chap-it" });

    expect(recordActivity).toHaveBeenCalledTimes(1);
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "UPDATED", entityType: "CHAPTER" }),
    );
  });

  it("ungrouped firmUpSegment records one stop summary", async () => {
    // chapterId omitted → ungrouped; two rough ungrouped stops
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "s1", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
      { id: "s2", sortOrder: 1, chapterId: null, nights: 2, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Venice", country: "Italy" },
    ]);
    geocodePlaceDetailedMock.mockResolvedValue(null);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    await firmUpSegment({ tripId: "trip-1" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: "STOP",
        changes: { summary: expect.stringContaining("Firmed up") },
      }),
    );
  });

  // Task 9 (ADR 0038): firmUpSegment's flow only ever dates previously-rough
  // stops (segment is filtered to !arriveDate) — a rough stop has no prior
  // arrive date to offset items/accommodation from, so no payload shift
  // should occur even when the stop (unrealistically) already has slotted
  // items/accommodation rows attached.
  it("dating a previously-rough stop performs NO item/accommodation updates", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: "it", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    geocodePlaceDetailedMock.mockResolvedValue(null);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    // Even if stray items/accommodation rows existed for this stop, the guard
    // must never look them up because the stop had no previous arrive date.
    itemFindManyMock.mockResolvedValue([{ id: "item-1", date: "2026-07-01" }]);
    accommodationFindManyMock.mockResolvedValue([{ id: "acc-1", checkIn: "2026-07-01", checkOut: "2026-07-03" }]);

    const result = await firmUpSegment({ tripId: "trip-1", chapterId: "it" });

    expect(result.success).toBe(true);
    expect(itemFindManyMock).not.toHaveBeenCalled();
    expect(accommodationFindManyMock).not.toHaveBeenCalled();
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(accommodationUpdateMock).not.toHaveBeenCalled();
  });

  it("firming up an unlocated Stop stores the looked-up region", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "m", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Munich", country: "Germany" },
    ]);
    geocodePlaceDetailedMock.mockResolvedValueOnce({ lat: 48.1, lng: 11.6, countryCode: "de", region: "Bavaria", placeId: "m-id" });
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    await firmUpSegment({ tripId: "trip-1" });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "m" }, data: expect.objectContaining({ countryCode: "de", region: "Bavaria" }) });
  });

  it("a Fork's segment firm-up writes nothing to the Trip window (F4)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: null, endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "fr", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});

    await firmUpSegment({ tripId: "trip-1", chapterId: null, anchorDate: "2026-07-01", forkId: "fork-9" });

    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(growTripEndTxMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// toggleStopPin
// ---------------------------------------------------------------------------

describe("toggleStopPin", () => {
  it("pins a scheduled stop", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "a", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-03", departDate: "2026-07-06", nights: null, pinned: false })
      .mockResolvedValueOnce({ id: "a", tripId: "trip-1", name: "Paris", pinned: false });
    stopUpdateMock.mockResolvedValue({ id: "a", tripId: "trip-1", name: "Paris", pinned: true });
    const r = await toggleStopPin("a");
    expect(r.success).toBe(true);
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "a" }, data: { pinned: true } });
  });
  it("refuses to pin a rough stop (no dates to fix)", async () => {
    stopFindUniqueMock.mockResolvedValueOnce({ id: "a", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: 3, pinned: false });
    const r = await toggleStopPin("a");
    expect(r.success).toBe(false);
  });
  it("toggleStopPin records a Pinned change", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-03", departDate: "2026-07-06", nights: null, pinned: false })
      // auditedUpdate's read-before
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", name: "Rome", pinned: false });
    stopUpdateMock.mockResolvedValue({ id: "s1", tripId: "trip-1", name: "Rome", pinned: true });
    await toggleStopPin("s1");
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "STOP",
        changes: [{ field: "pinned", label: "Pinned", from: "Not pinned", to: "Pinned" }],
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// makeStopRough
// ---------------------------------------------------------------------------

describe("makeStopRough", () => {
  it("clears dates/timezone/pin and keeps nights from the prior duration", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "a", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-03", departDate: "2026-07-06", nights: null, pinned: false })
      .mockResolvedValueOnce({ name: "Rome", arriveDate: "2026-07-03", departDate: "2026-07-06", pinned: false, nights: null });
    stopUpdateMock.mockResolvedValue({});
    await makeStopRough("a");
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "a" },
      data: { arriveDate: null, departDate: null, timezone: null, pinned: false, nights: 3 },
    });
  });

  it("keeps the stored nights when the stop was already rough", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "a", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: 4, pinned: false })
      .mockResolvedValueOnce({ name: "Rome", arriveDate: null, departDate: null, pinned: false, nights: 4 });
    stopUpdateMock.mockResolvedValue({});
    await makeStopRough("a");
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "a" },
      data: { arriveDate: null, departDate: null, timezone: null, pinned: false, nights: 4 },
    });
  });

  it("refuses to make a dated Trip's only Stop rough and records no activity (ADR 0073)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-03", departDate: "2026-07-06", nights: null, pinned: false })
      .mockResolvedValueOnce({ name: "Rome", arriveDate: "2026-07-03", departDate: "2026-07-06", pinned: false, nights: null });
    stopUpdateMock.mockResolvedValue({});
    vi.mocked(scheduleLoneStopTx).mockResolvedValueOnce(true);
    const result = await makeStopRough("s1");
    expect(result).toEqual({ success: false, errors: { _: ["A dated Trip's only Stop keeps the Trip's dates."] } });
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("makeStopRough records dates cleared", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-03", departDate: "2026-07-06", nights: null, pinned: false })
      .mockResolvedValueOnce({ name: "Rome", arriveDate: "2026-07-03", departDate: "2026-07-06", pinned: false, nights: null });
    stopUpdateMock.mockResolvedValue({});
    await makeStopRough("s1");
    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "STOP",
        entityId: "s1",
        changes: expect.arrayContaining([expect.objectContaining({ field: "arriveDate" })]),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// setStopNotes
// ---------------------------------------------------------------------------

describe("setStopNotes", () => {
  it("trims and writes notes, records activity, revalidates", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "t1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false });
    stopUpdateMock.mockResolvedValue({ id: "s1", tripId: "t1", notes: "Book ferry" });
    const r = await setStopNotes("s1", "  Book ferry  ");
    expect(r).toEqual({ success: true });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s1" }, data: { notes: "Book ferry" } });
    expect(revalidateTripMock).toHaveBeenCalledWith("t1", "plan");
  });

  it("stores null for an empty note", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "t1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false });
    stopUpdateMock.mockResolvedValue({ id: "s1", tripId: "t1", notes: null });
    await setStopNotes("s1", "   ");
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s1" }, data: { notes: null } });
  });
});

describe("local travel mode writes", () => {
  const held = { id: "s1", tripId: "trip-1", forkId: null, sortOrder: 0, pinned: false, name: "Rome", country: "Italy", countryCode: "it", lat: 41.9, lng: 12.5, notes: null, nights: 2, arriveDate: null, departDate: null, timezone: null, chapterId: null, localTravelMode: null };

  it("createStop writes localTravelMode on every path (rough and scheduled, append and insert), null when unset", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "n1" });
    await createStop("trip-1", { ...VALID_INPUT, localTravelMode: "DRIVE" });
    await createStop("trip-1", { mode: "rough", name: "Rome", nights: 2, localTravelMode: "TRANSIT" });
    await createStop("trip-1", VALID_INPUT);
    const modes = stopCreateMock.mock.calls.map((c) => c[0].data.localTravelMode);
    expect(modes).toEqual(["DRIVE", "TRANSIT", null]);
  });

  it("updateStop writes a chosen mode on a rough and a scheduled Stop, and null when the patch clears it", async () => {
    stopUpdateMock.mockResolvedValue({});
    stopFindUniqueMock.mockResolvedValue(held);
    await updateStop("s1", { localTravelMode: "DRIVE" });
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: expect.objectContaining({ localTravelMode: "DRIVE" }) });
    stopFindUniqueMock.mockResolvedValue({ ...held, nights: null, arriveDate: "2026-07-01", departDate: "2026-07-05", timezone: "Europe/Rome", localTravelMode: "DRIVE" });
    await updateStop("s1", { localTravelMode: "TRANSIT" });
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: expect.objectContaining({ localTravelMode: "TRANSIT" }) });
    await updateStop("s1", { localTravelMode: null });
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: expect.objectContaining({ localTravelMode: null }) });
  });

  it("an edit that does not name the mode keeps it, and a resent value changes nothing", async () => {
    stopUpdateMock.mockResolvedValue({});
    stopFindUniqueMock.mockResolvedValue({ ...held, localTravelMode: "DRIVE" });
    await updateStop("s1", { notes: "x" });
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: expect.objectContaining({ localTravelMode: "DRIVE" }) });
    await updateStop("s1", { localTravelMode: "DRIVE" });
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: expect.objectContaining({ localTravelMode: "DRIVE" }) });
    stopFindUniqueMock.mockResolvedValue(held);
    await updateStop("s1", { localTravelMode: null });
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: expect.objectContaining({ localTravelMode: null }) });
  });

  it("setStopLocalTravelMode writes the mode or null and revalidates", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "t1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false });
    stopUpdateMock.mockResolvedValue({ id: "s1", tripId: "t1" });
    expect(await setStopLocalTravelMode("s1", "TRANSIT")).toEqual({ success: true });
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: { localTravelMode: "TRANSIT" } });
    await setStopLocalTravelMode("s1", null);
    expect(stopUpdateMock).toHaveBeenLastCalledWith({ where: { id: "s1" }, data: { localTravelMode: null } });
    expect(revalidateTripMock).toHaveBeenCalledWith("t1", "plan");
  });

  it("setStopLocalTravelMode refuses a mode outside DRIVE, TRANSIT, WALK or null with a field error and writes nothing", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "t1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false });
    const r = await setStopLocalTravelMode("s1", "BIKE" as "DRIVE");
    expect(r.success).toBe(false);
    expect(!r.success && r.errors.localTravelMode).toEqual([expect.any(String)]);
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// setStopNights
// ---------------------------------------------------------------------------

describe("setStopNights", () => {
  it("rejects negative and non-integer values", async () => {
    const r = await setStopNights("s1", -1);
    expect(r).toEqual({ success: false, errors: { nights: ["Nights must be between 0 and 366"] } });
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(await setStopNights("s1", 1.5)).toEqual({ success: false, errors: { nights: ["Nights must be between 0 and 366"] } });
  });

  it("updates the nights field for a rough stop", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "t1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false });
    stopUpdateMock.mockResolvedValue({ id: "s1", tripId: "t1", nights: 5 });
    const r = await setStopNights("s1", 5);
    expect(r).toEqual({ success: true });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s1" }, data: { nights: 5 } });
  });

  it("recomputes depart date for a scheduled stop (ripple path)", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "t1", sortOrder: 0, arriveDate: "2026-07-12", departDate: "2026-07-14", nights: 2, pinned: false });
    stopFindManyMock.mockResolvedValue([]);
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-07-20" });
    stopUpdateMock.mockResolvedValue({});
    const r = await setStopNights("s1", 3);
    expect(r.success).toBe(true);
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s1" }, data: { arriveDate: "2026-07-12", departDate: "2026-07-15" } });
  });

  it("pushes an overlapped downstream stop preserving its actual span, not a stale nights column (ADR 0038)", async () => {
    // Converted from a repack-era regression test: under the OLD flowDates
    // repack, EVERY downstream dated stop moved on any nights change, and a
    // null `nights` column made flowDates fall back to `nights ?? 1` instead
    // of the stop's real arrive→depart span — a real bug. Under ADR 0038
    // collision-push, a follower only moves when the edit actually overlaps
    // it, and collisionPush's SpanStop has no `nights` field at all: it
    // always derives the preserved length from the follower's own
    // arrive/depart dates. So this now exercises an EXTEND that creates a
    // genuine overlap, and still proves the 5-night SPAN survives even though
    // the `nights` column on B is null.
    //
    // Stop A: scheduled 2026-07-01..2026-07-03 (nights column null), sortOrder 0
    // Stop B: scheduled 2026-07-03..2026-07-08 (5-night SPAN), nights: null, not pinned, sortOrder 1
    // Action: setStopNights("a", 5) → A departs 2026-07-06, overlapping B's 07-03 arrival
    // Expected push: B arrive = 2026-07-06, B depart = 2026-07-11 (5-night span preserved)
    stopFindUniqueMock
      // requireStopAccess for "a"
      .mockResolvedValueOnce({ id: "a", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-03", nights: null, pinned: false })
      // applyStopDates before-row for "a"
      .mockResolvedValueOnce({ name: "Alpha", country: "France", arriveDate: "2026-07-01", departDate: "2026-07-03", nights: null });
    stopFindManyMock.mockResolvedValue([
      // Stop B: 5-night span (Jul 3 → Jul 8), nights column null
      { id: "b", name: "Beta", sortOrder: 1, pinned: false, arriveDate: "2026-07-03", departDate: "2026-07-08" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-07-10" });
    tripUpdateMock.mockResolvedValue({});

    const r = await setStopNights("a", 5);

    expect(r.success).toBe(true);
    // A's new dates: arrive 2026-07-01, depart 2026-07-06
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "a" },
      data: { arriveDate: "2026-07-01", departDate: "2026-07-06" },
    });
    // B is pushed to arrive 2026-07-06, depart 2026-07-11 (5-night span preserved)
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "b" },
      data: { arriveDate: "2026-07-06", departDate: "2026-07-11" },
    });
  });

  it("shrinking a stay moves nobody, even when the old span was contiguous (ADR 0038)", async () => {
    // Under the old repack, shrinking A's stay still yanked B earlier to close
    // the gap. Collision-push never does this — B's arrival only moves if A's
    // NEW depart overlaps it. This directly covers collisionPush's "shrinking
    // an earlier stay moves nobody" rule from inside the server action.
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "a", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null, pinned: false })
      .mockResolvedValueOnce({ name: "Alpha", country: "France", arriveDate: "2026-07-01", departDate: "2026-07-05", nights: null });
    stopFindManyMock.mockResolvedValue([
      { id: "b", name: "Beta", sortOrder: 1, pinned: false, arriveDate: "2026-07-05", departDate: "2026-07-10" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-07-10" });
    tripUpdateMock.mockResolvedValue({});

    const r = await setStopNights("a", 2); // A shrinks to depart 2026-07-03

    expect(r.success).toBe(true);
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "a" },
      data: { arriveDate: "2026-07-01", departDate: "2026-07-03" },
    });
    const updatedIds = stopUpdateMock.mock.calls.map((c) => c[0].where.id);
    expect(updatedIds).not.toContain("b");
    if (r.success) expect(r.changed).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// reorderStops
// ---------------------------------------------------------------------------

describe("reorderStops", () => {
  it("happy path: rewrites sortOrder + chapterId for rough stops in new order", async () => {
    // Pre-validation: chapter findMany → c1 is a rough chapter (no startDate)
    chapterFindManyMock.mockResolvedValue([{ id: "c1", startDate: null }]);
    // FOR UPDATE lock: returns all three stops belonging to trip t1
    queryRawMock.mockResolvedValue([
      { id: "a", tripId: "t1", arriveDate: null },
      { id: "b", tripId: "t1", arriveDate: null },
      { id: "c", tripId: "t1", arriveDate: null },
    ]);
    stopUpdateMock.mockResolvedValue({});

    const result = await reorderStops("t1", [
      { id: "a", chapterId: null },
      { id: "b", chapterId: "c1" },
      { id: "c", chapterId: null },
    ]);

    expect(result.success).toBe(true);
    // Each stop gets sortOrder = its index; rough stops also get chapterId written
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "a" }, data: { sortOrder: 0, chapterId: null } });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "b" }, data: { sortOrder: 1, chapterId: "c1" } });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "c" }, data: { sortOrder: 2, chapterId: null } });
    expect(revalidateTripMock).toHaveBeenCalledWith("t1", "plan");
  });

  it("rejects a stop not in the trip: no updates and returns failure", async () => {
    // No chapters to validate (no chapterIds in the list)
    chapterFindManyMock.mockResolvedValue([]);
    // ADR 0007: the lock query is now tripId-scoped (lockPlanStopsTx), so a
    // stop from another trip is simply absent from the locked set — it's
    // never returned by the (mocked) query in the first place.
    queryRawMock.mockResolvedValue([
      { id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null, arriveDate: null },
    ]);

    const result = await reorderStops("t1", [
      { id: "a", chapterId: null },
      { id: "x", chapterId: null },
    ]);

    expect(result.success).toBe(false);
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("locks the WHOLE plan's stops in id order, not just the dragged ids (ADR 0007)", async () => {
    chapterFindManyMock.mockResolvedValue([{ id: "c1", startDate: null }]);
    queryRawMock.mockResolvedValue([
      { id: "a", sortOrder: 0, chapterId: null, chapterSortOrder: null, arriveDate: null },
      { id: "b", sortOrder: 1, chapterId: null, chapterSortOrder: null, arriveDate: null },
      { id: "c", sortOrder: 2, chapterId: null, chapterSortOrder: null, arriveDate: null },
    ]);
    stopUpdateMock.mockResolvedValue({});

    await reorderStops("t1", [
      { id: "a", chapterId: null },
      { id: "b", chapterId: "c1" },
      { id: "c", chapterId: null },
    ]);

    const lockSql = queryRawMock.mock.calls
      .map((c: unknown[]) => (c[0] as string[]).join("?"))
      .find((s: string) => s.includes("FOR UPDATE"));
    expect(lockSql).toBeDefined();
    expect(lockSql).toContain('FROM "Stop"');
    expect(lockSql).toContain('"tripId" =');
    expect(lockSql).toContain('ORDER BY "id" ASC');
    expect(lockSql).not.toContain("ANY(");
  });

  it("is access-checked before the write", async () => {
    // requireTripAccess runs BEFORE the FOR UPDATE-locked transaction opens —
    // the lock is ADR 0007 deadlock avoidance, not an access check (see
    // stop-flow.ts).
    chapterFindManyMock.mockResolvedValue([{ id: "c1", startDate: null }]);
    queryRawMock.mockResolvedValue([
      { id: "a", tripId: "t1", arriveDate: null },
      { id: "b", tripId: "t1", arriveDate: null },
    ]);
    stopUpdateMock.mockResolvedValue({});

    await reorderStops("t1", [
      { id: "a", chapterId: null },
      { id: "b", chapterId: "c1" },
    ]);

    // reorderRowsForkId is normalised to null (no rows found, no forkId
    // passed) rather than left as undefined.
    expect(requirePlanAccessMock).toHaveBeenCalledWith("t1", null);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, stopUpdateMock);
  });

  it("refuses to move a rough stop into a DATED chapter: returns failure, no updates", async () => {
    // chapter c2 has a non-null startDate → dated chapter
    chapterFindManyMock.mockResolvedValue([{ id: "c2", startDate: "2026-07-01" }]);

    const result = await reorderStops("t1", [
      { id: "a", chapterId: "c2" },
    ]);

    expect(result.success).toBe(false);
    if (!result.success) {
      // The error message must mention "dated chapter"
      const allErrors = Object.values(result.errors).flat().join(" ");
      expect(allErrors).toMatch(/dated chapter/i);
    }
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  // I3 — chapter validation must be scoped to the plan of the stops being
  // reordered, closing a cross-plan write vector.
  it("scopes chapter validation to the FORK when reordering fork stops", async () => {
    // The stops being reordered belong to fork-9.
    stopFindManyMock.mockResolvedValue([
      { id: "fa", forkId: "fork-9" },
      { id: "fb", forkId: "fork-9" },
    ]);
    chapterFindManyMock.mockResolvedValue([{ id: "fc1", startDate: null }]);
    queryRawMock.mockResolvedValue([
      { id: "fa", tripId: "t1", arriveDate: null },
      { id: "fb", tripId: "t1", arriveDate: null },
    ]);
    stopUpdateMock.mockResolvedValue({});

    const result = await reorderStops("t1", [
      { id: "fa", chapterId: "fc1" },
      { id: "fb", chapterId: null },
    ]);

    expect(result.success).toBe(true);
    // Chapters must be fetched scoped to the fork plan (forkId: fork-9), not the real plan.
    expect(chapterFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tripId: "t1", forkId: "fork-9" }) }),
    );
  });

  it("scopes chapter validation to the REAL plan when reordering real-plan stops", async () => {
    stopFindManyMock.mockResolvedValue([
      { id: "a", forkId: null },
      { id: "b", forkId: null },
    ]);
    chapterFindManyMock.mockResolvedValue([{ id: "c1", startDate: null }]);
    queryRawMock.mockResolvedValue([
      { id: "a", tripId: "t1", arriveDate: null },
      { id: "b", tripId: "t1", arriveDate: null },
    ]);
    stopUpdateMock.mockResolvedValue({});

    const result = await reorderStops("t1", [
      { id: "a", chapterId: "c1" },
      { id: "b", chapterId: null },
    ]);

    expect(result.success).toBe(true);
    expect(chapterFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tripId: "t1", forkId: null }) }),
    );
  });

  it("rejects a reorder payload mixing stops from different plans", async () => {
    stopFindManyMock.mockResolvedValue([
      { id: "a", forkId: null },
      { id: "fb", forkId: "fork-9" },
    ]);

    const result = await reorderStops("t1", [
      { id: "a", chapterId: "c1" },
      { id: "fb", chapterId: "c1" },
    ]);

    expect(result.success).toBe(false);
    expect(transactionMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("writes chapterId AND sortOrder for a DATED (scheduled) stop (ADR 0021: drag into chapter joins it)", async () => {
    // ADR 0021: dated stops can now be dragged into a chapter; chapterId IS written.
    // The target chapter is one of this plan's (ARCH-TEN-5).
    chapterFindManyMock.mockResolvedValue([{ id: "some-chapter", startDate: null }]);
    // FOR UPDATE: stop "d" has arriveDate set → scheduled
    queryRawMock.mockResolvedValue([
      { id: "d", tripId: "t1", arriveDate: "2026-07-01" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ startDate: null });

    const result = await reorderStops("t1", [
      { id: "d", chapterId: "some-chapter" },
    ]);

    expect(result.success).toBe(true);
    // ADR 0021: dated stops now also get chapterId written
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "d" }, data: { sortOrder: 0, chapterId: "some-chapter" } });
  });

  // ADR 0038: a drag re-dates only the span between the moved stop's old and
  // new chronological positions — everything outside that window (including
  // gaps) is left untouched.
  it("re-dates only the affected span, preserving gaps (ADR 0038)", async () => {
    // Plan (chronological): A(01–04) B(04–07) [gap] C(09–12) D(12–15).
    // Client drags C to sit between A and B: new arrangement A, C, B, D.
    chapterFindManyMock.mockResolvedValue([]);
    // Pre-tx: derive the plan from the stops being reordered (all real plan).
    stopFindManyMock.mockResolvedValueOnce([
      { id: "A", forkId: null, arriveDate: "2026-07-01" },
      { id: "B", forkId: null, arriveDate: "2026-07-04" },
      { id: "C", forkId: null, arriveDate: "2026-07-09" },
      { id: "D", forkId: null, arriveDate: "2026-07-12" },
    ]);
    // FOR UPDATE lock read.
    queryRawMock.mockResolvedValue([
      { id: "A", tripId: "t1", arriveDate: "2026-07-01" },
      { id: "C", tripId: "t1", arriveDate: "2026-07-09" },
      { id: "B", tripId: "t1", arriveDate: "2026-07-04" },
      { id: "D", tripId: "t1", arriveDate: "2026-07-12" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    // Post-write read (reflowSpanTx's orderedStops, and recomputeChapterSpans'
    // re-read) — the NEW arrangement (sortOrder just written), OLD dates still
    // in place.
    stopFindManyMock.mockResolvedValue([
      { id: "A", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-04", pinned: false },
      { id: "C", sortOrder: 1, arriveDate: "2026-07-09", departDate: "2026-07-12", pinned: false },
      { id: "B", sortOrder: 2, arriveDate: "2026-07-04", departDate: "2026-07-07", pinned: false },
      { id: "D", sortOrder: 3, arriveDate: "2026-07-12", departDate: "2026-07-15", pinned: false },
    ]);

    const result = await reorderStops(
      "t1",
      [
        { id: "A", chapterId: null },
        { id: "C", chapterId: null },
        { id: "B", chapterId: null },
        { id: "D", chapterId: null },
      ],
      null,
      ["C"],
    );

    expect(result.success).toBe(true);

    // Only C and B get date writes — flowing from B's original start (07-04),
    // C arrives with no lead-in (it's the moved stop), B follows immediately.
    const dateWrites = stopUpdateMock.mock.calls
      .filter((call: unknown[]) => "arriveDate" in (call[0] as { data: Record<string, unknown> }).data)
      .map((call: unknown[]) => {
        const arg = call[0] as { where: { id: string }; data: { arriveDate: string; departDate: string } };
        return { id: arg.where.id, arriveDate: arg.data.arriveDate, departDate: arg.data.departDate };
      });
    expect(dateWrites.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "B", arriveDate: "2026-07-07", departDate: "2026-07-10" },
      { id: "C", arriveDate: "2026-07-04", departDate: "2026-07-07" },
    ]);

    if (result.success) {
      expect(result.changed.map((c) => c.id).sort()).toEqual(["B", "C"]);
    }
  });

  it("never re-dates scheduled stops when a rough stop is dragged", async () => {
    // Fixed scheduled slots S1(07-01–07-04) and S2(07-05–07-08); two rough
    // stops swap positions between them. Only sortOrder/chapterId should be
    // touched — no date write should occur for anyone.
    chapterFindManyMock.mockResolvedValue([]);
    stopFindManyMock.mockResolvedValueOnce([
      { id: "S1", forkId: null, arriveDate: "2026-07-01" },
      { id: "rough1", forkId: null, arriveDate: null },
      { id: "rough2", forkId: null, arriveDate: null },
      { id: "S2", forkId: null, arriveDate: "2026-07-05" },
    ]);
    queryRawMock.mockResolvedValue([
      { id: "S1", tripId: "t1", arriveDate: "2026-07-01" },
      { id: "rough2", tripId: "t1", arriveDate: null },
      { id: "rough1", tripId: "t1", arriveDate: null },
      { id: "S2", tripId: "t1", arriveDate: "2026-07-05" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    // Post-write: rough1/rough2 swapped, S1/S2 untouched — scheduled order unchanged.
    stopFindManyMock.mockResolvedValue([
      { id: "S1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-04", pinned: false },
      { id: "rough2", sortOrder: 1, arriveDate: null, departDate: null, pinned: false },
      { id: "rough1", sortOrder: 2, arriveDate: null, departDate: null, pinned: false },
      { id: "S2", sortOrder: 3, arriveDate: "2026-07-05", departDate: "2026-07-08", pinned: false },
    ]);

    const result = await reorderStops(
      "t1",
      [
        { id: "S1", chapterId: null },
        { id: "rough2", chapterId: null },
        { id: "rough1", chapterId: null },
        { id: "S2", chapterId: null },
      ],
      null,
      ["rough1"],
    );

    expect(result.success).toBe(true);
    const dateWrites = stopUpdateMock.mock.calls.filter((call: unknown[]) => {
      const data = (call[0] as { data: Record<string, unknown> }).data;
      return "arriveDate" in data || "departDate" in data;
    });
    expect(dateWrites).toHaveLength(0);
    if (result.success) {
      expect(result.changed).toEqual([]);
    }
  });

  // Task 3 (batch-2): a Fork row reordered with no explicit forkId must still
  // pass the forksEnabled/Fork-exists gate — scoped to the stops' own plan,
  // not silently treated as the real plan (the bug the stored-forkId fallback
  // used to hide: requirePlanAccess was only ever called with the caller's
  // raw forkId, so an omitted one short-circuited the gate).
  it("reorders with no forkId still pass the Fork gate for Fork rows", async () => {
    stopFindManyMock.mockResolvedValue([stop({ id: "s1", tripId: "trip-1", forkId: "fork-1" })]);
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([{ id: "s1", tripId: "trip-1", arriveDate: null }]);
    stopUpdateMock.mockResolvedValue({});

    await reorderStops("trip-1", [{ id: "s1", chapterId: null }]);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-1");
  });

  // Final review: access comes first, before any row is read — and an empty
  // reorder is no shortcut past it.
  it("refuses an outsider with notFound even for an empty reorder", async () => {
    requireTripAccessMock.mockRejectedValueOnce(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
    await expect(reorderStops("trip-1", [])).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(stopFindManyMock).not.toHaveBeenCalled();
  });

  it("checks trip access before reading the reordered rows", async () => {
    requireTripAccessMock.mockRejectedValueOnce(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
    await expect(reorderStops("trip-1", [{ id: "s1", chapterId: null }])).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(stopFindManyMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Task 10: restoreStops — verbatim revert of a drag (order + chapter + dates)
// for the Undo toast (ADR 0021).
// ---------------------------------------------------------------------------

describe("Task 10: restoreStops — writes each entry verbatim inside the locked tx", () => {
  it("writes sortOrder, chapterId, arriveDate and departDate for every entry", async () => {
    // Derive tripId from the stops being restored (like reorderStops).
    stopFindManyMock.mockResolvedValue([
      { id: "a", tripId: "t1", forkId: null },
      { id: "b", tripId: "t1", forkId: null },
    ]);
    queryRawMock.mockResolvedValue([{ id: "a" }, { id: "b" }]);
    stopUpdateMock.mockResolvedValue({});
    // c1 is one of this plan's chapters (ARCH-TEN-5); recomputeChapterSpans
    // then sees it too, harmlessly.
    chapterFindManyMock.mockResolvedValue([{ id: "c1" }]);

    const result = await restoreStops([
      { id: "a", sortOrder: 0, chapterId: null, arriveDate: "2026-07-01", departDate: "2026-07-04" },
      { id: "b", sortOrder: 1, chapterId: "c1", arriveDate: null, departDate: null },
    ]);

    expect(result.success).toBe(true);
    // Each entry is written verbatim — no reflow, no derivation. Scoped to
    // this trip and plan (ARCH-TEN-5), never by bare id.
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "a", tripId: "t1", forkId: null },
      data: { sortOrder: 0, chapterId: null, arriveDate: "2026-07-01", departDate: "2026-07-04" },
    });
    expect(stopUpdateMock).toHaveBeenCalledWith({
      where: { id: "b", tripId: "t1", forkId: null },
      data: { sortOrder: 1, chapterId: "c1", arriveDate: null, departDate: null },
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("t1", "plan");
  });

  it("locks the stops FOR UPDATE and recomputes chapter spans inside the tx", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "a", tripId: "t1", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "a" }]);
    stopUpdateMock.mockResolvedValue({});
    // One chapter so recomputeChapterSpans performs a chapter.update.
    chapterFindManyMock.mockResolvedValue([{ id: "ch-1" }]);
    chapterUpdateMock.mockResolvedValue({});

    const result = await restoreStops([
      { id: "a", sortOrder: 0, chapterId: "ch-1", arriveDate: "2026-07-01", departDate: "2026-07-04" },
    ]);

    expect(result.success).toBe(true);
    // All writes went through the transaction (interactive form).
    expect(transactionMock).toHaveBeenCalled();
    // FOR UPDATE lock was taken.
    expect(queryRawMock).toHaveBeenCalled();
    // recomputeChapterSpans ran (chapter.update fired for ch-1).
    expect(chapterUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ch-1" } }),
    );
  });

  it("locks the WHOLE plan's stops in id order, not just the restored ids (ADR 0007)", async () => {
    // recomputeChapterSpans reads the whole plan while this lock is held, so
    // restoreStops must take the same canonical full-plan lock as reorderStops
    // — not a subset keyed on the restored ids.
    stopFindManyMock.mockResolvedValue([{ id: "a", tripId: "t1", forkId: null }]);
    queryRawMock.mockResolvedValue([
      { id: "a", sortOrder: 0, chapterId: "ch-1", chapterSortOrder: null, arriveDate: "2026-07-01" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([{ id: "ch-1" }]);

    await restoreStops([
      { id: "a", sortOrder: 0, chapterId: "ch-1", arriveDate: "2026-07-01", departDate: "2026-07-04" },
    ]);

    const lockSql = queryRawMock.mock.calls
      .map((c: unknown[]) => (c[0] as string[]).join("?"))
      .find((s: string) => s.includes("FOR UPDATE"));
    expect(lockSql).toBeDefined();
    expect(lockSql).toContain('FROM "Stop"');
    expect(lockSql).toContain('"tripId" =');
    expect(lockSql).toContain('ORDER BY "id" ASC');
    expect(lockSql).not.toContain("ANY(");
  });

  it("returns success with no updates for an empty entries list", async () => {
    const result = await restoreStops([]);
    expect(result.success).toBe(true);
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("scopes the chapter recompute to the FORK the stops belong to", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "fa", tripId: "t1", forkId: "fork-9" }]);
    queryRawMock.mockResolvedValue([{ id: "fa" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);

    const result = await restoreStops(
      [{ id: "fa", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
      "fork-9",
    );

    expect(result.success).toBe(true);
    // recomputeChapterSpans (inside the tx) fetches chapters scoped to fork-9.
    expect(chapterFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tripId: "t1", forkId: "fork-9" }) }),
    );
  });

  it("is access-checked before the write", async () => {
    // requireTripAccess (called once the trip is derived from the restored
    // stops) runs BEFORE the FOR UPDATE-locked transaction opens — the lock
    // is ADR 0007 deadlock avoidance, not an access check (see stop-flow.ts).
    stopFindManyMock.mockResolvedValue([{ id: "a", tripId: "t1", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "a" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);

    await restoreStops([
      { id: "a", sortOrder: 0, chapterId: null, arriveDate: "2026-07-01", departDate: "2026-07-04" },
    ]);

    // restoreStops now resolves plan access through the rows' own plan
    // (null — the real plan here), not the omitted caller forkId.
    expect(requirePlanAccessMock).toHaveBeenCalledWith("t1", null);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, stopUpdateMock);
  });

  // Task 3 (batch-2): a passed forkId that disagrees with the rows' own plan
  // is refused with a form-level failure — never silently routed to
  // requirePlanAccess with the mismatched value, and never written.
  it("restoreStops refuses a forkId that is not the rows' own plan", async () => {
    stopFindManyMock.mockResolvedValue([stop({ id: "s1", tripId: "trip-1", forkId: null })]);

    const r = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
      "fork-1",
    );

    expect(r.success).toBe(false);
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  // Task 3 (batch-2): the Fork gate must still run for Fork rows restored
  // with no explicit forkId — mirrors the reorderStops twin above.
  it("restores with no forkId still pass the Fork gate for Fork rows", async () => {
    stopFindManyMock.mockResolvedValue([stop({ id: "s1", tripId: "trip-1", forkId: "fork-1" })]);
    queryRawMock.mockResolvedValue([{ id: "s1" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);

    await restoreStops([{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }]);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-1");
  });
});

// ---------------------------------------------------------------------------
// ARCH-TEN-1: restoreStops must validate that the payload's Items and
// Accommodations belong to the same Trip the Stops were authorised against —
// the payload names rows by id alone, so without this check any authenticated
// Traveller could rewrite another tenancy's Item dates / Accommodation
// check-in-out via Undo.
// ---------------------------------------------------------------------------

describe("ARCH-TEN-1: restoreStops rejects payload rows from another trip", () => {
  it("refuses a payload whose Items belong to another Trip", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "trip-A", forkId: null }]);
    // The attacker names an Item that lives on trip-B.
    itemFindManyMock.mockResolvedValue([{ id: "i-foreign", tripId: "trip-B" }]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
      null,
      { items: [{ id: "i-foreign", date: "2026-01-01" }], accommodations: [] },
    );

    expect(result.success).toBe(false);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("refuses a payload whose Accommodations belong to another Trip", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "trip-A", forkId: null }]);
    itemFindManyMock.mockResolvedValue([]);
    // Accommodation carries tripId directly (prisma/schema.prisma) — not via Stop.
    accommodationFindManyMock.mockResolvedValue([{ id: "a-foreign", tripId: "trip-B" }]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
      null,
      { items: [], accommodations: [{ id: "a-foreign", checkIn: "2026-01-01", checkOut: "2026-01-02" }] },
    );

    expect(result.success).toBe(false);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("refuses a payload naming an Item id that matches no row at all", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "trip-A", forkId: null }]);
    // No such item exists.
    itemFindManyMock.mockResolvedValue([]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
      null,
      { items: [{ id: "i-nonexistent", date: "2026-01-01" }], accommodations: [] },
    );

    expect(result.success).toBe(false);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  // Fix round 1: the Item's own tripId isn't the only caller-supplied field on
  // this write — an entry may also carry the Stop it is being re-filed onto
  // (ADR 0055). Validating the Item alone still lets a Traveller re-file their
  // own, legitimately-owned Item onto another tenancy's Stop.
  it("refuses a payload whose Item carries a re-file stopId belonging to another Trip", async () => {
    stopFindManyMock
      .mockResolvedValueOnce([{ id: "s1", tripId: "trip-A", forkId: null }]) // rows lookup (resolves tripId)
      .mockResolvedValueOnce([{ id: "stop-foreign", tripId: "trip-B" }]); // stopId ownership check
    // The Item itself is legitimately owned by trip-A...
    itemFindManyMock.mockResolvedValue([{ id: "i-owned", tripId: "trip-A" }]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
      null,
      // ...but the attacker names a stopId that lives on trip-B.
      { items: [{ id: "i-owned", date: "2026-01-01", stopId: "stop-foreign" }], accommodations: [] },
    );

    expect(result.success).toBe(false);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  // Fix round 1, finding 2: Prisma's `in` filter returns one row per DISTINCT
  // id, so counting against the raw (non-deduped) payload length would
  // falsely reject a legitimate restore that happens to name the same id
  // twice — a user-visible failure of Undo.
  it("does not falsely reject a payload naming the same Item id twice", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "trip-A", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "s1" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([{ id: "i1", tripId: "trip-A" }]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: "2026-01-01", departDate: "2026-01-02" }],
      null,
      {
        items: [
          { id: "i1", date: "2026-01-01" },
          { id: "i1", date: "2026-01-01" },
        ],
        accommodations: [],
      },
    );

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalled();
  });

  it("does not falsely reject a payload naming the same Accommodation id twice", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "trip-A", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "s1" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", tripId: "trip-A" }]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: "2026-01-01", departDate: "2026-01-02" }],
      null,
      {
        items: [],
        accommodations: [
          { id: "a1", checkIn: "2026-01-01", checkOut: "2026-01-02" },
          { id: "a1", checkIn: "2026-01-01", checkOut: "2026-01-02" },
        ],
      },
    );

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalled();
  });

  it("does not falsely reject a payload whose Items share the same re-file stopId", async () => {
    stopFindManyMock
      .mockResolvedValueOnce([{ id: "s1", tripId: "trip-A", forkId: null }]) // rows lookup
      .mockResolvedValueOnce([{ id: "munich", tripId: "trip-A" }]); // stopId ownership check: one distinct id
    queryRawMock.mockResolvedValue([{ id: "s1" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([
      { id: "dinner", tripId: "trip-A" },
      { id: "lunch", tripId: "trip-A" },
    ]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: "2026-01-01", departDate: "2026-01-02" }],
      null,
      {
        items: [
          { id: "dinner", date: "2026-01-01", stopId: "munich" },
          { id: "lunch", date: "2026-01-01", stopId: "munich" },
        ],
        accommodations: [],
      },
    );

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// restoreStops payload restore (ADR 0038) — Task 5
// ---------------------------------------------------------------------------

describe("restoreStops payload restore (ADR 0038)", () => {
  it("writes item dates and accommodation check-in/out back verbatim", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "t1", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "s1" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([{ id: "i1", tripId: "t1" }]);
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", tripId: "t1" }]);

    const result = await restoreStops(
      [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: "2026-06-01", departDate: "2026-06-04" }],
      null,
      {
        items: [{ id: "i1", date: "2026-06-02" }],
        accommodations: [{ id: "a1", checkIn: "2026-06-01", checkOut: "2026-06-04" }],
      },
    );

    expect(result.success).toBe(true);
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "i1" }, data: { date: "2026-06-02" } });
    expect(accommodationUpdateMock).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { checkIn: "2026-06-01", checkOut: "2026-06-04" },
    });
  });

  // ADR 0055: undoing a shortened stop must put a re-filed item back on the
  // stop that owned it. On a re-file the date never moved, so restoring the
  // date alone would silently leave the item's Cost on the new stop's Budget
  // line — the Undo would look complete and not be.
  it("restores the owning stop as well as the date when an entry carries one", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "munich", tripId: "t1", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "munich" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([{ id: "dinner", tripId: "t1" }]);

    const result = await restoreStops(
      [{ id: "munich", sortOrder: 0, chapterId: null, arriveDate: "2026-05-05", departDate: "2026-05-10" }],
      null,
      {
        items: [{ id: "dinner", date: "2026-05-10", stopId: "munich" }],
        accommodations: [],
      },
    );

    expect(result.success).toBe(true);
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "dinner" },
      data: { date: "2026-05-10", stopId: "munich" },
    });
  });

  it("is a no-op on items/accommodations when no payload is passed", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "t1", forkId: null }]);
    queryRawMock.mockResolvedValue([{ id: "s1" }]);
    stopUpdateMock.mockResolvedValue({});
    chapterFindManyMock.mockResolvedValue([]);

    const result = await restoreStops([
      { id: "s1", sortOrder: 0, chapterId: null, arriveDate: "2026-06-01", departDate: "2026-06-04" },
    ]);

    expect(result.success).toBe(true);
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(accommodationUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// shiftStopPayloadTx (ADR 0038) — Task 5
// ---------------------------------------------------------------------------

describe("shiftStopPayloadTx", () => {
  it("shifts slotted items by offset and accommodations by the arrive delta, writing both", async () => {
    itemFindManyMock.mockResolvedValue([
      { id: "i1", date: "2026-06-02" }, // offset 1 from old arrive 2026-06-01
    ]);
    accommodationFindManyMock.mockResolvedValue([
      { id: "a1", checkIn: "2026-06-01", checkOut: "2026-06-04" },
    ]);
    itemUpdateMock.mockResolvedValue({});
    accommodationUpdateMock.mockResolvedValue({});

    const tx = {
      stop: { findUnique: stopFindUniqueTxMock, findMany: stopFindManyMock },
      item: { findMany: itemFindManyMock, update: itemUpdateMock },
      accommodation: { findMany: accommodationFindManyMock, update: accommodationUpdateMock },
    } as unknown as Prisma.TransactionClient;

    const result = await shiftStopPayloadTx(
      tx,
      { id: "stop-1", arriveDate: "2026-06-01" },
      "2026-06-10",
      "2026-06-13",
    );

    // Item shifted to preserve its offset from the new arrive date.
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "i1" }, data: { date: "2026-06-11", skipped: false } });
    // Accommodation shifted by the +9 day arrive delta.
    expect(accommodationUpdateMock).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { checkIn: "2026-06-10", checkOut: "2026-06-13" },
    });
    expect(result.items).toEqual([{ id: "i1", date: "2026-06-11", prevDate: "2026-06-02" }]);
    expect(result.accommodations).toEqual([
      {
        id: "a1",
        checkIn: "2026-06-10",
        checkOut: "2026-06-13",
        prevCheckIn: "2026-06-01",
        prevCheckOut: "2026-06-04",
      },
    ]);
  });

  it("queries items/accommodations scoped to the stop", async () => {
    itemFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);

    const tx = {
      stop: { findUnique: stopFindUniqueTxMock, findMany: stopFindManyMock },
      item: { findMany: itemFindManyMock, update: itemUpdateMock },
      accommodation: { findMany: accommodationFindManyMock, update: accommodationUpdateMock },
    } as unknown as Prisma.TransactionClient;

    await shiftStopPayloadTx(tx, { id: "stop-1", arriveDate: "2026-06-01" }, "2026-06-10", "2026-06-13");

    expect(itemFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stopId: "stop-1", date: { not: null } } }),
    );
    expect(accommodationFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stopId: "stop-1" } }),
    );
  });

  // ADR 0055: a stop that SHORTENS (arrive unmoved) hands an item it drops to
  // whichever stop still covers that same calendar day, instead of un-slotting
  // it. The covering stops are read plan-scoped, from the same transaction.
  it("re-files a dropped item onto the stop that still covers its day, plan-scoped", async () => {
    stopFindUniqueTxMock.mockResolvedValue({ tripId: "trip-1", forkId: "fork-9" });
    // Munich shortened to 05-09 (its NEW span), Strasbourg still covers the 10th.
    stopFindManyMock.mockResolvedValue([
      { id: "munich", arriveDate: "2026-05-05", departDate: "2026-05-10" },
      { id: "strasbourg", arriveDate: "2026-05-10", departDate: "2026-05-12" },
    ]);
    itemFindManyMock.mockResolvedValue([{ id: "dinner", date: "2026-05-10", stopId: "munich" }]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemUpdateMock.mockResolvedValue({});

    const tx = {
      stop: { findUnique: stopFindUniqueTxMock, findMany: stopFindManyMock },
      item: { findMany: itemFindManyMock, update: itemUpdateMock },
      accommodation: { findMany: accommodationFindManyMock, update: accommodationUpdateMock },
    } as unknown as Prisma.TransactionClient;

    const result = await shiftStopPayloadTx(
      tx,
      { id: "munich", arriveDate: "2026-05-05" },
      "2026-05-05",
      "2026-05-09",
    );

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tripId: "trip-1", forkId: "fork-9", arriveDate: { not: null } },
      }),
    );
    // The item read must carry stopId — it is the pre-image a re-file's Undo
    // needs, and a re-file leaves no date difference to infer it from.
    expect(itemFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ select: { id: true, date: true, stopId: true } }),
    );
    expect(itemUpdateMock).toHaveBeenCalledWith({
      where: { id: "dinner" },
      data: { date: "2026-05-10", stopId: "strasbourg" },
    });
    expect(result.items).toEqual([
      { id: "dinner", date: "2026-05-10", prevDate: "2026-05-10", stopId: "strasbourg", prevStopId: "munich" },
    ]);
  });

  it("un-slots as before when the stop MOVES, writing no stopId", async () => {
    stopFindUniqueTxMock.mockResolvedValue({ tripId: "trip-1", forkId: null });
    stopFindManyMock.mockResolvedValue([
      { id: "strasbourg", arriveDate: "2026-05-10", departDate: "2026-05-11" },
      { id: "munich", arriveDate: "2026-05-12", departDate: "2026-05-13" },
    ]);
    itemFindManyMock.mockResolvedValue([{ id: "dinner", date: "2026-05-10" }]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemUpdateMock.mockResolvedValue({});

    const tx = {
      stop: { findUnique: stopFindUniqueTxMock, findMany: stopFindManyMock },
      item: { findMany: itemFindManyMock, update: itemUpdateMock },
      accommodation: { findMany: accommodationFindManyMock, update: accommodationUpdateMock },
    } as unknown as Prisma.TransactionClient;

    const result = await shiftStopPayloadTx(
      tx,
      { id: "munich", arriveDate: "2026-05-05" },
      "2026-05-12",
      "2026-05-13",
    );

    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "dinner" }, data: { date: null, skipped: false } });
    expect(result.items).toEqual([{ id: "dinner", date: null, prevDate: "2026-05-10" }]);
  });
});

// ---------------------------------------------------------------------------
// firmUpTrip
// ---------------------------------------------------------------------------

describe("firmUpTrip", () => {
  it("firming up a date-less trip's rough stops clears the rough month (CONTEXT.md)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: null, endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    await firmUpTrip("trip-1", "2026-07-01");

    expect(tripUpdateMock).toHaveBeenCalledWith({
      where: { id: "trip-1" },
      data: expect.objectContaining({ roughMonth: null, startDate: "2026-07-01" }),
    });
  });

  it("fetches stops from the real plan when no forkId is passed (forkId null)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    await firmUpTrip("trip-1");

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: null }),
      }),
    );
  });

  it("fetches stops scoped to the fork when forkId is passed", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "fork-rome", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    await firmUpTrip("trip-1", undefined, "fork-9");

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: "fork-9" }),
      }),
    );
  });

  it("does NOT record activity when forkId is passed (fork is silent)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "fr1", sortOrder: 0, chapterId: null, nights: 2, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Nice", country: "France" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    await firmUpTrip("trip-1", undefined, "fork-9");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES record activity when no forkId is passed (real plan)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rp1", sortOrder: 0, chapterId: null, nights: 2, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Nice", country: "France" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});

    await firmUpTrip("trip-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "UPDATED", entityType: "STOP" }),
    );
  });

  it("updates chapter spans when firming up a fork with chapters", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "s1", sortOrder: 0, chapterId: "ch-a", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    chapterUpdateMock.mockResolvedValue({});

    const result = await firmUpTrip("trip-1", undefined, "fork-9");

    expect(result.success).toBe(true);
    // The chapter update must be called (chapter span recalculation runs
    // regardless of plan), scoped to this trip and plan (ARCH-TEN-5) — never
    // by bare chapter id.
    expect(chapterUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ch-a", tripId: "trip-1", forkId: "fork-9" } }),
    );
  });

  // Task 3 (batch-2): the Chapter write used to go by bare `{ id: span.id }`
  // — any Chapter id, from any trip or plan, would be accepted. Scoped the
  // same way firmUpSegment already is.
  it("firmUpTrip updates Chapter spans scoped to this trip and plan", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "s1", sortOrder: 0, chapterId: "ch-1", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    chapterUpdateMock.mockResolvedValue({});

    await firmUpTrip("trip-1");

    expect(chapterUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ch-1", tripId: "trip-1", forkId: null } }),
    );
  });

  // Task 9 (ADR 0038): firmUpTrip's write loop only ever writes dates for
  // stops that were rough at fetch time (planTripFirmUp filters results to
  // roughIds) — a rough stop has no prior arrive date to offset from, so no
  // payload shift should occur even if stray items/accommodation rows exist.
  it("dating a previously-rough stop performs NO item/accommodation updates", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    itemFindManyMock.mockResolvedValue([{ id: "item-1", date: "2026-07-01" }]);
    accommodationFindManyMock.mockResolvedValue([{ id: "acc-1", checkIn: "2026-07-01", checkOut: "2026-07-03" }]);

    const result = await firmUpTrip("trip-1");

    expect(result.success).toBe(true);
    expect(itemFindManyMock).not.toHaveBeenCalled();
    expect(accommodationFindManyMock).not.toHaveBeenCalled();
    expect(itemUpdateMock).not.toHaveBeenCalled();
    expect(accommodationUpdateMock).not.toHaveBeenCalled();
  });

  // Task 9 (ADR 0038): "a Stop's payload rides with it" must hold for EVERY
  // loop that writes a stop's flowed dates, including firmUpTrip's — not just
  // applyStopDates/reflowSpanTx. Today's flowDates treats any already-dated
  // stop as an immovable boundary (it always echoes the same dates back), so
  // this specific combination — an already-scheduled stop coming back from
  // the planner with DIFFERENT dates — cannot occur through firmUpTrip's real
  // wiring. We drive it here by overriding planTripFirmUp for one call (the
  // pure planner is tested in isolation in lib/firm-up.test.ts; this file's
  // job is "just verify wiring", per the header comment above) so the new
  // guard in the write loop is exercised directly: it must detect the prior
  // arrive date, shift the stop's slotted item/accommodation by the same
  // offset, and leave the still-rough sibling stop untouched.
  it("shifts a re-dated stop's slotted items/accommodation when its previous arrive date was non-null", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "paris", sortOrder: 0, chapterId: null, nights: 2, pinned: false, arriveDate: "2026-07-01", departDate: "2026-07-03", timezone: "Europe/Paris", name: "Paris", country: "France" },
      { id: "rome", sortOrder: 1, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    vi.mocked(planTripFirmUp).mockReturnValueOnce({
      results: [
        { id: "paris", arriveDate: "2026-07-05", departDate: "2026-07-07" },
        { id: "rome", arriveDate: "2026-07-07", departDate: "2026-07-10" },
      ],
      conflicts: [],
    });
    itemFindManyMock.mockResolvedValueOnce([{ id: "item-1", date: "2026-07-01" }]).mockResolvedValue([]);
    accommodationFindManyMock
      .mockResolvedValueOnce([{ id: "acc-1", checkIn: "2026-07-01", checkOut: "2026-07-03" }])
      .mockResolvedValue([]);

    const result = await firmUpTrip("trip-1");

    expect(result.success).toBe(true);
    // Paris moved 4 days later (07-01 -> 07-05); its item keeps its day-0 offset.
    expect(itemUpdateMock).toHaveBeenCalledWith({ where: { id: "item-1" }, data: { date: "2026-07-05", skipped: false } });
    expect(accommodationUpdateMock).toHaveBeenCalledWith({
      where: { id: "acc-1" },
      data: { checkIn: "2026-07-05", checkOut: "2026-07-07" },
    });
    // Rome was rough (no prior arrive) — its date-write must NOT trigger a payload lookup.
    expect(itemFindManyMock).toHaveBeenCalledTimes(1);
    expect(accommodationFindManyMock).toHaveBeenCalledTimes(1);
  });

  it("a Fork's firm-up writes nothing to the Trip window — not even a first start date (F4)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: null, endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: null, nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});

    await firmUpTrip("trip-1", "2026-07-01", "fork-9");

    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(growTripEndTxMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// firmUpSegment (fork-scoping)
// ---------------------------------------------------------------------------

describe("firmUpSegment fork-scoping", () => {
  it("fetches stops scoped to the fork when forkId is in args", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "fr", sortOrder: 0, chapterId: "ch-it", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    chapterFindUniqueMock.mockResolvedValue({ name: "Italy", startDate: null, endDate: null });
    chapterUpdateMock.mockResolvedValue({});

    await firmUpSegment({ tripId: "trip-1", chapterId: "ch-it", forkId: "fork-9" });

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: "fork-9" }),
      }),
    );
  });

  it("does NOT record activity when forkId is set in args (fork is silent)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "fr2", sortOrder: 0, chapterId: "ch-it", nights: 2, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Venice", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    chapterFindUniqueMock.mockResolvedValue({ name: "Italy", startDate: null, endDate: null });
    chapterUpdateMock.mockResolvedValue({});

    await firmUpSegment({ tripId: "trip-1", chapterId: "ch-it", forkId: "fork-9" });

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES record activity when no forkId in args (real plan, chapter)", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rp2", sortOrder: 0, chapterId: "ch-it", nights: 2, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Venice", country: "Italy" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    chapterFindUniqueMock.mockResolvedValue({ name: "Italy", startDate: null, endDate: null });
    chapterUpdateMock.mockResolvedValue({});

    await firmUpSegment({ tripId: "trip-1", chapterId: "ch-it" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "UPDATED", entityType: "CHAPTER" }),
    );
  });
});

// ---------------------------------------------------------------------------
// fork-silent: activity must NOT fire for fork-scoped mutations
// ---------------------------------------------------------------------------

describe("fork-silent: createStop in a fork does NOT record activity", () => {
  it("does not call recordActivity when forkId is set (fork-scoped create)", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "fs-1", name: "Bern" });

    await createStop("trip-1", { mode: "rough" as const, name: "Bern", nights: 2 }, "fork-x");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when forkId is null (real-plan create)", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "rp-1", name: "Paris" });

    await createStop("trip-1", { mode: "rough" as const, name: "Paris", nights: 2 });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "STOP" }),
    );
  });
});

describe("fork-silent: updateStop in a fork does NOT record activity", () => {
  it("does not call recordActivity when stop.forkId is non-null (fork-scoped update)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false, forkId: "fork-x" }) // requireStopAccess
      .mockResolvedValueOnce({ id: "s1", name: "Old", country: null, nights: 2, arriveDate: null, departDate: null }); // before snapshot
    stopUpdateMock.mockResolvedValue({ id: "s1", name: "New", country: null });

    await updateStop("s1", { mode: "rough" as const, name: "New", nights: 2 });

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when stop.forkId is null (real-plan update)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s2", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false, forkId: null }) // requireStopAccess
      .mockResolvedValueOnce({ id: "s2", name: "Old", country: null, nights: 2, arriveDate: null, departDate: null }); // before snapshot
    stopUpdateMock.mockResolvedValue({ id: "s2", name: "New", country: null });

    await updateStop("s2", { mode: "rough" as const, name: "New", nights: 2 });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "UPDATED", entityType: "STOP" }),
    );
  });
});

describe("fork-silent: deleteStop in a fork does NOT record activity", () => {
  it("does not call recordActivity when stop.forkId is non-null (fork-scoped delete)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s3", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: "fork-x" }) // requireStopAccess
      .mockResolvedValueOnce({ name: "Rome" }); // label fetch
    stopDeleteMock.mockResolvedValue({});

    await deleteStop("s3");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when stop.forkId is null (real-plan delete)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s4", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null }) // requireStopAccess
      .mockResolvedValueOnce({ name: "Rome" }); // label fetch
    stopDeleteMock.mockResolvedValue({});

    await deleteStop("s4");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "STOP" }),
    );
  });
});

// ---------------------------------------------------------------------------
// Task 11: recomputeChapterSpans helper (self-healing chapter date-bands)
// ---------------------------------------------------------------------------

describe("recomputeChapterSpans: direct helper invocation", () => {
  it("sets chapter startDate/endDate to span its dated stops", async () => {
    // Two stops in chapter "ch-1"; one dated stop spans 2026-07-10 → 2026-07-15.
    chapterFindManyMock.mockResolvedValue([{ id: "ch-1" }]);
    stopFindManyMock.mockResolvedValue([
      { id: "s1", chapterId: "ch-1", arriveDate: "2026-07-10", departDate: "2026-07-15" },
      { id: "s2", chapterId: "ch-1", arriveDate: null, departDate: null },
    ]);
    chapterUpdateMock.mockResolvedValue({});

    const fakeTx = {
      chapter: { findMany: chapterFindManyMock, update: chapterUpdateMock },
      stop: { findMany: stopFindManyMock },
    };
    await recomputeChapterSpans(fakeTx as never, "trip-1", null);

    expect(chapterUpdateMock).toHaveBeenCalledWith({
      where: { id: "ch-1" },
      data: { startDate: "2026-07-10", endDate: "2026-07-15" },
    });
  });

  it("clears chapter dates to null when it has no dated stops", async () => {
    chapterFindManyMock.mockResolvedValue([{ id: "ch-1" }]);
    stopFindManyMock.mockResolvedValue([
      { id: "s1", chapterId: "ch-1", arriveDate: null, departDate: null },
    ]);
    chapterUpdateMock.mockResolvedValue({});

    const fakeTx = {
      chapter: { findMany: chapterFindManyMock, update: chapterUpdateMock },
      stop: { findMany: stopFindManyMock },
    };
    await recomputeChapterSpans(fakeTx as never, "trip-1", null);

    expect(chapterUpdateMock).toHaveBeenCalledWith({
      where: { id: "ch-1" },
      data: { startDate: null, endDate: null },
    });
  });

  it("spans the MIN arriveDate and MAX departDate across multiple dated stops", async () => {
    chapterFindManyMock.mockResolvedValue([{ id: "ch-1" }]);
    stopFindManyMock.mockResolvedValue([
      { id: "s1", chapterId: "ch-1", arriveDate: "2026-07-12", departDate: "2026-07-15" },
      { id: "s2", chapterId: "ch-1", arriveDate: "2026-07-08", departDate: "2026-07-12" },
    ]);
    chapterUpdateMock.mockResolvedValue({});

    const fakeTx = {
      chapter: { findMany: chapterFindManyMock, update: chapterUpdateMock },
      stop: { findMany: stopFindManyMock },
    };
    await recomputeChapterSpans(fakeTx as never, "trip-1", null);

    expect(chapterUpdateMock).toHaveBeenCalledWith({
      where: { id: "ch-1" },
      data: { startDate: "2026-07-08", endDate: "2026-07-15" },
    });
  });
});

describe("recomputeChapterSpans: adjacent Chapters share the seam day", () => {
  const stops = [
    { id: "a1", chapterId: null, arriveDate: "2026-12-07", departDate: "2026-12-09" },
    { id: "a2", chapterId: null, arriveDate: "2026-12-09", departDate: "2026-12-11" },
    { id: "b1", chapterId: null, arriveDate: "2026-12-11", departDate: "2026-12-13" },
    { id: "b2", chapterId: "chB", arriveDate: "2026-12-13", departDate: "2026-12-15" },
  ];
  const bands = [
    { id: "chA", startDate: "2026-12-07", endDate: "2026-12-11" },
    { id: "chB", startDate: "2026-12-11", endDate: "2026-12-15" },
  ];
  const run = async () => {
    chapterFindManyMock.mockResolvedValue(bands);
    stopFindManyMock.mockResolvedValue(stops);
    chapterUpdateMock.mockResolvedValue({});
    const fakeTx = {
      chapter: { findMany: chapterFindManyMock, update: chapterUpdateMock },
      stop: { findMany: stopFindManyMock },
    };
    await recomputeChapterSpans(fakeTx as never, "trip-1", null);
  };

  it("keeps A ending on the seam day and counts the seam-arrival Stop toward B", async () => {
    await run();
    expect(chapterUpdateMock).toHaveBeenCalledWith({ where: { id: "chA" }, data: { startDate: "2026-12-07", endDate: "2026-12-11" } });
    expect(chapterUpdateMock).toHaveBeenCalledWith({ where: { id: "chB" }, data: { startDate: "2026-12-11", endDate: "2026-12-15" } });
  });

  it("is stable when run again on its own result", async () => {
    await run();
    const first = chapterUpdateMock.mock.calls.map((c) => c[0]);
    chapterUpdateMock.mockClear();
    bands[0] = { id: "chA", ...first.find((c) => c.where.id === "chA").data };
    bands[1] = { id: "chB", ...first.find((c) => c.where.id === "chB").data };
    await run();
    expect(chapterUpdateMock.mock.calls.map((c) => c[0])).toEqual(first);
  });
});

describe("Task 11: updateStop (scheduled path) recomputes chapter band atomically", () => {
  it("calls recomputeChapterSpans (chapter.update via tx) when dates change", async () => {
    // Stop belongs to chapter "ch-it"; trip is "trip-1".
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false, forkId: null }) // requireStopAccess
      .mockResolvedValueOnce({ id: "s1", name: "Rome", country: "Italy", arriveDate: null, departDate: null }); // before snapshot
    stopUpdateMock.mockResolvedValue({ id: "s1", name: "Rome", country: "Italy", arriveDate: "2026-07-10", departDate: "2026-07-13" });
    stopFindManyMock.mockResolvedValue([]); // no following stops
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: "2026-07-20" });
    tripUpdateMock.mockResolvedValue({});

    // Provide chapter findMany / update via the mock chain.
    // transactionMock forwards chapter ops to chapterFindManyMock / chapterUpdateMock.
    chapterFindManyMock.mockResolvedValue([{ id: "ch-it" }]);
    // tx.stop.findMany is called once inside recomputeChapterSpans (no ripple path in updateStop).
    stopFindManyMock.mockResolvedValue([
      { id: "s1", chapterId: "ch-it", arriveDate: "2026-07-10", departDate: "2026-07-13" },
    ]);

    await updateStop("s1", {
      mode: "scheduled",
      name: "Rome",
      country: "Italy",
      timezone: "Europe/Rome",
      arriveDate: "2026-07-10",
      departDate: "2026-07-13",
    });

    expect(chapterUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ startDate: "2026-07-10", endDate: "2026-07-13" }) }),
    );
  });
});

describe("Task 11: makeStopRough clears chapter band when it is the last dated stop", () => {
  it("sets chapter startDate/endDate to null when the last dated chapterId member is made rough", async () => {
    // Stop "s1" is in chapter "ch-1"; it is the only dated stop for that chapter.
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-10", departDate: "2026-07-13", nights: null, pinned: false, forkId: null }) // requireStopAccess
      .mockResolvedValueOnce({ name: "Rome", arriveDate: "2026-07-10", departDate: "2026-07-13", pinned: false, nights: null }); // before snapshot
    stopUpdateMock.mockResolvedValue({});

    // After clearing, no dated members remain for chapter "ch-1".
    chapterFindManyMock.mockResolvedValue([{ id: "ch-1" }]);
    stopFindManyMock.mockResolvedValue([
      { id: "s1", chapterId: "ch-1", arriveDate: null, departDate: null }, // now rough
    ]);
    chapterUpdateMock.mockResolvedValue({});

    await makeStopRough("s1");

    expect(chapterUpdateMock).toHaveBeenCalledWith({
      where: { id: "ch-1" },
      data: { startDate: null, endDate: null },
    });
  });
});

// ---------------------------------------------------------------------------
// Fix round 1: chapterSpan pure helper
// ---------------------------------------------------------------------------

describe("chapterSpan", () => {
  it("returns nulls for an empty array", () => {
    expect(chapterSpan([])).toEqual({ startDate: null, endDate: null });
  });

  it("returns nulls when no stop has both dates", () => {
    expect(
      chapterSpan([
        { arriveDate: "2026-07-01", departDate: null },
        { arriveDate: null, departDate: "2026-07-05" },
        { arriveDate: null, departDate: null },
      ]),
    ).toEqual({ startDate: null, endDate: null });
  });

  it("returns the single stop's dates when only one qualifies", () => {
    expect(
      chapterSpan([
        { arriveDate: null, departDate: null },
        { arriveDate: "2026-07-03", departDate: "2026-07-06" },
      ]),
    ).toEqual({ startDate: "2026-07-03", endDate: "2026-07-06" });
  });

  it("computes min arriveDate and max departDate over unordered stops", () => {
    expect(
      chapterSpan([
        { arriveDate: "2026-07-10", departDate: "2026-07-13" },
        { arriveDate: "2026-07-05", departDate: "2026-07-20" },
        { arriveDate: "2026-07-08", departDate: "2026-07-15" },
      ]),
    ).toEqual({ startDate: "2026-07-05", endDate: "2026-07-20" });
  });

  it("ignores stops that are missing arriveDate or departDate", () => {
    expect(
      chapterSpan([
        { arriveDate: "2026-07-01", departDate: null },      // missing departDate — ignored
        { arriveDate: "2026-07-03", departDate: "2026-07-08" }, // valid
        { arriveDate: null, departDate: "2026-07-15" },      // missing arriveDate — ignored
      ]),
    ).toEqual({ startDate: "2026-07-03", endDate: "2026-07-08" });
  });
});

// ---------------------------------------------------------------------------
// Task 9 (superseded by ADR 0038): reorderStops date reflow. These tests
// originally encoded the whole-plan repack (flowDates from trip.startDate);
// converted to span semantics (Task 7) — only the window between the old and
// new chronological positions of the moved stop(s) is re-dated.
// ---------------------------------------------------------------------------

describe("Task 9: reorderStops — reflows dates for scheduled stops and returns changed[]", () => {
  it("returns changed[] with reflowed dates and persists them when a scheduled stop is reordered", async () => {
    // Two scheduled stops: A arrives 2026-07-01, departs 2026-07-04 (3n); B arrives 2026-07-04, departs 2026-07-06 (2n).
    // New order: B before A — the whole (2-stop) plan is the affected span.
    // ADR 0038: flows from the window's own original start (A's old arrive,
    // 2026-07-01) — trip.startDate is never read.
    //   B: arrive 2026-07-01, depart 2026-07-03 (changed)
    //   A: arrive 2026-07-03, depart 2026-07-06 (changed)
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([
      { id: "a", tripId: "t1", arriveDate: "2026-07-01" },
      { id: "b", tripId: "t1", arriveDate: "2026-07-04" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    // tx.stop.findMany for reflow — returns stops in the NEW arrangement
    // (sortOrder just written), OLD dates still in place.
    stopFindManyMock.mockResolvedValue([
      { id: "b", arriveDate: "2026-07-04", departDate: "2026-07-06", pinned: false, sortOrder: 0 },
      { id: "a", arriveDate: "2026-07-01", departDate: "2026-07-04", pinned: false, sortOrder: 1 },
    ]);
    // chapter findMany for recomputeChapterSpans → no chapters
    chapterFindManyMock.mockResolvedValue([]);

    const result = await reorderStops(
      "t1",
      [
        { id: "b", chapterId: null },
        { id: "a", chapterId: null },
      ],
      null,
      ["b"],
    );

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.changed).toBeDefined();
      expect(result.changed!.length).toBeGreaterThan(0);
      // B should be reflowed to arrive 2026-07-01
      const bChanged = result.changed!.find((c) => c.id === "b");
      expect(bChanged).toBeDefined();
      expect(bChanged!.arriveDate).toBe("2026-07-01");
      expect(bChanged!.departDate).toBe("2026-07-03");
      // A should be reflowed to arrive 2026-07-03
      const aChanged = result.changed!.find((c) => c.id === "a");
      expect(aChanged).toBeDefined();
      expect(aChanged!.arriveDate).toBe("2026-07-03");
      expect(aChanged!.departDate).toBe("2026-07-06");
    }
    // Persists the reflowed dates
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "b" }, data: { arriveDate: "2026-07-01", departDate: "2026-07-03" } });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "a" }, data: { arriveDate: "2026-07-03", departDate: "2026-07-06" } });
    // ADR 0038: no anchor pre-read — trip.startDate is never consulted.
    expect(tripFindUniqueMock).not.toHaveBeenCalled();
  });

  it("does not persist dates for unchanged stops and they are NOT in changed[]", async () => {
    // Only one scheduled stop: reorder is a no-op — no span exists at all.
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([
      { id: "a", tripId: "t1", arriveDate: "2026-07-01" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    stopFindManyMock.mockResolvedValue([
      { id: "a", arriveDate: "2026-07-01", departDate: "2026-07-04", pinned: false, sortOrder: 0 },
    ]);
    chapterFindManyMock.mockResolvedValue([]);

    const result = await reorderStops("t1", [{ id: "a", chapterId: null }]);

    expect(result.success).toBe(true);
    if (result.success) {
      // Stop "a" dates are unchanged → not in changed[]
      expect(result.changed).toBeDefined();
      expect(result.changed!.some((c) => c.id === "a")).toBe(false);
    }
    // No date update calls — only sortOrder update
    const dateUpdateCalls = stopUpdateMock.mock.calls.filter(
      (c) => c[0].data.arriveDate !== undefined || c[0].data.departDate !== undefined,
    );
    expect(dateUpdateCalls).toHaveLength(0);
  });

  it("pinned stops are NOT in changed[] and their dates are not overwritten", async () => {
    // Two scheduled stops, chronologically F(07-01..07-05) then P(pinned, 07-05..07-08).
    // Drag swaps them to P first, F second — both are in the affected span.
    // ADR 0038: P stays fixed at its own dates (pinned); F is re-dated to
    // follow immediately after P (same-day handoff, no lead-in for the mover).
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([
      { id: "p", tripId: "t1", arriveDate: "2026-07-05" },
      { id: "f", tripId: "t1", arriveDate: "2026-07-01" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    stopFindManyMock.mockResolvedValue([
      { id: "p", arriveDate: "2026-07-05", departDate: "2026-07-08", pinned: true,  sortOrder: 0 },
      { id: "f", arriveDate: "2026-07-01", departDate: "2026-07-05", pinned: false, sortOrder: 1 },
    ]);
    chapterFindManyMock.mockResolvedValue([]);

    const result = await reorderStops(
      "t1",
      [
        { id: "p", chapterId: null },
        { id: "f", chapterId: null },
      ],
      null,
      ["p"],
    );

    expect(result.success).toBe(true);
    if (result.success) {
      // Pinned stop must NOT appear in changed[]
      expect(result.changed!.some((c) => c.id === "p")).toBe(false);
      // F follows P: arrives when P departs (07-08), keeps its 4-night duration.
      const fChanged = result.changed!.find((c) => c.id === "f");
      expect(fChanged).toEqual({ id: "f", arriveDate: "2026-07-08", departDate: "2026-07-12" });
    }
    // Pinned stop's dates must NOT be overwritten
    expect(stopUpdateMock).not.toHaveBeenCalledWith({ where: { id: "p" }, data: expect.objectContaining({ arriveDate: expect.anything() }) });
  });

  it("returns conflicts[] when a pin can't fit after flexible stops overrun it", async () => {
    // Chronologically: pin (pinned, 07-02..07-05) then big (flexible, 5n, 07-05..07-10, no gap).
    // Drag moves big BEFORE the pin — the span [pin, big] is affected. big
    // flows from the window's original start (07-02) and, needing 5 nights,
    // overruns the pin's fixed 07-02 arrival → conflict; pin stays fixed.
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([
      { id: "big", tripId: "t1", arriveDate: "2026-07-05" },
      { id: "pin", tripId: "t1", arriveDate: "2026-07-02" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    stopFindManyMock.mockResolvedValue([
      // New arrangement: big first (sortOrder 0), pin second — OLD dates still in place.
      { id: "big", arriveDate: "2026-07-05", departDate: "2026-07-10", pinned: false, sortOrder: 0 },
      { id: "pin", arriveDate: "2026-07-02", departDate: "2026-07-05", pinned: true, sortOrder: 1 },
    ]);
    chapterFindManyMock.mockResolvedValue([]);

    const result = await reorderStops(
      "t1",
      [
        { id: "big", chapterId: null },
        { id: "pin", chapterId: null },
      ],
      null,
      ["big"],
    );

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.conflicts).toBeDefined();
      expect(result.conflicts!.length).toBeGreaterThan(0);
    }
    // Pin's dates must NOT be overwritten — the pin stays fixed even under conflict.
    expect(stopUpdateMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "pin" }, data: expect.objectContaining({ arriveDate: expect.anything() }) }),
    );
  });

  it("never reads trip.startDate — the span flows from the window's own original start (ADR 0038)", async () => {
    // Chronologically: y(07-03..07-05) then x(07-05..07-08, no gap). Drag swaps
    // them to x first, y second. trip.findUnique is stubbed with a wildly
    // different date to prove it's never consulted: the reflow must originate
    // from y's OLD arrive date (2026-07-03), not this bogus "anchor".
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([
      { id: "x", tripId: "t1", arriveDate: "2026-07-05" },
      { id: "y", tripId: "t1", arriveDate: "2026-07-03" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ startDate: "2099-01-01" });
    stopFindManyMock.mockResolvedValue([
      { id: "x", arriveDate: "2026-07-05", departDate: "2026-07-08", pinned: false, sortOrder: 0 },
      { id: "y", arriveDate: "2026-07-03", departDate: "2026-07-05", pinned: false, sortOrder: 1 },
    ]);
    chapterFindManyMock.mockResolvedValue([]);

    const result = await reorderStops(
      "t1",
      [
        { id: "x", chapterId: null },
        { id: "y", chapterId: null },
      ],
      null,
      ["x"],
    );

    expect(result.success).toBe(true);
    if (result.success) {
      const xChanged = result.changed?.find((c) => c.id === "x");
      expect(xChanged?.arriveDate).toBe("2026-07-03");
    }
    expect(tripFindUniqueMock).not.toHaveBeenCalled();
  });

  it("calls recomputeChapterSpans after persisting reflowed dates", async () => {
    chapterFindManyMock.mockResolvedValue([{ id: "ch1" }]);
    queryRawMock.mockResolvedValue([
      { id: "s", tripId: "t1", arriveDate: "2026-07-01" },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01" });
    stopFindManyMock.mockResolvedValue([
      { id: "s", chapterId: "ch1", arriveDate: "2026-07-01", departDate: "2026-07-04", nights: null, pinned: false, sortOrder: 0 },
    ]);

    await reorderStops("t1", [{ id: "s", chapterId: "ch1" }]);

    // recomputeChapterSpans calls tx.chapter.findMany then tx.chapter.update
    expect(chapterFindManyMock).toHaveBeenCalled();
    expect(chapterUpdateMock).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// deleteStop: cascade accommodation side-data cleanup
// ---------------------------------------------------------------------------

describe("deleteStop: cleans up its own and cascade-deleted accommodations' side-data", () => {
  it("cleans up the stop's own attachments/notes inside the transaction", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "Tokyo" });
    stopDeleteMock.mockResolvedValue({});
    accommodationFindManyMock.mockResolvedValue([]);

    await deleteStop("stop-1");

    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1", targetType: "STOP", targetId: "stop-1" } });
    expect(noteDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1", targetType: "STOP", targetId: "stop-1" } });
  });

  it("cleans up attachments/notes for each cascade-deleted accommodation", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-2", tripId: "trip-2", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "Paris" });
    stopDeleteMock.mockResolvedValue({});
    accommodationFindManyMock.mockResolvedValue([
      { id: "acc-a", name: "Acc A" },
      { id: "acc-b", name: "Acc B" },
    ]);

    await deleteStop("stop-2");

    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-2", targetType: "STOP", targetId: "stop-2" } });
    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-2", targetType: "ACCOMMODATION", targetId: "acc-a" } });
    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-2", targetType: "ACCOMMODATION", targetId: "acc-b" } });
    expect(attachmentDeleteManyMock).toHaveBeenCalledTimes(3);
  });

  it("queries accommodations by stopId (selecting id and name) before deleting the stop", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-3", tripId: "trip-3", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "Rome" });
    stopDeleteMock.mockResolvedValue({});
    accommodationFindManyMock.mockResolvedValue([{ id: "acc-c", name: "Acc C" }]);

    await deleteStop("stop-3");

    expect(accommodationFindManyMock).toHaveBeenCalledWith({
      where: { stopId: "stop-3" },
      select: { id: true, name: true },
    });
    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-3", targetType: "ACCOMMODATION", targetId: "acc-c" } });
  });

  it("does not clean up ACCOMMODATION side-data when the stop has none", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-4", tripId: "trip-4", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "Berlin" });
    stopDeleteMock.mockResolvedValue({});
    accommodationFindManyMock.mockResolvedValue([]);

    await deleteStop("stop-4");

    expect(attachmentDeleteManyMock).toHaveBeenCalledTimes(1); // only the STOP itself
    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-4", targetType: "STOP", targetId: "stop-4" } });
  });
});

// ADR 0069 / spec 2026-10-06-typeahead-photon §C.
describe("firmUpSegment: only unlocated Stops are looked up", () => {
  const row = (id: string, sortOrder: number, located: boolean) => ({
    id, sortOrder, chapterId: null, nights: 2, pinned: false, arriveDate: null, departDate: null,
    timezone: null, name: `Stop ${id}`, country: "Italy",
    lat: located ? 41.9 : null, lng: located ? 12.5 : null,
  });

  beforeEach(() => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopUpdateMock.mockResolvedValue({});
    tripUpdateMock.mockResolvedValue({});
    geocodePlaceDetailedMock.mockResolvedValue(null);
  });

  it("selects lat/lng so it can tell a located Stop", async () => {
    stopFindManyMock.mockResolvedValue([row("a", 0, true)]);
    await firmUpSegment({ tripId: "trip-1" });
    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.objectContaining({ lat: true, lng: true }) }),
    );
  });

  it("makes zero geocode calls when every Stop is located, writing only dates and timezone", async () => {
    stopFindManyMock.mockResolvedValue([row("a", 0, true), row("b", 1, true)]);
    await firmUpSegment({ tripId: "trip-1" });
    expect(geocodePlaceDetailedMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).toHaveBeenCalledTimes(2);
    for (const [arg] of stopUpdateMock.mock.calls) {
      expect(Object.keys(arg.data).sort()).toEqual(["arriveDate", "departDate", "timezone"]);
    }
  });

  it("makes two geocode calls for two unlocated Stops and stores each place ID", async () => {
    stopFindManyMock.mockResolvedValue([row("a", 0, false), row("b", 1, false)]);
    geocodePlaceDetailedMock.mockResolvedValue({ lat: 41.9, lng: 12.5, countryCode: "it", placeId: "found-id" });
    await firmUpSegment({ tripId: "trip-1" });
    expect(geocodePlaceDetailedMock).toHaveBeenCalledTimes(2);
    for (const [arg] of stopUpdateMock.mock.calls) expect(arg.data).toMatchObject({ lat: 41.9, placeId: "found-id" });
  });
});

// ---------------------------------------------------------------------------
// Surprise (CONTEXT.md): the write guard on requireStopAccess
// ---------------------------------------------------------------------------

describe("Surprise write guard", () => {
  it("refuses a surprised viewer before the write", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "t1", sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false, forkId: null });
    requireOutsideSurpriseMock.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(setStopNotes("s1", "peek")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { stopId: "s1" });
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("passes the Surprise root to the Activity record on delete (a Surprise Stop's own delete is unstamped)", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null }) // requireStopAccess
      .mockResolvedValueOnce({ name: "Paris" }); // doomed label
    stopDeleteMock.mockResolvedValue({});
    requireOutsideSurpriseMock.mockResolvedValue({ type: "STOP", id: "stop-1" });

    await deleteStop("stop-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "STOP", entityId: "stop-1", surpriseOf: null }),
    );
  });

  it("a Surprise Stop's delete takes the Reminders on the Stop itself, not its Items'; an ordinary Stop's does not", async () => {
    const row = { id: "stop-1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: null };
    stopFindUniqueMock.mockResolvedValueOnce(row).mockResolvedValueOnce({ name: "Paris", surprisePlannerId: "user-2", surpriseForIds: '["user-1"]' });
    stopDeleteMock.mockResolvedValue({});
    requireOutsideSurpriseMock.mockResolvedValue({ type: "STOP", id: "stop-1" });
    await deleteStop("stop-1");
    expect(reminderDeleteManyMock).toHaveBeenCalledWith({ where: { stopId: "stop-1" } });
    expect(itemUpdateManyMock).toHaveBeenCalledWith({
      where: { stopId: "stop-1", surprisePlannerId: null },
      data: { surprisePlannerId: "user-2", surpriseForIds: '["user-1"]', surpriseRevealedAt: null },
    });
    expect(itemUpdateManyMock.mock.invocationCallOrder[0]).toBeLessThan(stopDeleteMock.mock.invocationCallOrder[0]);

    reminderDeleteManyMock.mockClear();
    itemUpdateManyMock.mockClear();
    stopFindUniqueMock.mockResolvedValueOnce(row).mockResolvedValueOnce({ name: "Paris" });
    requireOutsideSurpriseMock.mockResolvedValue(null);
    await deleteStop("stop-1");
    expect(reminderDeleteManyMock).not.toHaveBeenCalled();
    expect(itemUpdateManyMock).not.toHaveBeenCalled();
  });

  it("restoreStops refuses re-filing an Item onto a Stop the caller is surprised by (nothing written)", async () => {
    stopFindManyMock
      .mockResolvedValueOnce([{ id: "s1", tripId: "trip-A", forkId: null }]) // rows lookup
      .mockResolvedValueOnce([{ id: "stop-secret", tripId: "trip-A" }]); // stopId ownership check
    itemFindManyMock.mockResolvedValue([{ id: "i1", tripId: "trip-A" }]);
    requireOutsideSurpriseMock.mockImplementation(async (_v: string, ref: { stopId?: string }) => {
      if (ref.stopId === "stop-secret") throw new Error("NEXT_NOT_FOUND");
      return null;
    });

    await expect(
      restoreStops(
        [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
        null,
        { items: [{ id: "i1", date: "2026-01-01", stopId: "stop-secret" }], accommodations: [] },
      ),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { stopId: "stop-secret" });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("restoreStops refuses restoring a Stop the caller is surprised by, so Undo cannot re-date it into a reveal (nothing written)", async () => {
    stopFindManyMock.mockResolvedValueOnce([
      { id: "s1", tripId: "trip-A", forkId: null },
      { id: "s-secret", tripId: "trip-A", forkId: null },
    ]);
    requireOutsideSurpriseMock.mockImplementation(async (_v: string, ref: { stopId?: string }) => {
      if (ref.stopId === "s-secret") throw new Error("NEXT_NOT_FOUND");
      return null;
    });

    await expect(
      restoreStops([
        { id: "s1", sortOrder: 0, chapterId: null, arriveDate: "2026-01-01", departDate: "2026-01-02" },
        { id: "s-secret", sortOrder: 1, chapterId: null, arriveDate: "2026-01-02", departDate: "2026-01-03" },
      ]),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { stopId: "s-secret" });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("restoreStops refuses restoring the date of an Item the caller is surprised by (nothing written)", async () => {
    stopFindManyMock.mockResolvedValueOnce([{ id: "s1", tripId: "trip-A", forkId: null }]);
    itemFindManyMock.mockResolvedValue([{ id: "i-secret", tripId: "trip-A" }]);
    requireOutsideSurpriseMock.mockImplementation(async (_v: string, ref: { itemId?: string }) => {
      if (ref.itemId === "i-secret") throw new Error("NEXT_NOT_FOUND");
      return null;
    });

    await expect(
      restoreStops(
        [{ id: "s1", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }],
        null,
        { items: [{ id: "i-secret", date: "2026-01-01" }], accommodations: [] },
      ),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { itemId: "i-secret" });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(itemUpdateMock).not.toHaveBeenCalled();
  });

  it("setStopDates on a plain Stop still runs when another Stop is a Surprise for the caller", async () => {
    // Only s9 is a Surprise the caller is surprised by; s1 is plain.
    requireOutsideSurpriseMock.mockImplementation(async (_viewer: string, ref: { stopId?: string }) => {
      if (ref.stopId === "s9") throw new Error("NEXT_NOT_FOUND");
      return null;
    });
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "S1", country: null, arriveDate: "2026-06-01", departDate: "2026-06-03", nights: null });
    stopFindManyMock.mockResolvedValue([
      { id: "s9", name: "Secret", arriveDate: "2026-06-20", departDate: "2026-06-22", sortOrder: 1, pinned: false },
    ]);
    stopUpdateMock.mockResolvedValue({});
    tripFindUniqueMock.mockResolvedValue({ endDate: "2026-06-22" });
    tripUpdateMock.mockResolvedValue({});

    const result = await setStopDates("s1", { arriveDate: "2026-06-01", departDate: "2026-06-04" });

    expect(result.success).toBe(true);
    expect(requireOutsideSurpriseMock).toHaveBeenCalledWith("user-1", { stopId: "s1" });
    expect(stopUpdateMock).toHaveBeenCalledWith({ where: { id: "s1" }, data: { arriveDate: "2026-06-01", departDate: "2026-06-04" } });
  });
});

describe("lone Stop rule (ADR 0073)", () => {
  beforeEach(() => {
    vi.mocked(scheduleLoneStopTx).mockResolvedValue(false);
  });

  it("createStop (append path) runs the lone-Stop fill for that plan", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1", name: "Cairns" });

    await createStop("trip-1", { mode: "rough", name: "Cairns", nights: 1 });

    expect(scheduleLoneStopTx).toHaveBeenCalledWith(expect.anything(), "trip-1", null, "fill");
    // The rule runs after the create, in the same transaction.
    expect(stopCreateMock.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(scheduleLoneStopTx).mock.invocationCallOrder[0],
    );
  });

  it("createStop (append path, scheduled) runs the fill too", async () => {
    stopFindFirstMock.mockResolvedValue(null);
    stopCreateMock.mockResolvedValue({ id: "stop-1", name: "London" });

    await createStop("trip-1", VALID_INPUT, "fork9");

    expect(scheduleLoneStopTx).toHaveBeenCalledWith(expect.anything(), "trip-1", "fork9", "fill");
  });

  it("createStop (insert path) runs the fill inside the transaction with the Fork's id", async () => {
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-1", forkId: "fork9" });
    queryRawMock.mockResolvedValue([{ id: "s0", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "Cairns" });

    await createStop("trip-1", { mode: "rough", name: "Cairns", nights: 1 }, "fork9", "s0");

    expect(transactionMock).toHaveBeenCalledOnce();
    expect(scheduleLoneStopTx).toHaveBeenCalledWith(expect.anything(), "trip-1", "fork9", "fill");
  });

  it("createStop (insert path, scheduled) runs the fill", async () => {
    queryRawMock.mockResolvedValue([{ id: "s0", sortOrder: 0, chapterId: null, chapterSortOrder: null }]);
    stopCreateMock.mockResolvedValue({ id: "new-stop", name: "London" });

    await createStop("trip-1", VALID_INPUT, undefined, "s0");

    expect(scheduleLoneStopTx).toHaveBeenCalledWith(expect.anything(), "trip-1", null, "fill");
  });

  it("updateStop to rough runs the fill", async () => {
    stopFindUniqueMock.mockResolvedValue({
      id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-01", departDate: "2026-07-03", nights: null, pinned: false, forkId: null,
    });
    stopUpdateMock.mockResolvedValue({ id: "s1", name: "Cairns" });

    await updateStop("s1", { mode: "rough", name: "Cairns", nights: 2 });

    expect(transactionMock).toHaveBeenCalledOnce();
    expect(scheduleLoneStopTx).toHaveBeenCalledWith(expect.anything(), "trip-1", null, "fill");
  });

  it("makeStopRough runs the fill", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: "2026-07-03", departDate: "2026-07-06", nights: null, pinned: false, forkId: null })
      .mockResolvedValueOnce({ name: "Cairns", arriveDate: "2026-07-03", departDate: "2026-07-06", pinned: false, nights: null });
    stopUpdateMock.mockResolvedValue({});

    await makeStopRough("s1");

    expect(scheduleLoneStopTx).toHaveBeenCalledWith(expect.anything(), "trip-1", null, "fill");
  });

  it("deleteStop runs the fill for the deleted Stop's plan", async () => {
    stopFindUniqueMock
      .mockResolvedValueOnce({ id: "s1", tripId: "trip-1", sortOrder: 0, arriveDate: null, departDate: null, nights: null, pinned: false, forkId: "fork9" })
      .mockResolvedValueOnce({ name: "Cairns" });
    stopDeleteMock.mockResolvedValue({});

    await deleteStop("s1");

    expect(scheduleLoneStopTx).toHaveBeenCalledWith(expect.anything(), "trip-1", "fork9", "fill");
  });
});

describe("ARCH-TEN-5: a Chapter from another Trip is refused on every Chapter write", () => {
  it("updateStop (rough) refuses a Chapter from another Trip and writes nothing", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "trip-1", forkId: null, sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false, chapterId: null });
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-other", tripId: "trip-OTHER", forkId: null });

    const r = await updateStop("s1", { mode: "rough", name: "Rome", nights: 2, chapterId: "ch-other" });

    expect(r).toMatchObject({ success: false, errors: { chapterId: ["Chapter does not belong to this plan"] } });
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("updateStop (rough) refuses a Chapter from another plan of the same Trip", async () => {
    stopFindUniqueMock.mockResolvedValue({ id: "s1", tripId: "trip-1", forkId: null, sortOrder: 0, arriveDate: null, departDate: null, nights: 2, pinned: false, chapterId: null });
    chapterFindUniqueMock.mockResolvedValue({ id: "ch-f", tripId: "trip-1", forkId: "fork-9" });

    const r = await updateStop("s1", { mode: "rough", name: "Rome", nights: 2, chapterId: "ch-f" });

    expect(r).toMatchObject({ success: false, errors: { chapterId: ["Chapter does not belong to this plan"] } });
    expect(stopUpdateMock).not.toHaveBeenCalled();
  });

  it("reorderStops refuses a Chapter from another Trip and writes nothing", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "a", forkId: null, arriveDate: "2026-07-01" }]);
    // The plan-scoped chapter read does not return the foreign Chapter.
    chapterFindManyMock.mockResolvedValue([]);
    queryRawMock.mockResolvedValue([{ id: "a", tripId: "t1", arriveDate: "2026-07-01" }]);

    const r = await reorderStops("t1", [{ id: "a", chapterId: "ch-other" }]);

    expect(r).toMatchObject({ success: false, errors: { chapterId: ["Chapter does not belong to this plan"] } });
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("restoreStops refuses a Chapter from another Trip and writes nothing", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "a", tripId: "t1", forkId: null }]);
    chapterFindManyMock.mockResolvedValue([]);

    const r = await restoreStops([{ id: "a", sortOrder: 0, chapterId: "ch-other", arriveDate: null, departDate: null }]);

    expect(r).toMatchObject({ success: false, errors: { chapterId: ["Chapter does not belong to this plan"] } });
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
    expect(chapterFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: { in: ["ch-other"] }, tripId: "t1", forkId: null }) }),
    );
  });

  it("firmUpSegment with a foreign chapterId is not found and writes nothing", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-07-01", endDate: null });
    stopFindManyMock.mockResolvedValue([
      { id: "rome", sortOrder: 0, chapterId: "ch-other", nights: 3, pinned: false, arriveDate: null, departDate: null, timezone: null, name: "Rome", country: "Italy", lat: 1, lng: 2 },
    ]);
    chapterFindUniqueMock.mockResolvedValue(null);

    await expect(firmUpSegment({ tripId: "trip-1", chapterId: "ch-other" })).rejects.toThrow(/404/);

    expect(chapterFindUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ch-other", tripId: "trip-1", forkId: null } }),
    );
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(chapterUpdateMock).not.toHaveBeenCalled();
  });
});

describe("ADR 0074 rule 1: plan writers refuse a forkId that is not this Trip's Fork", () => {
  const notFound404 = () => requirePlanAccessMock.mockRejectedValueOnce(new Error("NEXT_HTTP_ERROR_FALLBACK;404"));
  const noWrites = () => {
    expect(stopUpdateMock).not.toHaveBeenCalled();
    expect(tripUpdateMock).not.toHaveBeenCalled();
    expect(chapterUpdateMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  };

  it("firmUpSegment", async () => {
    notFound404();
    await expect(firmUpSegment({ tripId: "trip-1", chapterId: null, forkId: "fork-x" })).rejects.toThrow(/404/);
    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-x");
    expect(stopFindManyMock).not.toHaveBeenCalled();
    noWrites();
  });

  it("firmUpTrip", async () => {
    notFound404();
    await expect(firmUpTrip("trip-1", undefined, "fork-x")).rejects.toThrow(/404/);
    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-x");
    expect(stopFindManyMock).not.toHaveBeenCalled();
    noWrites();
  });

  it("reorderStops", async () => {
    notFound404();
    await expect(reorderStops("trip-1", [{ id: "a", chapterId: null }], "fork-x")).rejects.toThrow(/404/);
    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-x");
    noWrites();
  });

  it("restoreStops", async () => {
    // Real-plan rows, but the caller passes a bogus/foreign/Forks-off
    // forkId — the Fork gate runs BEFORE any comparison with the rows' own
    // plan, so this still notFound()s via requirePlanAccess, never a form
    // failure.
    stopFindManyMock.mockResolvedValue([{ id: "a", tripId: "trip-1", forkId: null }]);
    notFound404();
    await expect(
      restoreStops([{ id: "a", sortOrder: 0, chapterId: null, arriveDate: null, departDate: null }], "fork-x"),
    ).rejects.toThrow(/404/);
    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-x");
    noWrites();
  });
});
