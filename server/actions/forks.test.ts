import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for the createFork server action.
 *
 * Mocks:
 *   - lib/db           → Prisma client (fork, chapter, stop, accommodation, item, transport, cost, $transaction)
 *   - lib/guards       → requireTripAccess, assertForkingAllowed
 *   - lib/trip-phase   → computeTripPhase
 *   - lib/dates        → todayISO
 *   - lib/activity-record → recordActivity
 *   - lib/revalidate   → revalidateTrip
 */

// ---------------------------------------------------------------------------
// Hoisted mocks
// ---------------------------------------------------------------------------

const {
  requireTripAccessMock,
  requireForkAccessMock,
  assertForkingAllowedMock,
  computeTripPhaseMock,
  todayISOMock,
  todayISOInZoneMock,
  currentTripTimezoneMock,
  recordActivityMock,
  revalidateTripMock,
  forkCountMock,
  forkFindManyMock,
  forkCreateMock,
  forkUpdateMock,
  forkDeleteMock,
  forkDeleteManyMock,
  chapterFindManyMock,
  chapterCreateMock,
  chapterDeleteManyMock,
  chapterUpdateManyMock,
  stopFindManyMock,
  stopCreateMock,
  stopDeleteManyMock,
  stopUpdateManyMock,
  accommodationFindManyMock,
  accommodationCreateMock,
  accommodationDeleteManyMock,
  accommodationUpdateManyMock,
  itemFindManyMock,
  itemCreateMock,
  itemDeleteManyMock,
  itemUpdateManyMock,
  itemUpdateMock,
  copyItemPhotoMock,
  transportFindManyMock,
  transportCreateMock,
  transportDeleteManyMock,
  transportUpdateManyMock,
  costFindManyMock,
  costCreateMock,
  costDeleteManyMock,
  costUpdateManyMock,
  dayTitleFindManyMock,
  dayTitleCreateMock,
  hopModeFindManyMock,
  hopModeCreateMock,
  attachmentFindManyMock,
  exchangeRateFindManyMock,
  tripFindUniqueMock,
  tripUpdateManyMock,
  stopFindFirstMock,
  txMock,
  computePlanMetricsMock,
  diffMetricsMock,
  attachmentDeleteManyMock,
  scheduleBlobDeletionMock,
} = vi.hoisted(() => {
  const attachmentDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const scheduleBlobDeletionMock = vi.fn().mockResolvedValue(undefined);
  const forkCountMock = vi.fn();
  const forkFindManyMock = vi.fn().mockResolvedValue([]);
  const forkCreateMock = vi.fn();
  const forkUpdateMock = vi.fn();
  const forkDeleteMock = vi.fn();
  const forkDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const chapterFindManyMock = vi.fn().mockResolvedValue([]);
  const chapterCreateMock = vi.fn();
  const chapterDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const chapterUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const stopFindManyMock = vi.fn().mockResolvedValue([]);
  const stopCreateMock = vi.fn();
  const stopDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const stopUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const accommodationFindManyMock = vi.fn().mockResolvedValue([]);
  const accommodationCreateMock = vi.fn();
  const accommodationDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const accommodationUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const itemFindManyMock = vi.fn().mockResolvedValue([]);
  const itemCreateMock = vi.fn();
  const itemDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const itemUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const itemUpdateMock = vi.fn().mockResolvedValue({});
  // CONTEXT.md "Item photo" (Task 8): copyItemPhoto itself is unit-tested in
  // lib/item-photo-copy.test.ts — mocked here so createFork's tests
  // only assert that it's called (or not) with the right ids.
  const copyItemPhotoMock = vi.fn().mockResolvedValue(null);
  const transportFindManyMock = vi.fn().mockResolvedValue([]);
  const transportCreateMock = vi.fn();
  const transportDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const transportUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const costFindManyMock = vi.fn().mockResolvedValue([]);
  const costCreateMock = vi.fn();
  const costDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const costUpdateManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const dayTitleFindManyMock = vi.fn().mockResolvedValue([]);
  const dayTitleCreateMock = vi.fn();
  const hopModeFindManyMock = vi.fn().mockResolvedValue([]);
  const hopModeCreateMock = vi.fn();
  const attachmentFindManyMock = vi.fn().mockResolvedValue([]);
  const exchangeRateFindManyMock = vi.fn().mockResolvedValue([]);
  const tripFindUniqueMock = vi.fn();
  const tripUpdateManyMock = vi.fn().mockResolvedValue({ count: 1 });
  const stopFindFirstMock = vi.fn().mockResolvedValue(null);

  // computePlanMetrics mock — returns a predictable stub metrics object
  const computePlanMetricsMock = vi.fn().mockReturnValue({
    stopCount: 0,
    nightTotal: 0,
    countries: [],
    projectedEnd: null,
    hardEndState: "none",
    budgetHomeMinor: null,
    flagCounts: { warning: 0, info: 0 },
    transitMinutes: 0,
    drivingMinutes: 0,
    flightCount: 0,
    route: [],
    legs: [],
  });

  // diffMetrics mock — returns zero deltas
  const diffMetricsMock = vi.fn().mockReturnValue({
    stopCount: 0,
    nightTotal: 0,
    budgetHomeMinor: null,
    flagWarnings: 0,
    flagInfos: 0,
    transitMinutes: 0,
    drivingMinutes: 0,
    flightCount: 0,
    projectedEndDays: null,
  });

  // $transaction executes the callback with a fake tx stub
  const txMock = vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      fork: { create: forkCreateMock, update: forkUpdateMock, delete: forkDeleteMock, deleteMany: forkDeleteManyMock },
      attachment: { findMany: attachmentFindManyMock, deleteMany: attachmentDeleteManyMock },
      chapter: { create: chapterCreateMock, deleteMany: chapterDeleteManyMock, updateMany: chapterUpdateManyMock },
      stop: { create: stopCreateMock, deleteMany: stopDeleteManyMock, updateMany: stopUpdateManyMock, findFirst: stopFindFirstMock },
      accommodation: { create: accommodationCreateMock, deleteMany: accommodationDeleteManyMock, updateMany: accommodationUpdateManyMock },
      item: { findMany: itemFindManyMock, create: itemCreateMock, deleteMany: itemDeleteManyMock, updateMany: itemUpdateManyMock },
      transport: { create: transportCreateMock, deleteMany: transportDeleteManyMock, updateMany: transportUpdateManyMock },
      cost: { create: costCreateMock, deleteMany: costDeleteManyMock, updateMany: costUpdateManyMock },
      dayTitle: { create: dayTitleCreateMock },
      hopMode: { create: hopModeCreateMock },
      trip: { updateMany: tripUpdateManyMock },
    };
    return cb(tx);
  });

  return {
    requireTripAccessMock: vi.fn().mockResolvedValue({
      user: { id: "user-1" },
      membership: { role: "owner" },
    }),
    requireForkAccessMock: vi.fn().mockResolvedValue({
      user: { id: "user-1" },
      fork: { id: "fork-1", tripId: "trip-1", name: "Variant 1" },
      trip: { id: "trip-1", startDate: "2026-10-01", endDate: "2026-10-14", forksEnabled: true },
    }),
    assertForkingAllowedMock: vi.fn(), // no-op by default (forking allowed)
    computeTripPhaseMock: vi.fn().mockReturnValue("planning"),
    todayISOMock: vi.fn().mockReturnValue("2026-07-01"),
    todayISOInZoneMock: vi.fn().mockReturnValue("2026-07-01"),
    currentTripTimezoneMock: vi.fn().mockReturnValue("Australia/Sydney"),
    recordActivityMock: vi.fn().mockResolvedValue(undefined),
    revalidateTripMock: vi.fn(),
    forkCountMock,
    forkFindManyMock,
    forkCreateMock,
    forkUpdateMock,
    forkDeleteMock,
    forkDeleteManyMock,
    chapterFindManyMock,
    chapterCreateMock,
    chapterDeleteManyMock,
    chapterUpdateManyMock,
    stopFindManyMock,
    stopCreateMock,
    stopDeleteManyMock,
    stopUpdateManyMock,
    accommodationFindManyMock,
    accommodationCreateMock,
    accommodationDeleteManyMock,
    accommodationUpdateManyMock,
    itemFindManyMock,
    itemCreateMock,
    itemDeleteManyMock,
    itemUpdateManyMock,
    itemUpdateMock,
    copyItemPhotoMock,
    transportFindManyMock,
    transportCreateMock,
    transportDeleteManyMock,
    transportUpdateManyMock,
    costFindManyMock,
    costCreateMock,
    costDeleteManyMock,
    costUpdateManyMock,
    dayTitleFindManyMock,
    dayTitleCreateMock,
    hopModeFindManyMock,
    hopModeCreateMock,
    attachmentFindManyMock,
    exchangeRateFindManyMock,
    tripFindUniqueMock,
    tripUpdateManyMock,
    stopFindFirstMock,
    txMock,
    computePlanMetricsMock,
    diffMetricsMock,
    attachmentDeleteManyMock,
    scheduleBlobDeletionMock,
  };
});

vi.mock("@/lib/blob-retention", () => ({ scheduleBlobDeletion: scheduleBlobDeletionMock }));

vi.mock("@/lib/compare", () => ({
  computePlanMetrics: computePlanMetricsMock,
  diffMetrics: diffMetricsMock,
}));

vi.mock("@/lib/guards", async () => {
  // isTripOwnerOrAdmin (ARCH-BND-3) lives in lib/access.ts, which is
  // framework/db-free, so it can be imported for real here — unlike
  // lib/guards.ts itself, which also imports lib/auth (Better Auth →
  // next/server), a module graph this test file never otherwise loads. Only
  // requireTripAccess/requireForkAccess need db mocking (see trips.test.ts /
  // invites.test.ts for the same pattern).
  const { isTripOwnerOrAdmin } = await import("@/lib/access");
  return {
    requireTripAccess: requireTripAccessMock,
    requireForkAccess: requireForkAccessMock,
    assertForkingAllowed: assertForkingAllowedMock,
    isTripOwnerOrAdmin,
  };
});

vi.mock("@/lib/trip-phase", () => ({
  computeTripPhase: computeTripPhaseMock,
}));

vi.mock("@/lib/dates", async () => ({
  // The real date helpers (parseOpeningHours validates dates with them); only today is pinned.
  ...(await vi.importActual<object>("@/lib/dates")),
  todayISO: todayISOMock,
}));

vi.mock("@/lib/tz", () => ({
  todayISOInZone: todayISOInZoneMock,
  currentTripTimezone: currentTripTimezoneMock,
}));

const tripTodayISOMock = vi.hoisted(() => vi.fn(() => "2026-09-20"));
vi.mock("@/lib/trip-today", () => ({ tripTodayISO: tripTodayISOMock }));

vi.mock("@/lib/activity-record", () => ({
  recordActivity: recordActivityMock,
}));

vi.mock("@/lib/revalidate", () => ({
  revalidateTrip: revalidateTripMock,
}));

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: txMock,
    fork: { count: forkCountMock, findMany: forkFindManyMock, create: forkCreateMock, update: forkUpdateMock, delete: forkDeleteMock, deleteMany: forkDeleteManyMock },
    chapter: { findMany: chapterFindManyMock, create: chapterCreateMock, deleteMany: chapterDeleteManyMock, updateMany: chapterUpdateManyMock },
    stop: { findMany: stopFindManyMock, create: stopCreateMock, deleteMany: stopDeleteManyMock, updateMany: stopUpdateManyMock },
    accommodation: { findMany: accommodationFindManyMock, create: accommodationCreateMock, deleteMany: accommodationDeleteManyMock, updateMany: accommodationUpdateManyMock },
    item: { findMany: itemFindManyMock, create: itemCreateMock, deleteMany: itemDeleteManyMock, updateMany: itemUpdateManyMock, update: itemUpdateMock },
    transport: { findMany: transportFindManyMock, create: transportCreateMock, deleteMany: transportDeleteManyMock, updateMany: transportUpdateManyMock },
    cost: { findMany: costFindManyMock, create: costCreateMock, deleteMany: costDeleteManyMock, updateMany: costUpdateManyMock },
    dayTitle: { findMany: dayTitleFindManyMock, create: dayTitleCreateMock },
    hopMode: { findMany: hopModeFindManyMock, create: hopModeCreateMock },
    flagDismissal: { findMany: vi.fn().mockResolvedValue([]) },
    attachment: { findMany: attachmentFindManyMock, deleteMany: attachmentDeleteManyMock },
    exchangeRate: { findMany: exchangeRateFindManyMock },
    trip: { findUnique: tripFindUniqueMock },
  },
}));

vi.mock("@/lib/item-photo-copy", () => ({ copyItemPhoto: copyItemPhotoMock }));
// getComparison reads every plan through the Plan reader (lib/plan-reads.ts),
// mocked with the PlanRows a real call would hand back (`planRows()`); its
// query shapes, plan scoping and Surprise masking are pinned in
// lib/plan-reads.test.ts. The promote preview keeps its own `db` reads.
const { readPlanMock } = vi.hoisted(() => ({ readPlanMock: vi.fn() }));
vi.mock("@/lib/plan-reads", () => ({ readPlan: readPlanMock }));
// F4: Forks don't own the Trip window; promotion is when a Fork's dates become
// the real plan's, so the soft end runs then (rule tested elsewhere).
const growTripEndTxMock = vi.hoisted(() => vi.fn(async (): Promise<string | null> => null));
vi.mock("@/server/actions/trip-window", () => ({
  growTripEndTx: growTripEndTxMock,
  tripWindowScopes: (g: string | null) => (g ? ["trip"] : []),
}));
// Surprise (ADR 0051): getPromotionPreview asks the visibility loader and
// spreads its fragments into its own queries; the loader is tested on its own.
const { loadSurpriseVisibilityMock } = vi.hoisted(() => ({ loadSurpriseVisibilityMock: vi.fn() }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});

// ---------------------------------------------------------------------------
// Import SUT after mocks are registered
// ---------------------------------------------------------------------------

import { createFork, renameFork, discardFork, getComparison, getPromotionPreview, promoteFork, moveFork } from "./forks";
import { formatMoney } from "@/lib/money/money";
import { NO_SURPRISES } from "@/lib/surprise-visibility";
import { hiddenVisibility, MARKER_WHERE } from "@/test/helpers/surprise-visibility";
import { planRows } from "@/test/builders/plan-rows";

const whatIf = vi.hoisted(() => ({ hidden: false }));
vi.mock("@/lib/what-if", () => ({
  get WHAT_IF_PLANS_HIDDEN() {
    return whatIf.hidden;
  },
}));

vi.mock("@/lib/hop-modes", () => ({ loadHopModes: vi.fn().mockResolvedValue(new Map()) }));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setupDefaultTrip() {
  tripFindUniqueMock.mockResolvedValue({
    id: "trip-1",
    startDate: "2026-10-01",
    endDate: "2026-10-14",
    stops: [],
    forksEnabled: true,
  });
}

function setupDefaultFork(name = "Variant 1") {
  forkCreateMock.mockResolvedValue({ id: "fork-new", name, tripId: "trip-1", sortOrder: 0 });
}

afterEach(() => {
  vi.clearAllMocks();
  // Reset to default state
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
  requireForkAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    fork: { id: "fork-1", tripId: "trip-1", name: "Variant 1" },
    trip: { id: "trip-1", startDate: "2026-10-01", endDate: "2026-10-14", forksEnabled: true },
  });
  assertForkingAllowedMock.mockImplementation(() => undefined);
  computeTripPhaseMock.mockReturnValue("planning");
  todayISOMock.mockReturnValue("2026-07-01");
  todayISOInZoneMock.mockReturnValue("2026-07-01");
  currentTripTimezoneMock.mockReturnValue("Australia/Sydney");
  forkFindManyMock.mockResolvedValue([]);
  forkDeleteManyMock.mockResolvedValue({ count: 0 });
  chapterFindManyMock.mockResolvedValue([]);
  chapterDeleteManyMock.mockResolvedValue({ count: 0 });
  chapterUpdateManyMock.mockResolvedValue({ count: 0 });
  stopFindManyMock.mockResolvedValue([]);
  stopDeleteManyMock.mockResolvedValue({ count: 0 });
  stopUpdateManyMock.mockResolvedValue({ count: 0 });
  accommodationFindManyMock.mockResolvedValue([]);
  accommodationDeleteManyMock.mockResolvedValue({ count: 0 });
  accommodationUpdateManyMock.mockResolvedValue({ count: 0 });
  itemFindManyMock.mockResolvedValue([]);
  itemDeleteManyMock.mockResolvedValue({ count: 0 });
  itemUpdateManyMock.mockResolvedValue({ count: 0 });
  transportFindManyMock.mockResolvedValue([]);
  transportDeleteManyMock.mockResolvedValue({ count: 0 });
  transportUpdateManyMock.mockResolvedValue({ count: 0 });
  costFindManyMock.mockResolvedValue([]);
  costDeleteManyMock.mockResolvedValue({ count: 0 });
  costUpdateManyMock.mockResolvedValue({ count: 0 });
  dayTitleFindManyMock.mockResolvedValue([]);
  hopModeFindManyMock.mockResolvedValue([]);
  attachmentFindManyMock.mockResolvedValue([]);
  exchangeRateFindManyMock.mockResolvedValue([]);
  computePlanMetricsMock.mockReturnValue({
    stopCount: 0,
    nightTotal: 0,
    countries: [],
    projectedEnd: null,
    hardEndState: "none",
    budgetHomeMinor: null,
    flagCounts: { warning: 0, info: 0 },
    transitMinutes: 0,
    drivingMinutes: 0,
    flightCount: 0,
    route: [],
    legs: [],
  });
  diffMetricsMock.mockReturnValue({
    stopCount: 0,
    nightTotal: 0,
    budgetHomeMinor: null,
    flagWarnings: 0,
    flagInfos: 0,
    transitMinutes: 0,
    drivingMinutes: 0,
    flightCount: 0,
    projectedEndDays: null,
  });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("What-if plans hidden", () => {
  beforeEach(() => {
    whatIf.hidden = true;
  });
  afterEach(() => {
    whatIf.hidden = false;
  });

  it("createFork refuses and writes nothing, even with Forks enabled on the trip", async () => {
    forkCountMock.mockResolvedValue(0);
    setupDefaultTrip();

    const res = await createFork("trip-1", "Plan B");

    expect(res).toEqual({ success: false, errors: { _: ["What-if plans are switched off."] } });
    expect(txMock).not.toHaveBeenCalled();
  });

  it("getComparison answers not-found and reads no Forks", async () => {
    await expect(getComparison("trip-1")).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    expect(forkFindManyMock).not.toHaveBeenCalled();
  });
});

describe("createFork", () => {
  describe("pre-condition: cap enforcement", () => {
    it("rejects when the fork cap is reached (4 forks exist)", async () => {
      forkCountMock.mockResolvedValue(4);
      setupDefaultTrip();

      const res = await createFork("trip-1", "Plan B");

      expect(res).toEqual({
        success: false,
        errors: { _: [expect.stringMatching(/limit|cap|maximum/i)] },
      });
      expect(txMock).not.toHaveBeenCalled();
    });

    it("allows creation when exactly 3 forks exist", async () => {
      forkCountMock.mockResolvedValue(3);
      setupDefaultTrip();
      setupDefaultFork("Variant 4");

      const res = await createFork("trip-1", "Variant 4");
      expect(res).toEqual({ success: true, forkId: "fork-new" });
    });
  });

  describe("pre-condition: plan variants opt-in", () => {
    it("rejects when plan variants are off for the trip", async () => {
      forkCountMock.mockResolvedValue(0);
      tripFindUniqueMock.mockResolvedValue({
        id: "trip-1",
        startDate: "2026-10-01",
        endDate: "2026-10-14",
        stops: [],
        forksEnabled: false,
      });

      const res = await createFork("trip-1", "Plan B");

      expect(res).toEqual({ success: false, errors: { _: [expect.stringMatching(/what-if plans/i)] } });
      expect(txMock).not.toHaveBeenCalled();
    });
  });

  describe("pre-condition: phase gate", () => {
    it("rejects in travelling phase", async () => {
      forkCountMock.mockResolvedValue(0);
      setupDefaultTrip();
      computeTripPhaseMock.mockReturnValue("travelling");
      assertForkingAllowedMock.mockImplementation(() => {
        throw new Error("What-if plans are only available before the trip starts.");
      });

      const res = await createFork("trip-1", "Plan B");

      expect(res).toEqual({ success: false, errors: { _: [expect.any(String)] } });
      expect(txMock).not.toHaveBeenCalled();
    });

    it("rejects in past phase", async () => {
      forkCountMock.mockResolvedValue(0);
      setupDefaultTrip();
      computeTripPhaseMock.mockReturnValue("past");
      assertForkingAllowedMock.mockImplementation(() => {
        throw new Error("What-if plans are only available before the trip starts.");
      });

      const res = await createFork("trip-1");

      expect(res).toEqual({ success: false, errors: { _: [expect.any(String)] } });
      expect(txMock).not.toHaveBeenCalled();
    });
  });

  describe("success path: real plan copy", () => {
    beforeEach(() => {
      forkCountMock.mockResolvedValue(1);
      setupDefaultTrip();
      setupDefaultFork("Plan B");
    });

    it("returns success with new forkId", async () => {
      const res = await createFork("trip-1", "Plan B");
      expect(res).toEqual({ success: true, forkId: "fork-new" });
    });

    it("reads source entities scoped to forkId: null (real plan)", async () => {
      await createFork("trip-1", "Plan B");

      expect(chapterFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: null }) }),
      );
      expect(stopFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: null }) }),
      );
      expect(transportFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: null }) }),
      );
      expect(accommodationFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: null }) }),
      );
      // Items: PLAN PLACEMENTS only (ADR 0022: Stop OR date) — trip-wide
      // wishlist ideas (no stop, no date) are never copied.
      expect(itemFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tripId: "trip-1",
            forkId: null,
            OR: [{ stopId: { not: null } }, { date: { not: null } }],
          }),
        }),
      );
      expect(costFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: null }) }),
      );
    });

    it("loads items via the plan-placement predicate so wishlist ideas are excluded but dateless stop things-to-do are copied", async () => {
      await createFork("trip-1", "Plan B");

      const itemCall = itemFindManyMock.mock.calls[0][0];
      // ADR 0022: placement = Stop OR date (not the old date-only filter).
      expect(itemCall.where.OR).toEqual([{ stopId: { not: null } }, { date: { not: null } }]);
    });

    it("copies a dateless stop-attached thing-to-do into the fork (ADR 0022)", async () => {
      // A plan placement with a Stop but NO date — must be copied into the fork.
      stopFindManyMock.mockResolvedValue([
        {
          id: "stop-src", chapterId: null, name: "Kyoto", country: "JP",
          lat: null, lng: null, timezone: null, arriveDate: null, departDate: null,
          nights: null, pinned: false, sortOrder: 0, chapterSortOrder: 0, notes: null,
        },
      ]);
      stopCreateMock.mockResolvedValue({ id: "stop-new" });

      itemFindManyMock.mockResolvedValue([
        {
          id: "todo-1", stopId: "stop-src", date: null, startTime: null, endTime: null,
          title: "Visit Fushimi Inari", category: "SIGHTSEEING",
          address: null, link: null, booking: null, notes: null,
          lat: null, lng: null, sortOrder: 0, sourceItemId: null,
        },
      ]);
      itemCreateMock.mockResolvedValue({ id: "todo-new" });

      await createFork("trip-1", "Plan B");

      // The dateless thing-to-do is created in the fork, remapped onto the new stop.
      expect(itemCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            forkId: "fork-new",
            stopId: "stop-new",
            date: null,
            title: "Visit Fushimi Inari",
          }),
        }),
      );
    });

    it("copies an Item's photo onto its own new Attachment (CONTEXT.md 'Item photo')", async () => {
      itemFindManyMock.mockResolvedValue([
        {
          id: "item-src", stopId: null, date: "2026-10-02", startTime: null, endTime: null,
          title: "Colosseum", category: "SIGHTSEEING",
          address: null, link: null, booking: null, notes: null,
          lat: null, lng: null, sortOrder: 0, sourceItemId: null,
          photoAttachmentId: "src-att-1",
        },
      ]);
      itemCreateMock.mockResolvedValue({ id: "item-new" });
      copyItemPhotoMock.mockResolvedValue("copied-att-1");

      await createFork("trip-1", "Plan B");

      expect(copyItemPhotoMock).toHaveBeenCalledWith({
        tripId: "trip-1",
        sourcePhotoAttachmentId: "src-att-1",
        targetItemId: "item-new",
      });
      expect(itemUpdateMock).toHaveBeenCalledWith({
        where: { id: "item-new" },
        data: { photoAttachmentId: "copied-att-1" },
      });
    });

    it("does not call copyItemPhoto for an Item with no photo, and never sets photoAttachmentId in the create data", async () => {
      itemFindManyMock.mockResolvedValue([
        {
          id: "item-src", stopId: null, date: "2026-10-02", startTime: null, endTime: null,
          title: "Colosseum", category: "SIGHTSEEING",
          address: null, link: null, booking: null, notes: null,
          lat: null, lng: null, sortOrder: 0, sourceItemId: null,
          photoAttachmentId: null,
        },
      ]);
      itemCreateMock.mockResolvedValue({ id: "item-new" });

      await createFork("trip-1", "Plan B");

      expect(copyItemPhotoMock).not.toHaveBeenCalled();
      expect(itemUpdateMock).not.toHaveBeenCalled();
      const createData = itemCreateMock.mock.calls[0][0].data;
      expect(createData).not.toHaveProperty("photoAttachmentId");
    });

    it("leaves the copied Item with no photo, without failing the fork, when copyItemPhoto returns null", async () => {
      itemFindManyMock.mockResolvedValue([
        {
          id: "item-src", stopId: null, date: "2026-10-02", startTime: null, endTime: null,
          title: "Colosseum", category: "SIGHTSEEING",
          address: null, link: null, booking: null, notes: null,
          lat: null, lng: null, sortOrder: 0, sourceItemId: null,
          photoAttachmentId: "src-att-1",
        },
      ]);
      itemCreateMock.mockResolvedValue({ id: "item-new" });
      copyItemPhotoMock.mockResolvedValue(null); // storage.copy failed, best-effort

      const result = await createFork("trip-1", "Plan B");

      expect(result).toMatchObject({ success: true });
      expect(copyItemPhotoMock).toHaveBeenCalled();
      // Never a dangling photoAttachmentId: no update call sets one.
      expect(itemUpdateMock).not.toHaveBeenCalled();
    });

    it("does NOT copy a cost whose owner (a wishlist idea) was not copied", async () => {
      // An ITEM cost owned by an idea id that is NOT among the copied items must
      // be skipped — otherwise it would become a dangling-owner (ownerId null)
      // cost in the fork.
      costFindManyMock.mockResolvedValue([
        {
          id: "cost-idea",
          costMinor: 5000, paidMinor: null,
          currency: "AUD", rateToHome: 1,
          paidAt: null, ownerType: "ITEM", ownerId: "idea-999",
          label: "Idea cost", category: null,
        },
      ]);
      // No items copied → itemIdMap empty → owner "idea-999" resolves to null.
      itemFindManyMock.mockResolvedValue([]);

      await createFork("trip-1", "Plan B");

      // The idea-owned cost must NOT be created in the fork.
      expect(costCreateMock).not.toHaveBeenCalled();
    });

    it("creates a Fork row with the correct name", async () => {
      await createFork("trip-1", "Plan B");

      expect(forkCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tripId: "trip-1", name: "Plan B" }),
        }),
      );
    });

    it("tags copied chapter rows with the new forkId", async () => {
      chapterFindManyMock.mockResolvedValue([
        { id: "ch-1", name: "Chapter 1", colour: "#fff", startDate: null, endDate: null, sortOrder: 0 },
      ]);
      chapterCreateMock.mockResolvedValue({ id: "new-ch-1" });

      await createFork("trip-1", "Plan B");

      expect(chapterCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ tripId: "trip-1", forkId: "fork-new" }),
        }),
      );
    });

    it("remaps stop chapterId via chapterIdMap", async () => {
      chapterFindManyMock.mockResolvedValue([
        { id: "ch-src", name: "Chapter 1", colour: "#fff", startDate: null, endDate: null, sortOrder: 0 },
      ]);
      chapterCreateMock.mockResolvedValue({ id: "ch-new" });

      stopFindManyMock.mockResolvedValue([
        {
          id: "stop-src",
          chapterId: "ch-src",
          name: "Paris",
          country: "FR",
          lat: 48.8, lng: 2.3,
          timezone: "Europe/Paris",
          arriveDate: "2026-10-01", departDate: "2026-10-04",
          nights: 3, pinned: false, sortOrder: 0, chapterSortOrder: 0, notes: null,
        },
      ]);
      stopCreateMock.mockResolvedValue({ id: "stop-new" });

      await createFork("trip-1", "Plan B");

      expect(stopCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ chapterId: "ch-new", forkId: "fork-new" }),
        }),
      );
    });

    it("copies DayTitle rows onto the new Stop ids (CONTEXT.md \"Day title\")", async () => {
      stopFindManyMock.mockResolvedValue([
        {
          id: "stop-src", chapterId: null, name: "Lisbon", country: "PT",
          lat: null, lng: null, timezone: null,
          arriveDate: "2026-12-10", departDate: "2026-12-13",
          nights: null, pinned: false, sortOrder: 0, chapterSortOrder: 0, notes: null,
        },
      ]);
      stopCreateMock.mockResolvedValue({ id: "stop-new" });
      dayTitleFindManyMock.mockResolvedValue([
        { id: "dt-1", stopId: "stop-src", dayIndex: 1, title: "Sintra day trip" },
      ]);

      await createFork("trip-1", "Plan B");

      // Scoped by the source Stops' ids — DayTitle carries no forkId/tripId.
      expect(dayTitleFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: { stopId: { in: ["stop-src"] } } }),
      );
      expect(dayTitleCreateMock).toHaveBeenCalledWith({
        data: { stopId: "stop-new", dayIndex: 1, title: "Sintra day trip" },
      });
    });

    it("copies a Hop mode onto the new Item ids, keeping its mode and who set it, and only when both Items were copied", async () => {
      const row = { title: "x", category: "SIGHTSEEING", sortOrder: 0, stopId: null, date: "2026-10-02" };
      itemFindManyMock.mockResolvedValue([{ ...row, id: "i-a" }, { ...row, id: "i-b" }]);
      itemCreateMock.mockResolvedValueOnce({ id: "i-a-new" }).mockResolvedValueOnce({ id: "i-b-new" });
      hopModeFindManyMock.mockResolvedValue([
        { fromItemId: "i-a", toItemId: "i-b", mode: "WALK", setById: "user-9" },
        { fromItemId: "i-a", toItemId: "i-gone", mode: "DRIVE", setById: "user-9" },
      ]);

      await createFork("trip-1", "Plan B");

      expect(hopModeCreateMock).toHaveBeenCalledTimes(1);
      expect(hopModeCreateMock).toHaveBeenCalledWith({
        data: { tripId: "trip-1", fromItemId: "i-a-new", toItemId: "i-b-new", mode: "WALK", setById: "user-9" },
      });
    });

    it("anchors each copied leg on the variant's NEW Stop ids for the slot it renders in (spec 2026-10-04 §D)", async () => {
      const stop = { chapterId: null, country: "PT", lat: null, lng: null, timezone: null, nights: null, pinned: false, chapterSortOrder: 0, notes: null };
      stopFindManyMock.mockResolvedValue([
        { ...stop, id: "stop-a", name: "Lisbon", arriveDate: "2026-12-10", departDate: "2026-12-13", sortOrder: 0 },
        { ...stop, id: "stop-b", name: "Porto", arriveDate: "2026-12-13", departDate: "2026-12-16", sortOrder: 1 },
      ]);
      stopCreateMock.mockResolvedValueOnce({ id: "stop-a-new" }).mockResolvedValueOnce({ id: "stop-b-new" });
      const leg = {
        mode: "TRAIN", depPlace: null, arrPlace: null, depAt: null, arrAt: null,
        depLat: null, depLng: null, arrLat: null, arrLng: null, reference: null, notes: null,
      };
      transportFindManyMock.mockResolvedValue([
        // No anchor, no from-Stop, arriving at Porto → after Lisbon.
        { ...leg, id: "tr-1", fromStopId: null, toStopId: "stop-b", anchorStopId: null, sortOrder: 0 },
        // An explicit anchor is carried over — onto the new Stop id.
        { ...leg, id: "tr-2", fromStopId: "stop-a", toStopId: "stop-b", anchorStopId: "stop-b", sortOrder: 1 },
        // Arriving at the first Stop with no from-Stop → the head.
        { ...leg, id: "tr-3", fromStopId: null, toStopId: "stop-a", anchorStopId: null, sortOrder: 2 },
      ]);
      transportCreateMock.mockResolvedValue({ id: "transport-new" });

      await createFork("trip-1", "Plan B");

      const anchors = transportCreateMock.mock.calls.map(
        (c) => (c[0] as { data: { anchorStopId: string | null } }).data.anchorStopId,
      );
      expect(anchors).toEqual(["stop-a-new", "stop-b-new", null]);
    });

    it("records CREATED FORK activity", async () => {
      await createFork("trip-1", "Plan B");

      expect(recordActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: "trip-1",
          verb: "CREATED",
          entityType: "FORK",
          entityId: "fork-new",
        }),
      );
    });

    it("revalidates both trip paths", async () => {
      await createFork("trip-1", "Plan B");

      expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
    });

    it("gates on the trip's own clock, not UTC — the switcher and the action agree", async () => {
      // AB-03: layout.tsx decides whether to SHOW the switcher using
      // todayISOInZone(currentTripTimezone(stops)). Gating the action on UTC
      // opened a west-of-UTC window where the control rendered and the action
      // refused.
      todayISOInZoneMock.mockReturnValue("2026-06-30");
      currentTripTimezoneMock.mockReturnValue("America/Los_Angeles");

      await createFork("trip-1", "Plan B");

      expect(currentTripTimezoneMock).toHaveBeenCalledWith([]);
      expect(todayISOInZoneMock).toHaveBeenCalledWith("America/Los_Angeles");
      expect(computeTripPhaseMock).toHaveBeenCalledWith(
        expect.objectContaining({ today: "2026-06-30" }),
      );
    });
  });

  describe("fork-from-fork: sourceForkId param", () => {
    beforeEach(() => {
      forkCountMock.mockResolvedValue(0);
      setupDefaultTrip();
      setupDefaultFork("Child Fork");
    });

    it("scopes source reads to sourceForkId when provided", async () => {
      await createFork("trip-1", "Child Fork", "fork-parent");

      expect(chapterFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-parent" }) }),
      );
      expect(stopFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-parent" }) }),
      );
      expect(transportFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-parent" }) }),
      );
      expect(accommodationFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-parent" }) }),
      );
      expect(itemFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-parent" }) }),
      );
      expect(costFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-parent" }) }),
      );
    });

    it("uses forkId: null when sourceForkId is not provided (default real plan)", async () => {
      await createFork("trip-1", "New Fork");

      expect(chapterFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
      );
    });
  });

  describe("ID-map: transport-owned cost remap", () => {
    it("remaps transport-owned costs to the copied transport id", async () => {
      forkCountMock.mockResolvedValue(0);
      setupDefaultTrip();
      setupDefaultFork("Transport Test Fork");

      // Source transport
      transportFindManyMock.mockResolvedValue([
        {
          id: "transport-src",
          fromStopId: null, toStopId: null,
          mode: "FLIGHT", depPlace: "SYD", arrPlace: "CDG",
          depAt: null, arrAt: null,
          depLat: null, depLng: null, arrLat: null, arrLng: null,
          reference: "QF1", notes: null, sortOrder: 0,
        },
      ]);
      transportCreateMock.mockResolvedValue({ id: "transport-new" });

      // Source cost owned by the transport
      costFindManyMock.mockResolvedValue([
        {
          id: "cost-src",
          costMinor: 150000,
          paidMinor: null,
          currency: "AUD",
          rateToHome: 1,
          paidAt: null,
          ownerType: "TRANSPORT",
          ownerId: "transport-src",
          label: "Flight cost",
          category: "TRANSPORT",
        },
      ]);
      costCreateMock.mockResolvedValue({ id: "cost-new" });

      await createFork("trip-1", "Transport Test Fork");

      // Assert the cost was created with the NEW transport id
      expect(costCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            ownerId: "transport-new",
            ownerType: "TRANSPORT",
          }),
        }),
      );
    });
  });

  describe("ID-map: accommodation-owned cost remap", () => {
    it("remaps accommodation-owned costs to the copied accommodation id", async () => {
      forkCountMock.mockResolvedValue(0);
      setupDefaultTrip();
      setupDefaultFork("Acc Test Fork");

      stopFindManyMock.mockResolvedValue([
        {
          id: "stop-src",
          chapterId: null, name: "Rome", country: "IT", lat: null, lng: null,
          timezone: null, arriveDate: null, departDate: null, nights: null,
          pinned: false, sortOrder: 0, chapterSortOrder: 0, notes: null,
        },
      ]);
      stopCreateMock.mockResolvedValue({ id: "stop-new" });

      accommodationFindManyMock.mockResolvedValue([
        {
          id: "acc-src",
          stopId: "stop-src",
          name: "Hotel Roma",
          address: null, checkIn: "2026-10-01", checkOut: "2026-10-04", confirmation: null,
          notes: null, lat: null, lng: null,
        },
      ]);
      accommodationCreateMock.mockResolvedValue({ id: "acc-new" });

      costFindManyMock.mockResolvedValue([
        {
          id: "cost-acc-src",
          costMinor: 50000, paidMinor: null,
          currency: "EUR", rateToHome: 1.6,
          paidAt: null, ownerType: "ACCOMMODATION", ownerId: "acc-src",
          label: "Hotel cost", category: "ACCOMMODATION",
        },
      ]);
      costCreateMock.mockResolvedValue({ id: "cost-acc-new" });

      await createFork("trip-1", "Acc Test Fork");

      expect(costCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            ownerId: "acc-new",
            ownerType: "ACCOMMODATION",
          }),
        }),
      );
    });
  });

  describe("ID-map: OTHER cost (no owner)", () => {
    it("sets ownerId to null for OTHER costs", async () => {
      forkCountMock.mockResolvedValue(0);
      setupDefaultTrip();
      setupDefaultFork("Other Cost Fork");

      costFindManyMock.mockResolvedValue([
        {
          id: "cost-other",
          costMinor: 10000, paidMinor: null,
          currency: "AUD", rateToHome: 1,
          paidAt: null, ownerType: "OTHER", ownerId: null,
          label: "Misc", category: null,
        },
      ]);
      costCreateMock.mockResolvedValue({ id: "cost-other-new" });

      await createFork("trip-1", "Other Cost Fork");

      expect(costCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ ownerId: null }),
        }),
      );
    });
  });
});

// ---------------------------------------------------------------------------
// renameFork
// ---------------------------------------------------------------------------

describe("renameFork", () => {
  afterEach(() => {
    vi.clearAllMocks();
    requireForkAccessMock.mockResolvedValue({
      user: { id: "user-1" },
      fork: { id: "fork-1", tripId: "trip-1", name: "Variant 1" },
      trip: { id: "trip-1" },
    });
  });

  it("calls requireForkAccess with the forkId", async () => {
    forkUpdateMock.mockResolvedValue({ id: "fork-1", name: "New Name", tripId: "trip-1" });

    await renameFork("fork-1", "New Name");

    expect(requireForkAccessMock).toHaveBeenCalledWith("fork-1");
  });

  it("returns error for empty name (empty string)", async () => {
    const res = await renameFork("fork-1", "");

    expect(res).toEqual({ success: false, errors: { _: [expect.any(String)] } });
    expect(forkUpdateMock).not.toHaveBeenCalled();
  });

  it("returns error for whitespace-only name", async () => {
    const res = await renameFork("fork-1", "   ");

    expect(res).toEqual({ success: false, errors: { _: [expect.any(String)] } });
    expect(forkUpdateMock).not.toHaveBeenCalled();
  });

  it("trims and updates with valid name", async () => {
    forkUpdateMock.mockResolvedValue({ id: "fork-1", name: "Trimmed Name", tripId: "trip-1" });

    const res = await renameFork("fork-1", "  Trimmed Name  ");

    expect(res).toEqual({ success: true });
    expect(forkUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "fork-1" },
        data: { name: "Trimmed Name" },
      }),
    );
  });

  it("logs UPDATED FORK activity with trimmed name", async () => {
    forkUpdateMock.mockResolvedValue({ id: "fork-1", name: "Plan B", tripId: "trip-1" });

    await renameFork("fork-1", "Plan B");

    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "FORK",
        entityId: "fork-1",
        entityLabel: "Plan B",
      }),
    );
  });

  it("revalidates both trip paths", async () => {
    forkUpdateMock.mockResolvedValue({ id: "fork-1", name: "Plan B", tripId: "trip-1" });

    await renameFork("fork-1", "Plan B");

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });
});

// ---------------------------------------------------------------------------
// discardFork
// ---------------------------------------------------------------------------

describe("discardFork", () => {
  afterEach(() => {
    vi.clearAllMocks();
    requireForkAccessMock.mockResolvedValue({
      user: { id: "user-1" },
      fork: { id: "fork-1", tripId: "trip-1", name: "Variant 1" },
      trip: { id: "trip-1" },
    });
  });

  it("calls requireForkAccess with the forkId", async () => {
    forkDeleteMock.mockResolvedValue({ id: "fork-1", name: "Variant 1", tripId: "trip-1" });

    await discardFork("fork-1");

    expect(requireForkAccessMock).toHaveBeenCalledWith("fork-1");
  });

  it("deletes the fork by id", async () => {
    forkDeleteMock.mockResolvedValue({ id: "fork-1", name: "Variant 1", tripId: "trip-1" });

    const res = await discardFork("fork-1");

    expect(res).toEqual({ success: true });
    expect(forkDeleteMock).toHaveBeenCalledWith({ where: { id: "fork-1" } });
  });

  it("logs DELETED FORK activity with the fork name from requireForkAccess", async () => {
    forkDeleteMock.mockResolvedValue({ id: "fork-1", name: "Variant 1", tripId: "trip-1" });

    await discardFork("fork-1");

    expect(recordActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "DELETED",
        entityType: "FORK",
        entityId: "fork-1",
        entityLabel: "Variant 1",
      }),
    );
  });

  it("revalidates both trip paths", async () => {
    forkDeleteMock.mockResolvedValue({ id: "fork-1", name: "Variant 1", tripId: "trip-1" });

    await discardFork("fork-1");

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  // Final review #2: a fork's Item-photo copies are their own Attachments
  // + blobs — discarding the fork must not orphan them.
  it("deletes the fork's ITEM attachments and schedules their blobs in the same transaction", async () => {
    forkDeleteMock.mockResolvedValue({ id: "fork-1", name: "Variant 1", tripId: "trip-1" });
    itemFindManyMock.mockResolvedValue([{ id: "fi-1" }, { id: "fi-2" }]);
    attachmentFindManyMock.mockResolvedValue([{ storageKey: "k-1" }, { storageKey: "k-2" }]);

    await discardFork("fork-1");

    expect(txMock).toHaveBeenCalled();
    expect(itemFindManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1", forkId: "fork-1" }, select: { id: true } });
    const where = { tripId: "trip-1", targetType: "ITEM", targetId: { in: ["fi-1", "fi-2"] } };
    expect(attachmentFindManyMock).toHaveBeenCalledWith({ where, select: { storageKey: true, smallKey: true } });
    expect(attachmentDeleteManyMock).toHaveBeenCalledWith({ where });
    expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(["k-1", "k-2"], expect.anything());
    // Tx-scoped (not the global db) so rows-gone and blobs-recorded commit together.
    expect(scheduleBlobDeletionMock.mock.calls[0][1]).toHaveProperty("attachment");
    expect(forkDeleteMock).toHaveBeenCalledWith({ where: { id: "fork-1" } });
  });

  it("touches no attachments when the fork has no Items", async () => {
    forkDeleteMock.mockResolvedValue({ id: "fork-1", name: "Variant 1", tripId: "trip-1" });

    await discardFork("fork-1");

    expect(attachmentDeleteManyMock).not.toHaveBeenCalled();
    expect(scheduleBlobDeletionMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// getComparison
// ---------------------------------------------------------------------------

describe("getComparison", () => {
  const tripRow = {
    id: "trip-1",
    name: "My Trip",
    startDate: "2026-10-01",
    hardEndDate: null,
    homeCurrency: "AUD",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    forksEnabled: true,
    roundTrip: false,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    members: [],
    stops: [],
  };
  /** Per-plan Stops a test sets; `readPlan` hands back PlanRows with them (empty otherwise). */
  let stopsByPlan: Record<string, unknown[]> = {};
  const rowsFor = (plan: string | null) =>
    planRows({
      trip: tripRow as never,
      plan,
      fork: plan ? { id: plan, name: plan } : null,
      stops: (stopsByPlan[plan ?? "real"] ?? []) as never,
      transports: [],
      accommodations: [],
      items: [],
      costs: [],
      exchangeRates: [],
    });

  beforeEach(() => {
    stopsByPlan = {};
    readPlanMock.mockImplementation(async (_tripId: string, _viewer: string | null, plan: string | null) => rowsFor(plan));
  });

  afterEach(() => {
    vi.clearAllMocks();
    requireTripAccessMock.mockResolvedValue({
      user: { id: "user-1" },
      membership: { role: "owner" },
    });
    forkFindManyMock.mockResolvedValue([]);
    computePlanMetricsMock.mockReturnValue({
      stopCount: 0,
      nightTotal: 0,
      countries: [],
      projectedEnd: null,
      hardEndState: "none",
      budgetHomeMinor: null,
      flagCounts: { warning: 0, info: 0 },
      transitMinutes: 0,
      drivingMinutes: 0,
      flightCount: 0,
      route: [],
      legs: [],
    });
  });

  describe("plan list structure", () => {
    it("returns real plan first (forkId null, named 'Real plan') when no forks exist", async () => {
      forkFindManyMock.mockResolvedValue([]);

      const result = await getComparison("trip-1");

      expect(result.plans).toHaveLength(1);
      expect(result.plans[0]).toMatchObject({ forkId: null, name: "Real plan" });
    });

    it("returns real plan then forks in sortOrder", async () => {
      forkFindManyMock.mockResolvedValue([
        { id: "fork-A", name: "Variant A", sortOrder: 0 },
        { id: "fork-B", name: "Variant B", sortOrder: 1 },
      ]);

      const result = await getComparison("trip-1");

      expect(result.plans).toHaveLength(3);
      expect(result.plans[0]).toMatchObject({ forkId: null, name: "Real plan" });
      expect(result.plans[1]).toMatchObject({ forkId: "fork-A", name: "Variant A" });
      expect(result.plans[2]).toMatchObject({ forkId: "fork-B", name: "Variant B" });
    });

    it("includes trip fields on the result", async () => {
      forkFindManyMock.mockResolvedValue([]);

      const result = await getComparison("trip-1");

      expect(result.trip).toMatchObject({ id: "trip-1", name: "My Trip" });
    });
  });

  describe("per-plan scoped loading", () => {
    it("reads the real plan through the Plan reader, for this viewer", async () => {
      forkFindManyMock.mockResolvedValue([]);

      await getComparison("trip-1");

      expect(readPlanMock).toHaveBeenCalledTimes(1);
      expect(readPlanMock).toHaveBeenCalledWith("trip-1", "user-1", null);
    });

    it("reads each fork's plan by its forkId", async () => {
      forkFindManyMock.mockResolvedValue([
        { id: "fork-A", name: "Variant A", sortOrder: 0 },
      ]);

      await getComparison("trip-1");

      expect(readPlanMock).toHaveBeenCalledWith("trip-1", "user-1", null);
      expect(readPlanMock).toHaveBeenCalledWith("trip-1", "user-1", "fork-A");
    });

    it("passes each plan's exchange rates to computePlanMetrics", async () => {
      const rates = [{ base: "EUR", quote: "AUD", rate: 1.6, manual: false, fetchedAt: new Date("2026-10-01") }];
      readPlanMock.mockImplementation(async (_t: string, _v: string | null, plan: string | null) => ({ ...rowsFor(plan), exchangeRates: rates }));
      forkFindManyMock.mockResolvedValue([]);

      await getComparison("trip-1");

      expect(computePlanMetricsMock).toHaveBeenCalledWith(expect.objectContaining({ exchangeRates: rates }));
    });
  });

  describe("metrics computation", () => {
    it("hands computePlanMetrics each Stop's raw zone (null stays null) and the plan's Travel-time lookup", async () => {
      stopsByPlan = { real: [{ id: "s-nozone", name: "Nowhere", country: null, nights: 2, sortOrder: 0, arriveDate: null, departDate: null, pinned: false, lat: null, lng: null, timezone: null, localTravelMode: null }] };
      forkFindManyMock.mockResolvedValue([]);

      await getComparison("trip-1");

      const input = computePlanMetricsMock.mock.calls[0][0];
      expect(input.stops[0].timezone).toBeNull();
      expect(input.travel).toBeInstanceOf(Map);
    });

    it("calls computePlanMetrics for each plan (real + each fork)", async () => {
      forkFindManyMock.mockResolvedValue([
        { id: "fork-A", name: "Variant A", sortOrder: 0 },
      ]);

      await getComparison("trip-1");

      expect(computePlanMetricsMock).toHaveBeenCalledTimes(2);
    });

    it("passes the correct trip fields to computePlanMetrics", async () => {
      forkFindManyMock.mockResolvedValue([]);

      await getComparison("trip-1");

      expect(computePlanMetricsMock).toHaveBeenCalledWith(
        expect.objectContaining({
          trip: expect.objectContaining({
            startDate: "2026-10-01",
            homeCurrency: "AUD",
            drivingWindingFactor: 1.3,
            drivingAvgSpeedKph: 80,
          }),
        }),
      );
    });

    it("passes the real plan's rows (forkId: null) to computePlanMetrics for index 0", async () => {
      const realStops = [
        {
          id: "s-real",
          name: "Sydney",
          country: "AU",
          nights: 3,
          sortOrder: 0,
          arriveDate: "2026-10-01",
          departDate: "2026-10-04",
          pinned: false,
          lat: -33.8,
          lng: 151.2,
          timezone: "Australia/Sydney",
        },
      ];
      // readPlan hands back the real stops for the real plan (forkId: null)
      stopsByPlan = { real: realStops };
      forkFindManyMock.mockResolvedValue([{ id: "fork-A", name: "Variant A", sortOrder: 0 }]);

      await getComparison("trip-1");

      expect(computePlanMetricsMock.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          stops: realStops,
        }),
      );
      expect(computePlanMetricsMock.mock.calls[1][0]).toEqual(expect.objectContaining({ stops: [] }));
    });

    it("puts computePlanMetrics result as the metrics field of each plan", async () => {
      const stubMetrics = {
        stopCount: 5,
        nightTotal: 14,
        countries: ["AU", "JP"],
        projectedEnd: "2026-10-15",
        hardEndState: "ok" as const,
        budgetHomeMinor: 300000,
        flagCounts: { warning: 1, info: 2 },
        transitMinutes: 120,
        drivingMinutes: 60,
        flightCount: 1,
        route: [],
        legs: [],
      };
      computePlanMetricsMock.mockReturnValue(stubMetrics);
      forkFindManyMock.mockResolvedValue([]);

      const result = await getComparison("trip-1");

      expect(result.plans[0].metrics).toEqual(stubMetrics);
    });
  });

  it("carries forksEnabled so the Compare page can gate on it", async () => {
    const result = await getComparison("trip-1");

    expect(result.trip.forksEnabled).toBe(true);
  });

  describe("auth", () => {
    it("calls requireTripAccess with tripId", async () => {
      forkFindManyMock.mockResolvedValue([]);

      await getComparison("trip-1");

      expect(requireTripAccessMock).toHaveBeenCalledWith("trip-1");
    });
  });

  it("measures every plan against the real plan's today (spec 2026-10-17 R7)", async () => {
    forkFindManyMock.mockResolvedValue([{ id: "fork-a", name: "Fork A" }]);
    stopsByPlan = { real: [{ id: "s-real", name: "Real", timezone: "Europe/Rome", arriveDate: "2026-10-01", departDate: "2026-10-04", sortOrder: 0, nights: null, pinned: false, country: null, lat: null, lng: null }] };
    await getComparison("trip-1");
    expect(tripTodayISOMock).toHaveBeenCalledWith([expect.objectContaining({ id: "s-real" })]);
    expect(computePlanMetricsMock).toHaveBeenCalledTimes(2);
    for (const call of computePlanMetricsMock.mock.calls) expect(call[0]).toEqual(expect.objectContaining({ today: "2026-09-20" }));
  });
});

// ---------------------------------------------------------------------------
// getPromotionPreview
// ---------------------------------------------------------------------------

describe("getPromotionPreview", () => {
  const tripRow = {
    id: "trip-1",
    name: "My Trip",
    startDate: "2026-10-01",
    hardEndDate: null,
    homeCurrency: "AUD",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
  };

  beforeEach(() => {
    tripFindUniqueMock.mockResolvedValue(tripRow);
    exchangeRateFindManyMock.mockResolvedValue([]);
    stopFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
  });

  describe("auth", () => {
    it("calls requireForkAccess with the forkId", async () => {
      await getPromotionPreview("fork-9");

      expect(requireForkAccessMock).toHaveBeenCalledWith("fork-9");
    });
  });

  it("counts Flags for both sides with the Trip's Hop modes", async () => {
    await getPromotionPreview("fork-9");

    const sides = computePlanMetricsMock.mock.calls.slice(-2).map(([input]) => input);
    expect(sides).toHaveLength(2);
    for (const input of sides) expect(input.hopModes).toBeInstanceOf(Map);
  });

  describe("Surprise (CONTEXT.md)", () => {
    it("reads through the visibility loader, so nothing inside a Surprise reaches the loss list", async () => {
      loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s-secret"] }));

      await getPromotionPreview("fork-9");

      expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("trip-1", "user-1");
      for (const forkId of [null, "fork-9"]) {
        expect(accommodationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ forkId, ...MARKER_WHERE.accommodation }),
        }));
        expect(itemFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ forkId, ...MARKER_WHERE.item }),
        }));
        expect(costFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ forkId, ...MARKER_WHERE.cost }),
        }));
      }
      expect(attachmentFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
        where: { tripId: "trip-1", ...MARKER_WHERE.attachment },
      }));
    });
  });

  it("selects each side's Cost Refund columns, so the promotion budget is net like the compare page", async () => {
    await getPromotionPreview("fork-9");

    for (const forkId of [null, "fork-9"]) {
      expect(costFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ forkId }),
        select: expect.objectContaining({ refundMinor: true, refundedAt: true }),
      }));
    }
  });

  describe("loss list: PAID_COST", () => {
    it("includes a PAID_COST entry for each cost with paidAt !== null in the real plan", async () => {
      costFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => {
        if (args.where.forkId === null) {
          return Promise.resolve([
            { id: "cost-paid", label: "Flight deposit", paidAt: "2026-05-01", paidMinor: 1000, costMinor: 1000, currency: "AUD", ownerType: "OTHER", ownerId: null },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList).toContainEqual(
        expect.objectContaining({ kind: "PAID_COST", label: expect.stringContaining("Flight deposit") }),
      );
    });

    it("labels a paid cost by its title and amount, and falls back to 'Untitled cost · amount' — never the id (LA-146)", async () => {
      costFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => {
        if (args.where.forkId === null) {
          return Promise.resolve([
            { id: "cmv5tglj9001265qoexnigkbw", label: "Hotel deposit", paidAt: "2026-05-01", paidMinor: 12050, costMinor: 24100, currency: "AUD", rateToHome: 1, ownerType: "OTHER", ownerId: null, category: null },
            { id: "cmv5tglj9001265qoexnigkbx", label: null, paidAt: "2026-05-02", paidMinor: null, costMinor: 9900, currency: "AUD", rateToHome: 1, ownerType: "OTHER", ownerId: null, category: null },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await getPromotionPreview("fork-9");

      const labels = result.lossList.filter((l) => l.kind === "PAID_COST").map((l) => l.label);
      expect(labels).toEqual([`Hotel deposit · ${formatMoney(12050, "AUD")}`, `Untitled cost · ${formatMoney(9900, "AUD")}`]);
      for (const label of labels) expect(label).not.toMatch(/cmv5tglj/);
    });

    it("the promotion loss list names a Cost paid in Home in Home", async () => {
      costFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => {
        if (args.where.forkId === null) {
          return Promise.resolve([
            { id: "c1", label: "Hotel", paidAt: "2026-05-01", paidMinor: 90512, paidCurrency: "AUD", costMinor: 55000, currency: "EUR", rateToHome: 1.65, ownerType: "OTHER", ownerId: null, category: null },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList.filter((l) => l.kind === "PAID_COST").map((l) => l.label)).toEqual([`Hotel · ${formatMoney(90512, "AUD")}`]);
    });

    it("does NOT include a PAID_COST entry for a cost with paidAt === null", async () => {
      costFindManyMock.mockResolvedValue([
        { id: "cost-unpaid", label: "Visa fee", paidAt: null, ownerType: "OTHER", ownerId: null },
      ]);

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList.filter((l) => l.kind === "PAID_COST")).toHaveLength(0);
    });
  });

  describe("loss list: CONFIRMATION", () => {
    it("includes a CONFIRMATION entry for an accommodation with confirmation !== null", async () => {
      accommodationFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => {
        if (args.where.forkId === null) {
          return Promise.resolve([
            { id: "acc-1", name: "Hotel Roma", confirmation: "CONF-123", stopId: "stop-1", checkIn: "2026-10-01", checkOut: "2026-10-04" },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList).toContainEqual(
        expect.objectContaining({ kind: "CONFIRMATION", label: expect.stringContaining("Hotel Roma") }),
      );
    });

    it("includes a CONFIRMATION entry for a transport with reference !== null", async () => {
      transportFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => {
        if (args.where.forkId === null) {
          return Promise.resolve([
            { id: "transport-1", mode: "FLIGHT", reference: "QF1", fromStopId: null, toStopId: null, depAt: null, arrAt: null },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList).toContainEqual(
        expect.objectContaining({ kind: "CONFIRMATION", label: expect.stringContaining("QF1") }),
      );
    });

    it("does NOT include a CONFIRMATION entry for accommodation with confirmation === null", async () => {
      accommodationFindManyMock.mockResolvedValue([
        { id: "acc-1", name: "Hotel Roma", confirmation: null, stopId: "stop-1", checkIn: "2026-10-01", checkOut: "2026-10-04" },
      ]);

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList.filter((l) => l.kind === "CONFIRMATION")).toHaveLength(0);
    });
  });

  describe("loss list: ATTACHMENT", () => {
    it("includes an ATTACHMENT entry for an attachment targeting a real-plan Stop", async () => {
      stopFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => {
        if (args.where.forkId === null) {
          return Promise.resolve([{ id: "stop-real-1", name: "Paris", country: "FR", nights: 3, sortOrder: 0, arriveDate: null, departDate: null, pinned: false, lat: null, lng: null, timezone: "UTC" }]);
        }
        return Promise.resolve([]);
      });
      attachmentFindManyMock.mockResolvedValue([
        { id: "att-1", filename: "paris-photo.jpg", targetType: "STOP", targetId: "stop-real-1" },
      ]);

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList).toContainEqual(
        expect.objectContaining({ kind: "ATTACHMENT", label: expect.stringContaining("paris-photo.jpg") }),
      );
    });

    // Final review #2: the fork carries its own copy of every Item photo,
    // so a real-plan Item's photo isn't a loss.
    it("does NOT list a real-plan Item's photo as a lost ATTACHMENT, but still lists its other attachments", async () => {
      itemFindManyMock.mockResolvedValue([
        { id: "item-real-1", stopId: null, date: "2026-10-02", photoAttachmentId: "att-photo" },
      ]);
      attachmentFindManyMock.mockResolvedValue([
        { id: "att-photo", filename: "photo.jpg", targetType: "ITEM", targetId: "item-real-1" },
        { id: "att-pdf", filename: "ticket.pdf", targetType: "ITEM", targetId: "item-real-1" },
      ]);

      const result = await getPromotionPreview("fork-9");

      const labels = result.lossList.filter((l) => l.kind === "ATTACHMENT").map((l) => l.label);
      expect(labels).toEqual(["ticket.pdf"]);
    });

    it("does NOT include an ATTACHMENT entry for an attachment targeting a fork entity", async () => {
      // Real-plan stop is stop-real-1, attachment targets stop-fork-1 (a fork stop, not real-plan)
      stopFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => {
        if (args.where.forkId === null) {
          return Promise.resolve([{ id: "stop-real-1", name: "Paris", country: "FR", nights: 3, sortOrder: 0, arriveDate: null, departDate: null, pinned: false, lat: null, lng: null, timezone: "UTC" }]);
        }
        return Promise.resolve([]);
      });
      attachmentFindManyMock.mockResolvedValue([
        { id: "att-2", filename: "fork-photo.jpg", targetType: "STOP", targetId: "stop-fork-1" },
      ]);

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList.filter((l) => l.kind === "ATTACHMENT")).toHaveLength(0);
    });

    it("does NOT include an ATTACHMENT with targetType TRIP (not a plan entity)", async () => {
      attachmentFindManyMock.mockResolvedValue([
        { id: "att-3", filename: "cover.jpg", targetType: "TRIP", targetId: "trip-1" },
      ]);

      const result = await getPromotionPreview("fork-9");

      expect(result.lossList.filter((l) => l.kind === "ATTACHMENT")).toHaveLength(0);
    });
  });

  describe("empty loss list", () => {
    it("returns an empty lossList when the real plan has no paid costs, confirmations, or relevant attachments", async () => {
      const result = await getPromotionPreview("fork-9");

      expect(result.lossList).toHaveLength(0);
    });
  });

  describe("deltas", () => {
    it("computes deltas via diffMetrics(realPlanMetrics, forkMetrics)", async () => {
      const stubDeltas = {
        stopCount: 2,
        nightTotal: -1,
        budgetHomeMinor: 5000,
        flagWarnings: 0,
        flagInfos: 1,
        transitMinutes: 0,
        drivingMinutes: 0,
        flightCount: 1,
        projectedEndDays: 3,
      };
      diffMetricsMock.mockReturnValue(stubDeltas);

      const result = await getPromotionPreview("fork-9");

      expect(result.deltas).toEqual(stubDeltas);
    });

    it("calls diffMetrics with realPlanMetrics as base and forkMetrics as variant", async () => {
      const realMetrics = { stopCount: 3, nightTotal: 7, countries: [], projectedEnd: null, hardEndState: "none" as const, budgetHomeMinor: null, flagCounts: { warning: 0, info: 0 }, transitMinutes: 0, drivingMinutes: 0, flightCount: 0, route: [], legs: [] };
      const forkMetrics = { stopCount: 5, nightTotal: 14, countries: [], projectedEnd: null, hardEndState: "none" as const, budgetHomeMinor: null, flagCounts: { warning: 0, info: 0 }, transitMinutes: 0, drivingMinutes: 0, flightCount: 0, route: [], legs: [] };

      // computePlanMetrics returns different values for each call
      computePlanMetricsMock
        .mockReturnValueOnce(realMetrics)  // first call = real plan
        .mockReturnValueOnce(forkMetrics); // second call = fork

      await getPromotionPreview("fork-9");

      expect(diffMetricsMock).toHaveBeenCalledWith(realMetrics, forkMetrics);
    });

    // M5: the preview's Flag delta must match Compare, so it reads the same
    // planning-Flag fields and the real plan's today on both sides.
    it("reads Compare's planning-Flag fields, parses Opening hours, and counts both sides from the real plan's today", async () => {
      const hours = '{"week":{"sun":[],"mon":[],"tue":[],"wed":[],"thu":[],"fri":[],"sat":[]},"seasons":[],"closed":["2026-10-02"]}';
      const realStops = [{ id: "s1", name: "Porto", country: "PT", nights: 3, sortOrder: 0, arriveDate: "2026-10-01", departDate: "2026-10-04", pinned: false, lat: null, lng: null, timezone: "Europe/Lisbon" }];
      stopFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => Promise.resolve(args.where.forkId === null ? realStops : []));
      itemFindManyMock.mockImplementation((args: { where: { forkId: string | null } }) => Promise.resolve([
        { id: `i-${args.where.forkId ?? "real"}`, stopId: "s1", date: "2026-10-02", startTime: null, endTime: null, lat: null, lng: null, category: "SIGHTSEEING",
          title: "Museum", openingHours: hours, slotTime: "12:00", arriveByMinutes: 15, bookingState: "TO_BOOK", bookBy: "2026-09-25" },
      ]));

      await getPromotionPreview("fork-9");

      for (const forkId of [null, "fork-9"]) {
        expect(itemFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ forkId }),
          select: expect.objectContaining({ title: true, openingHours: true, slotTime: true, arriveByMinutes: true, bookingState: true, bookBy: true, businessStatus: true, statusCheckedAt: true, skipped: true }),
        }));
        expect(transportFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ forkId }), select: expect.objectContaining({ bookingState: true, bookBy: true }),
        }));
        expect(accommodationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
          where: expect.objectContaining({ forkId }), select: expect.objectContaining({ bookingState: true, bookBy: true }),
        }));
      }
      expect(tripTodayISOMock).toHaveBeenCalledWith(realStops);
      expect(computePlanMetricsMock).toHaveBeenCalledTimes(2);
      for (const [input] of computePlanMetricsMock.mock.calls as [{ today?: string; items: { openingHours: unknown }[] }][]) {
        expect(input.today).toBe("2026-09-20");
        expect(input.items[0].openingHours).toEqual(expect.objectContaining({ closed: ["2026-10-02"] }));
      }
    });
  });
});

// ---------------------------------------------------------------------------
// promoteFork
// ---------------------------------------------------------------------------

describe("promoteFork", () => {
  beforeEach(() => {
    requireForkAccessMock.mockResolvedValue({
      user: { id: "user-1" },
      fork: { id: "fork-9", tripId: "trip-1", name: "Plan B" },
      trip: { id: "trip-1", startDate: "2026-10-01", endDate: "2026-10-14", forksEnabled: true },
    });
    // Reset to the owner default for every test in this describe (ARCH-DAT-1
    // tests below override it per-case) — matches requireForkAccessMock's own
    // reset above, so test order within this file can't leak a "member" role
    // override into an unrelated later test.
    requireTripAccessMock.mockResolvedValue({
      user: { id: "user-1", email: "owner@example.com" },
      membership: { role: "owner" },
    });
    computeTripPhaseMock.mockReturnValue("planning");
    tripFindUniqueMock.mockResolvedValue({
      id: "trip-1",
      startDate: "2026-10-01",
      endDate: "2026-10-14",
    });
  });

  describe("access control (ARCH-DAT-1)", () => {
    it("a plain Traveller cannot promote a Fork", async () => {
      requireForkAccessMock.mockResolvedValue({
        user: { id: "user-2", email: "traveller@example.com" },
        fork: { id: "fork-9", tripId: "trip-1", name: "Plan B" },
        trip: { id: "trip-1", startDate: "2026-10-01", endDate: "2026-10-14", forksEnabled: true },
      });
      requireTripAccessMock.mockResolvedValue({
        user: { id: "user-2", email: "traveller@example.com" },
        membership: { role: "member" },
      });

      const result = await promoteFork("fork-9");

      expect(result).toEqual({ success: false, errors: { _: [expect.any(String)] } });
      expect(txMock).not.toHaveBeenCalled();
    });

    it("the trip owner can promote a Fork", async () => {
      // beforeEach above already sets the owner default.
      const result = await promoteFork("fork-9");

      expect(result).toEqual({ success: true });
    });
  });

  describe("plan variants opt-in", () => {
    it("rejects promoting a dormant Fork when plan variants are off", async () => {
      requireForkAccessMock.mockResolvedValue({
        user: { id: "user-1", email: "owner@example.com" },
        fork: { id: "fork-9", tripId: "trip-1", name: "Plan B" },
        trip: { id: "trip-1", startDate: "2026-10-01", endDate: "2026-10-14", forksEnabled: false },
      });

      const result = await promoteFork("fork-9");

      expect(result).toEqual({ success: false, errors: { _: [expect.stringMatching(/what-if plans/i)] } });
      expect(txMock).not.toHaveBeenCalled();
    });
  });

  describe("phase gate", () => {
    it("rejects when the trip is in travelling phase", async () => {
      computeTripPhaseMock.mockReturnValue("travelling");
      assertForkingAllowedMock.mockImplementation(() => {
        throw new Error("What-if plans are only available before the trip starts.");
      });

      const result = await promoteFork("fork-9");

      expect(result).toEqual({ success: false, errors: { _: [expect.any(String)] } });
      expect(txMock).not.toHaveBeenCalled();
    });

    it("rejects when the trip is in past phase", async () => {
      computeTripPhaseMock.mockReturnValue("past");
      assertForkingAllowedMock.mockImplementation(() => {
        throw new Error("What-if plans are only available before the trip starts.");
      });

      const result = await promoteFork("fork-9");

      expect(result).toEqual({ success: false, errors: { _: [expect.any(String)] } });
      expect(txMock).not.toHaveBeenCalled();
    });

    it("succeeds in planning phase", async () => {
      computeTripPhaseMock.mockReturnValue("planning");

      const result = await promoteFork("fork-9");

      expect(result).toEqual({ success: true });
    });

    it("promote gates on the trip's own clock, not UTC", async () => {
      todayISOInZoneMock.mockReturnValue("2026-06-30");
      currentTripTimezoneMock.mockReturnValue("America/Los_Angeles");

      await promoteFork("fork-1");

      expect(currentTripTimezoneMock).toHaveBeenCalledWith([]);
      expect(todayISOInZoneMock).toHaveBeenCalledWith("America/Los_Angeles");
      expect(computeTripPhaseMock).toHaveBeenCalledWith(
        expect.objectContaining({ today: "2026-06-30" }),
      );
    });
  });

  describe("transaction: ordering and shape", () => {
    it("deletes old real-plan rows for each entity (step 1)", async () => {
      await promoteFork("fork-9");

      expect(stopDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1", forkId: null } });
      expect(chapterDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1", forkId: null } });
      expect(transportDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1", forkId: null } });
      expect(accommodationDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1", forkId: null } });
      // Items: PLAN PLACEMENTS only (ADR 0022: Stop OR date) — trip-wide
      // wishlist ideas (no stop, no date) survive.
      expect(itemDeleteManyMock).toHaveBeenCalledWith({
        where: {
          tripId: "trip-1",
          forkId: null,
          OR: [{ stopId: { not: null } }, { date: { not: null } }],
        },
      });
      // Costs: everything EXCEPT ITEM costs owned by surviving ideas.
      expect(costDeleteManyMock).toHaveBeenCalledWith({
        where: {
          tripId: "trip-1",
          forkId: null,
          NOT: { ownerType: "ITEM", ownerId: { in: [] } },
        },
      });
    });

    it("does NOT delete real-plan wishlist ideas (no stop, no date) — only plan placements", async () => {
      await promoteFork("fork-9");

      // The item deleteMany must be scoped to plan placements (Stop OR date), so
      // a both-null idea is never targeted for deletion. ADR 0022.
      expect(itemDeleteManyMock).toHaveBeenCalledWith({
        where: {
          tripId: "trip-1",
          forkId: null,
          OR: [{ stopId: { not: null } }, { date: { not: null } }],
        },
      });
      // It must NOT be the old unscoped shape that would nuke ideas too.
      expect(itemDeleteManyMock).not.toHaveBeenCalledWith({ where: { tripId: "trip-1", forkId: null } });
    });

    it("deletes a dateless stop-attached thing-to-do (stopId set, date null) as a plan placement", async () => {
      // ADR 0022: a dateless stop placement is a plan placement, so the delete
      // predicate must reach it via the `stopId: { not: null }` OR branch. We
      // assert the predicate shape (mock db can't evaluate row matching), which
      // includes the stopId branch that captures a date-null stop placement.
      await promoteFork("fork-9");

      const deleteCall = itemDeleteManyMock.mock.calls.find(
        (c) => c[0]?.where?.forkId === null && Array.isArray(c[0]?.where?.OR),
      );
      expect(deleteCall).toBeDefined();
      expect(deleteCall![0].where.OR).toContainEqual({ stopId: { not: null } });
    });

    it("preserves ITEM costs owned by surviving wishlist ideas", async () => {
      // Surviving ideas gathered inside the tx.
      itemFindManyMock.mockResolvedValue([{ id: "idea-1" }, { id: "idea-2" }]);

      await promoteFork("fork-9");

      // ADR 0022: ideas are gathered from real-plan items that are BOTH stopId
      // null AND date null — a dateless stop placement is NOT an idea.
      expect(itemFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tripId: "trip-1", forkId: null, stopId: null, date: null } }),
      );
      // Cost deleteMany excludes ITEM costs owned by those surviving ideas.
      expect(costDeleteManyMock).toHaveBeenCalledWith({
        where: {
          tripId: "trip-1",
          forkId: null,
          NOT: { ownerType: "ITEM", ownerId: { in: ["idea-1", "idea-2"] } },
        },
      });
    });

    it("gathers surviving ideas by the WISHLIST-IDEA predicate, NOT by date alone (a dateless stop placement must not be treated as a surviving idea)", async () => {
      await promoteFork("fork-9");

      // The idea-gather must use the both-null predicate. The OLD shape
      // (date: null only) would wrongly count a dateless stop placement as a
      // surviving idea and preserve its cost. Assert it is NOT used.
      expect(itemFindManyMock).not.toHaveBeenCalledWith(
        expect.objectContaining({ where: { tripId: "trip-1", forkId: null, date: null } }),
      );
    });

    it("retags promoted fork rows to forkId: null for each entity (step 2)", async () => {
      await promoteFork("fork-9");

      expect(stopUpdateManyMock).toHaveBeenCalledWith({ where: { forkId: "fork-9" }, data: { forkId: null } });
      expect(chapterUpdateManyMock).toHaveBeenCalledWith({ where: { forkId: "fork-9" }, data: { forkId: null } });
      expect(transportUpdateManyMock).toHaveBeenCalledWith({ where: { forkId: "fork-9" }, data: { forkId: null } });
      expect(accommodationUpdateManyMock).toHaveBeenCalledWith({ where: { forkId: "fork-9" }, data: { forkId: null } });
      expect(itemUpdateManyMock).toHaveBeenCalledWith({ where: { forkId: "fork-9" }, data: { forkId: null } });
      expect(costUpdateManyMock).toHaveBeenCalledWith({ where: { forkId: "fork-9" }, data: { forkId: null } });
    });

    // Final review #2: real-plan placements and every OTHER fork's Items go
    // away — their ITEM attachments (fork photo copies included) must too.
    it("deletes ITEM attachments of real-plan placements and other forks' Items, scheduling their blobs in the tx", async () => {
      itemFindManyMock.mockImplementation(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(Array.isArray(where.OR) && where.stopId === undefined && where.forkId === undefined
          ? [{ id: "real-1" }, { id: "other-fork-1" }]
          : []),
      );
      attachmentFindManyMock.mockResolvedValue([{ storageKey: "k-real" }, { storageKey: "k-other" }]);

      await promoteFork("fork-9");

      expect(itemFindManyMock).toHaveBeenCalledWith({
        where: {
          tripId: "trip-1",
          OR: [
            { forkId: null, OR: [{ stopId: { not: null } }, { date: { not: null } }] },
            { AND: [{ forkId: { not: null } }, { NOT: { forkId: "fork-9" } }] },
          ],
        },
        select: { id: true },
      });
      expect(attachmentDeleteManyMock).toHaveBeenCalledWith({
        where: { tripId: "trip-1", targetType: "ITEM", targetId: { in: ["real-1", "other-fork-1"] } },
      });
      expect(scheduleBlobDeletionMock).toHaveBeenCalledWith(["k-real", "k-other"], expect.anything());
    });

    it("deletes all forks for the trip (step 3)", async () => {
      await promoteFork("fork-9");

      expect(forkDeleteManyMock).toHaveBeenCalledWith({ where: { tripId: "trip-1" } });
    });

    it("deletes real-plan rows BEFORE retagging (step 1 precedes step 2)", async () => {
      const callOrder: string[] = [];
      stopDeleteManyMock.mockImplementation(() => { callOrder.push("delete"); return Promise.resolve({ count: 0 }); });
      stopUpdateManyMock.mockImplementation(() => { callOrder.push("update"); return Promise.resolve({ count: 0 }); });

      await promoteFork("fork-9");

      const deleteIdx = callOrder.indexOf("delete");
      const updateIdx = callOrder.indexOf("update");
      expect(deleteIdx).toBeLessThan(updateIdx);
    });

    it("retagging happens BEFORE fork deleteMany (step 2 precedes step 3)", async () => {
      const callOrder: string[] = [];
      stopUpdateManyMock.mockImplementation(() => { callOrder.push("update"); return Promise.resolve({ count: 0 }); });
      forkDeleteManyMock.mockImplementation(() => { callOrder.push("forkDelete"); return Promise.resolve({ count: 0 }); });

      await promoteFork("fork-9");

      const updateIdx = callOrder.indexOf("update");
      const forkDeleteIdx = callOrder.indexOf("forkDelete");
      expect(updateIdx).toBeLessThan(forkDeleteIdx);
    });

    it("runs inside a single db.$transaction call", async () => {
      await promoteFork("fork-9");

      expect(txMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("activity log", () => {
    it("records PROMOTED FORK activity with the fork name", async () => {
      await promoteFork("fork-9");

      expect(recordActivityMock).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: "trip-1",
          verb: "PROMOTED",
          entityType: "FORK",
          entityId: "fork-9",
          entityLabel: "Plan B",
        }),
      );
    });
  });

  describe("cache invalidation", () => {
    it("revalidates the core trip paths after promotion", async () => {
      await promoteFork("fork-9");

      expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
    });

    it("grows the soft end to the promoted plan inside the transaction, after the Forks are gone (F4)", async () => {
      growTripEndTxMock.mockResolvedValueOnce("2026-10-18");

      await promoteFork("fork-9");

      expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
      expect(forkDeleteManyMock.mock.invocationCallOrder[0]).toBeLessThan(growTripEndTxMock.mock.invocationCallOrder[0]);
      expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money", "trip");
    });

    it("a dated Trip keeps its start: no first-Stop read, no start write (F4)", async () => {
      await promoteFork("fork-9");

      expect(stopFindFirstMock).not.toHaveBeenCalled();
      expect(tripUpdateManyMock).not.toHaveBeenCalled();
    });

    it("a date-less Trip takes its start from the promoted plan's first scheduled arrival, then grows the end (F4)", async () => {
      requireForkAccessMock.mockResolvedValue({
        user: { id: "user-1" },
        fork: { id: "fork-9", tripId: "trip-1", name: "Plan B" },
        trip: { id: "trip-1", startDate: null, endDate: null, forksEnabled: true },
      });
      stopFindFirstMock.mockResolvedValueOnce({ arriveDate: "2026-11-03" });

      await promoteFork("fork-9");

      expect(stopFindFirstMock).toHaveBeenCalledWith({
        where: { tripId: "trip-1", forkId: null, arriveDate: { not: null } },
        orderBy: { arriveDate: "asc" },
        select: { arriveDate: true },
      });
      expect(tripUpdateManyMock).toHaveBeenCalledWith({
        where: { id: "trip-1", startDate: null },
        data: { startDate: "2026-11-03", roughMonth: null },
      });
      // After the retag (the promoted rows are the real plan), before the grow.
      expect(stopUpdateManyMock.mock.invocationCallOrder[0]).toBeLessThan(stopFindFirstMock.mock.invocationCallOrder[0]);
      expect(tripUpdateManyMock.mock.invocationCallOrder[0]).toBeLessThan(growTripEndTxMock.mock.invocationCallOrder[0]);
      // The header's date range moved even though the (mocked) grow didn't.
      expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money", "trip");
    });

    it("a date-less Trip whose promoted plan is all rough stays date-less (F4)", async () => {
      requireForkAccessMock.mockResolvedValue({
        user: { id: "user-1" },
        fork: { id: "fork-9", tripId: "trip-1", name: "Plan B" },
        trip: { id: "trip-1", startDate: null, endDate: null, forksEnabled: true },
      });
      stopFindFirstMock.mockResolvedValueOnce(null);

      await promoteFork("fork-9");

      expect(stopFindFirstMock).toHaveBeenCalled();
      expect(tripUpdateManyMock).not.toHaveBeenCalled();
      expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
      expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
    });
  });

  describe("auth", () => {
    it("calls requireForkAccess with the forkId", async () => {
      await promoteFork("fork-9");

      expect(requireForkAccessMock).toHaveBeenCalledWith("fork-9");
    });
  });
});

// ---------------------------------------------------------------------------
// moveFork
// ---------------------------------------------------------------------------

describe("moveFork", () => {
  beforeEach(() => {
    requireForkAccessMock.mockResolvedValue({
      user: { id: "user-1" },
      fork: { id: "fork-b", tripId: "trip-1", name: "Variant B" },
      trip: { id: "trip-1", startDate: null, endDate: null },
    });
    forkFindManyMock.mockResolvedValue([
      { id: "fork-a", sortOrder: 0 },
      { id: "fork-b", sortOrder: 1 },
      { id: "fork-c", sortOrder: 2 },
    ]);
  });

  it("swaps sortOrder with the left neighbour and records no activity", async () => {
    const res = await moveFork("fork-b", "left");
    expect(res).toEqual({ success: true });
    expect(forkUpdateMock).toHaveBeenCalledWith({ where: { id: "fork-b" }, data: { sortOrder: 0 } });
    expect(forkUpdateMock).toHaveBeenCalledWith({ where: { id: "fork-a" }, data: { sortOrder: 1 } });
    expect(recordActivityMock).not.toHaveBeenCalled();
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("is a no-op at the left edge", async () => {
    requireForkAccessMock.mockResolvedValue({
      user: { id: "user-1" }, fork: { id: "fork-a", tripId: "trip-1", name: "Variant A" },
      trip: { id: "trip-1", startDate: null, endDate: null },
    });
    const res = await moveFork("fork-a", "left");
    expect(res).toEqual({ success: true });
    expect(forkUpdateMock).not.toHaveBeenCalled();
  });

  it("is a no-op at the right edge", async () => {
    requireForkAccessMock.mockResolvedValue({
      user: { id: "user-1" }, fork: { id: "fork-c", tripId: "trip-1", name: "Variant C" },
      trip: { id: "trip-1", startDate: null, endDate: null },
    });
    const res = await moveFork("fork-c", "right");
    expect(res).toEqual({ success: true });
    expect(forkUpdateMock).not.toHaveBeenCalled();
  });

  it("is a no-op when the fork id is not found in the list", async () => {
    requireForkAccessMock.mockResolvedValue({
      user: { id: "user-1" }, fork: { id: "fork-x", tripId: "trip-1", name: "Ghost Fork" },
      trip: { id: "trip-1", startDate: null, endDate: null },
    });
    const res = await moveFork("fork-x", "left");
    expect(res).toEqual({ success: true });
    expect(forkUpdateMock).not.toHaveBeenCalled();
  });
});
