import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REFUND_MESSAGES } from "@/lib/money/refund";
import { PAID_CURRENCY_MESSAGE } from "@/lib/money/paid-currency";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

/**
 * Tests for transport server actions.
 *
 * Mocks: lib/db, lib/guards, next/cache, lib/money/fx
 */

const {
  requireTripAccessMock,
  requirePlanAccessMock,
  revalidateTripMock,
  geocodePlaceMock,
  transportFindUniqueMock,
  transportFindFirstMock,
  transportFindManyMock,
  transportCreateMock,
  transportUpdateMock,
  transportDeleteMock,
  stopFindManyMock,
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
  queryRawMock,
} = vi.hoisted(() => {
  const queryRawMock = vi.fn().mockResolvedValue([]);
  const costCreateMock = vi.fn().mockResolvedValue({ id: "cost-1" });
  const costUpdateMock = vi.fn().mockResolvedValue({ id: "cost-1" });
  const costDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
  const costFindManyMock = vi.fn().mockResolvedValue([]);
  const transportUpdateMock = vi.fn().mockResolvedValue({});
  const transportDeleteMock = vi.fn();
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
        $queryRaw: queryRawMock,
        transport: { update: transportUpdateMock, delete: transportDeleteMock },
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
    geocodePlaceMock: vi.fn().mockResolvedValue(null),
    transportFindUniqueMock: vi.fn(),
    transportFindFirstMock: vi.fn(),
    transportFindManyMock: vi.fn().mockResolvedValue([]),
    transportCreateMock: vi.fn(),
    transportUpdateMock,
    transportDeleteMock,
    stopFindManyMock: vi.fn().mockResolvedValue([]),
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
    queryRawMock,
  };
});

// requireTransportAccess is now a thin adapter over requireRowAccess
// (Task 4) — forward to the same transportFindUniqueMock/requireTripAccessMock
// every test already seeds, so existing mockResolvedValueOnce chains for the
// guard's own lookup keep working unchanged. Transport has no Surprise ref
// (unchanged behaviour), so there's no requireOutsideSurprise call to forward.
const requireRowAccessMock = vi.hoisted(() =>
  vi.fn(async () => {
    const row = await transportFindUniqueMock();
    // Mirror the real guard's load → notFound() short-circuit: this file
    // never mocks next/navigation, so reach for the real notFound(), which
    // throws the same Error (message/digest "NEXT_HTTP_ERROR_FALLBACK;404")
    // production does.
    if (!row) {
      const { notFound } = await import("next/navigation");
      notFound();
    }
    const { user, membership } = await requireTripAccessMock(row.tripId);
    return { row, user, membership, surpriseOf: null };
  }),
);
vi.mock("@/lib/guards", () => ({
  requireTripAccess: requireTripAccessMock,
  requirePlanAccess: requirePlanAccessMock,
  requireRowAccess: requireRowAccessMock,
}));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: revalidateTripMock }));
vi.mock("@/lib/geocode", () => ({
  geocodePlaceDetailed: geocodePlaceMock,
}));
vi.mock("@/lib/activity-record", () => ({ recordActivity: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/money/fx", () => ({
  resolveRateForTrip: resolveRateForTripMock,
  persistRate: persistRateMock,
}));
vi.mock("@/lib/db", () => ({
  db: {
    transport: {
      findUnique: transportFindUniqueMock,
      findFirst: transportFindFirstMock,
      findMany: transportFindManyMock,
      create: transportCreateMock,
      update: transportUpdateMock,
      delete: transportDeleteMock,
    },
    stop: {
      findMany: stopFindManyMock,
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

// F4: the rule itself is tested in lib/soft-end.test.ts and the integration
// tier; here only the wiring.
const growTripEndTxMock = vi.hoisted(() => vi.fn(async (): Promise<string | null> => null));
vi.mock("@/server/actions/trip-window", () => ({
  growTripEndTx: growTripEndTxMock,
  tripWindowScopes: (g: string | null) => (g ? ["trip"] : []),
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
  createTransport,
  updateTransport,
  setTransportArrival,
  deleteTransport,
  reorderTransports,
  saveTransportWithLayover,
} from "./transport";
import { isConnection, sameBooking, waitMinutes } from "@/lib/connections";
import { groupTransportsBySlot, HEAD_SLOT } from "@/lib/transport-anchor";
import { recordActivity } from "@/lib/activity-record";
import { transportTimeDisplay } from "@/lib/time-display";
import { endZones } from "@/lib/leg-zones";

const VALID_INPUT = {
  mode: "FLIGHT" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
  stopFindManyMock.mockResolvedValue([]);
  geocodePlaceMock.mockResolvedValue(null);
});

afterEach(() => {
  vi.clearAllMocks();
  requireTripAccessMock.mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  });
  stopFindManyMock.mockResolvedValue([]);
  geocodePlaceMock.mockResolvedValue(null);
});

// ---------------------------------------------------------------------------
// createTransport
// ---------------------------------------------------------------------------

describe("plan-scope: createTransport sortOrder", () => {
  it("computes sortOrder within the real plan only (forkId null)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    await createTransport("trip-1", VALID_INPUT);

    expect(transportFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tripId: "trip-1", forkId: null }),
      }),
    );
  });
});

describe("F4: a dated leg grows the soft end", () => {
  it("createTransport runs the rule for its plan after the write", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    await createTransport("trip-1", VALID_INPUT);

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
    expect(transportCreateMock.mock.invocationCallOrder[0]).toBeLessThan(growTripEndTxMock.mock.invocationCallOrder[0]);
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("createTransport revalidates the layout when the window grew", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });
    growTripEndTxMock.mockResolvedValueOnce("2026-12-12");

    await createTransport("trip-1", VALID_INPUT);

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money", "trip");
  });

  it("a Fork leg passes its Fork (the rule leaves the Trip window alone)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    await createTransport("trip-1", VALID_INPUT, "fork-9");

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", "fork-9");
  });

  it("updateTransport runs the rule for the leg's plan after the write", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1", forkId: null });
    transportUpdateMock.mockResolvedValue({ id: "t-1", tripId: "trip-1" });
    growTripEndTxMock.mockResolvedValueOnce("2026-12-12");

    await updateTransport("t-1", { mode: "FLIGHT" });

    expect(growTripEndTxMock).toHaveBeenCalledWith(expect.anything(), "trip-1", null);
    expect(transportUpdateMock.mock.invocationCallOrder[0]).toBeLessThan(growTripEndTxMock.mock.invocationCallOrder[0]);
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money", "trip");
  });
});

describe("plan-scope: createTransport stop FK validation", () => {
  it("fetches stop FK validation rows scoped to the real plan (forkId null)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    stopFindManyMock.mockResolvedValue([{ id: "stop-1", tripId: "trip-1", forkId: null }]);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    await createTransport("trip-1", { mode: "TRAIN", fromStopId: "stop-1" });

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ forkId: null }),
      }),
    );
  });
});

describe("plan-scope: createTransport with forkId", () => {
  it("creates a transport in the given fork with fork-scoped sortOrder", async () => {
    transportFindFirstMock.mockResolvedValue({ sortOrder: 2 });
    transportCreateMock.mockResolvedValue({ id: "t-9" });

    await createTransport("trip-1", VALID_INPUT, "fork-9");

    expect(transportFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1", forkId: "fork-9" }) }),
    );
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: "fork-9", sortOrder: 3 }),
    });
  });

  it("writes forkId: null on create when no forkId is passed (real plan)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-10" });

    await createTransport("trip-1", VALID_INPUT);

    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ forkId: null }),
    });
  });

  it("scopes stop FK validation to the given fork when forkId is provided", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    stopFindManyMock.mockResolvedValue([{ id: "stop-f", tripId: "trip-1", forkId: "fork-9" }]);
    transportCreateMock.mockResolvedValue({ id: "t-9" });

    await createTransport("trip-1", { mode: "TRAIN", fromStopId: "stop-f" }, "fork-9");

    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-9" }) }),
    );
  });

  it("rejects a stop from a different plan (real-plan stop when creating in a fork)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    // Stop exists but has forkId: null (real plan), not matching the fork we're creating in
    stopFindManyMock.mockResolvedValue([{ id: "stop-1", tripId: "trip-1", forkId: null }]);

    const result = await createTransport("trip-1", { mode: "TRAIN", fromStopId: "stop-1" }, "fork-9");

    expect(result.success).toBe(false);
    expect(transportCreateMock).not.toHaveBeenCalled();
  });
});

describe("createTransport", () => {
  it("creates a transport with sortOrder = 0 when none exist", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    const result = await createTransport("trip-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(transportCreateMock).toHaveBeenCalledOnce();
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tripId: "trip-1",
        mode: "FLIGHT",
        sortOrder: 0,
      }),
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("passes a Travel detail to the create", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-d" });
    await createTransport("trip-1", { ...VALID_INPUT, serviceNumber: "LH 2456" });
    expect(transportCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ serviceNumber: "LH 2456", seat: null }) });
  });

  it("stores a blank Travel detail as null", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-b" });
    await createTransport("trip-1", { ...VALID_INPUT, seat: "" });
    expect(transportCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({ seat: null }) });
  });

  it("a drive (CAR) with no reference is created No booking needed; with one, Booked; a chosen state is kept (I4)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-car" });
    await createTransport("trip-1", { ...VALID_INPUT, mode: "CAR", reference: undefined });
    expect(transportCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ mode: "CAR", bookingState: "NONE", bookingStateSet: false }) });
    await createTransport("trip-1", { ...VALID_INPUT, mode: "CAR", reference: "HERTZ-123" });
    expect(transportCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ bookingState: "BOOKED", bookingStateSet: false }) });
    await createTransport("trip-1", { ...VALID_INPUT, mode: "CAR", reference: undefined, bookingState: "TO_BOOK" });
    expect(transportCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ bookingState: "TO_BOOK", bookingStateSet: true }) });
    await createTransport("trip-1", { ...VALID_INPUT, mode: "TRAIN", reference: undefined });
    expect(transportCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ bookingState: "TO_BOOK", bookingStateSet: false }) });
  });

  it("sets sortOrder = max + 1 when transports exist", async () => {
    transportFindFirstMock.mockResolvedValue({ sortOrder: 3 });
    transportCreateMock.mockResolvedValue({ id: "t-2" });

    await createTransport("trip-1", VALID_INPUT);

    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ sortOrder: 4 }),
    });
  });

  it("calls requirePlanAccess for access check", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    await createTransport("trip-1", VALID_INPUT);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", undefined);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, transportCreateMock);
  });

  it("returns validation error and does not write for invalid mode", async () => {
    const result = await createTransport("trip-1", { mode: "ROCKET" as never });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.mode).toBeDefined();
    }
    expect(transportCreateMock).not.toHaveBeenCalled();
    expect(revalidateTripMock).not.toHaveBeenCalled();
  });

  it("validates that fromStopId belongs to the trip", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    // Stop belongs to a different trip
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", tripId: "other-trip" },
    ]);

    const result = await createTransport("trip-1", {
      mode: "TRAIN",
      fromStopId: "stop-1",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors._).toBeDefined();
    }
    expect(transportCreateMock).not.toHaveBeenCalled();
  });

  it("allows fromStopId when stop belongs to the same trip", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    stopFindManyMock.mockResolvedValue([{ id: "stop-1", tripId: "trip-1", forkId: null }]);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    const result = await createTransport("trip-1", {
      mode: "TRAIN",
      fromStopId: "stop-1",
    });

    expect(result.success).toBe(true);
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ fromStopId: "stop-1" }),
    });
  });

  it("geocodes both depPlace and arrPlace and stores all four coords", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });
    // dep first, then arr
    geocodePlaceMock
      .mockResolvedValueOnce({ lat: 51.5074, lng: -0.1278, placeId: "lhr-id" })
      .mockResolvedValueOnce({ lat: 48.8566, lng: 2.3522, placeId: "cdg-id" });

    const result = await createTransport("trip-1", {
      mode: "FLIGHT",
      depPlace: "London Heathrow",
      arrPlace: "Paris CDG",
    });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).toHaveBeenCalledTimes(2);
    expect(geocodePlaceMock).toHaveBeenNthCalledWith(1, "London Heathrow");
    expect(geocodePlaceMock).toHaveBeenNthCalledWith(2, "Paris CDG");
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        depLat: 51.5074,
        depLng: -0.1278,
        depPlaceId: "lhr-id",
        arrLat: 48.8566,
        arrLng: 2.3522,
        arrPlaceId: "cdg-id",
      }),
    });
  });

  it("only geocodes depPlace when arrPlace is absent; arrLat/arrLng are null", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });
    geocodePlaceMock.mockResolvedValueOnce({ lat: 51.5074, lng: -0.1278 });

    const result = await createTransport("trip-1", {
      mode: "TRAIN",
      depPlace: "London Euston",
    });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).toHaveBeenCalledOnce();
    expect(geocodePlaceMock).toHaveBeenCalledWith("London Euston");
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        depLat: 51.5074,
        depLng: -0.1278,
        arrLat: null,
        arrLng: null,
      }),
    });
  });

  it("a picked end stores its place ID and coordinates and looks nothing up", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    await createTransport("trip-1", { mode: "FLIGHT", depPlace: "Heathrow", depPlaceId: "lhr-id", depLat: 51.47, depLng: -0.45, arrPlace: "Paris CDG" });

    expect(geocodePlaceMock).toHaveBeenCalledTimes(1);
    expect(geocodePlaceMock).toHaveBeenCalledWith("Paris CDG");
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ depLat: 51.47, depLng: -0.45, depPlaceId: "lhr-id", arrPlaceId: null }),
    });
  });

  it("does not call geocode and stores null coords when neither place is set", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });

    const result = await createTransport("trip-1", VALID_INPUT);

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        depLat: null,
        depLng: null,
        arrLat: null,
        arrLng: null,
      }),
    });
  });

  it("still creates when geocode returns null for both places (null coords)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });
    geocodePlaceMock.mockResolvedValue(null);

    const result = await createTransport("trip-1", {
      mode: "FLIGHT",
      depPlace: "Unknown Dep",
      arrPlace: "Unknown Arr",
    });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).toHaveBeenCalledTimes(2);
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        depLat: null,
        depLng: null,
        arrLat: null,
        arrLng: null,
      }),
    });
  });

  it("records CREATED activity with entityLabel from depPlace", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1", mode: "FLIGHT", depPlace: "London Heathrow" });

    await createTransport("trip-1", { mode: "FLIGHT", depPlace: "London Heathrow" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "TRANSPORT", entityLabel: "London Heathrow" }),
    );
  });

  it("returns the new Transport's id", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-new" });
    expect(await createTransport("trip-1", VALID_INPUT)).toEqual({ success: true, id: "t-new" });
  });
});

// ---------------------------------------------------------------------------
// P0-1: wall-time strings are interpreted in the endpoint stop's timezone
// ---------------------------------------------------------------------------

describe("createTransport: wall-time tz interpretation (P0-1)", () => {
  it("stores a wall-time string interpreted in the from-stop's timezone", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    stopFindManyMock.mockResolvedValue([
      { id: "s-paris", tripId: "trip-1", forkId: null, timezone: "Europe/Paris" },
      { id: "s-rome", tripId: "trip-1", forkId: null, timezone: "Europe/Rome" },
    ]);
    transportCreateMock.mockResolvedValue({ id: "t-wt-1" });

    await createTransport("trip-1", {
      mode: "TRAIN",
      fromStopId: "s-paris",
      toStopId: "s-rome",
      depAt: "2026-07-01T08:00",
    });

    const createArg = transportCreateMock.mock.calls[0][0];
    expect(createArg.data.depAt.toISOString()).toBe("2026-07-01T06:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// updateTransport
// ---------------------------------------------------------------------------

describe("setTransportArrival", () => {
  const HELD = {
    id: "t-1", tripId: "trip-1", forkId: null, mode: "CAR",
    depAt: new Date("2026-12-04T23:00:00Z"), arrAt: new Date("2026-12-05T00:00:00Z"),
    fromStopId: "stop-a", toStopId: "stop-b", depIsHome: false, arrIsHome: false,
    depPlace: null, arrPlace: null, anchorStopId: null,
  };

  it("writes the arrival through the same save and leaves the departure alone", async () => {
    transportFindUniqueMock.mockResolvedValue(HELD);
    stopFindManyMock.mockResolvedValue([
      { id: "stop-a", tripId: "trip-1", forkId: null, timezone: "Australia/Brisbane" },
      { id: "stop-b", tripId: "trip-1", forkId: null, timezone: "Australia/Sydney" },
    ]);

    const result = await setTransportArrival("trip-1", "t-1", "2026-12-05T00:12:00.000Z");

    expect(result).toEqual({ ok: true });
    expect(transportUpdateMock).toHaveBeenCalledTimes(1);
    const data = transportUpdateMock.mock.calls[0][0].data;
    expect(data.arrAt).toEqual(new Date("2026-12-05T00:12:00.000Z"));
    expect(data.depAt).toEqual(HELD.depAt);
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("refuses a Transport that is not on this trip and writes nothing", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...HELD, tripId: "trip-2" });

    const result = await setTransportArrival("trip-1", "t-1", "2026-12-05T00:12:00.000Z");

    expect(result).toEqual({ error: expect.any(String) });
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });
});

describe("updateTransport", () => {
  it("updates and revalidates", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1" });
    transportUpdateMock.mockResolvedValue({});

    const result = await updateTransport("t-1", { mode: "TRAIN" });

    expect(result.success).toBe(true);
    expect(transportUpdateMock).toHaveBeenCalledWith({
      where: { id: "t-1" },
      data: expect.objectContaining({ mode: "TRAIN" }),
    });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("returns validation error and does not write", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1" });

    const result = await updateTransport("t-1", { mode: "INVALID" as never });

    expect(result.success).toBe(false);
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });

  it("checks access via requireTripAccess on the transport's tripId", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-2" });
    transportUpdateMock.mockResolvedValue({});

    await updateTransport("t-1", VALID_INPUT);

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-2");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, transportUpdateMock);
  });

  it("rejects with notFound and writes nothing when the transport doesn't exist", async () => {
    transportFindUniqueMock.mockResolvedValue(null);

    await expect(updateTransport("missing-transport", VALID_INPUT)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");

    expect(transportUpdateMock).not.toHaveBeenCalled();
  });

  it("records UPDATED activity with changes array", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "t-1", tripId: "trip-1" }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "t-1", mode: "FLIGHT", depPlace: "Heathrow" }); // before row
    transportUpdateMock.mockResolvedValue({ id: "t-1", mode: "TRAIN", depPlace: "Heathrow" });

    await updateTransport("t-1", { mode: "TRAIN" });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        verb: "UPDATED",
        entityType: "TRANSPORT",
        changes: expect.arrayContaining([expect.objectContaining({ field: "mode" })]),
      }),
    );
  });

  // I1 — a fork transport must validate its stops against the FORK plan.
  it("scopes stop FK validation to the transport's fork (fork transport → fork stops)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "ft-1", tripId: "trip-1", forkId: "fork-9" }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "ft-1", mode: "FLIGHT" }); // before row
    stopFindManyMock.mockResolvedValue([{ id: "stop-f", tripId: "trip-1", forkId: "fork-9" }]);
    transportUpdateMock.mockResolvedValue({ id: "ft-1", mode: "TRAIN" });

    const result = await updateTransport("ft-1", { mode: "TRAIN", fromStopId: "stop-f" });

    expect(result.success).toBe(true);
    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-9" }) }),
    );
  });

  it("rejects a fork transport pointing at a real-plan stop", async () => {
    // The guard and the held row both read this one row; the stop check then fails.
    transportFindUniqueMock.mockResolvedValue({ id: "ft-2", tripId: "trip-1", forkId: "fork-9" });
    // Fork scope returns no matching stop (the stop is real-plan, forkId null).
    stopFindManyMock.mockResolvedValue([]);

    const result = await updateTransport("ft-2", { mode: "TRAIN", fromStopId: "stop-real" });

    expect(result.success).toBe(false);
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });

  it("scopes stop FK validation to the real plan for a real-plan transport", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "rt-1", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "rt-1", mode: "FLIGHT" }); // before row
    stopFindManyMock.mockResolvedValue([{ id: "stop-r", tripId: "trip-1", forkId: null }]);
    transportUpdateMock.mockResolvedValue({ id: "rt-1", mode: "TRAIN" });

    const result = await updateTransport("rt-1", { mode: "TRAIN", fromStopId: "stop-r" });

    expect(result.success).toBe(true);
    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
  });
});

// ---------------------------------------------------------------------------
// P0-1: updateTransport wall-time tz interpretation
// ---------------------------------------------------------------------------

describe("updateTransport: wall-time tz interpretation (P0-1)", () => {
  it("converts a wall-time string via the NEW endpoint's timezone (not a stale/previous one)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-tz-1", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-tz-1", mode: "TRAIN" }); // before row
    stopFindManyMock.mockResolvedValue([
      { id: "s-sydney", tripId: "trip-1", forkId: null, timezone: "Australia/Sydney" },
    ]);
    transportUpdateMock.mockResolvedValue({ id: "tu-tz-1", mode: "TRAIN" });

    await updateTransport("tu-tz-1", {
      mode: "TRAIN",
      fromStopId: "s-sydney",
      depAt: "2026-07-01T08:00",
    });

    const updateArg = transportUpdateMock.mock.calls[0][0];
    expect(updateArg.data.depAt.toISOString()).toBe("2026-06-30T22:00:00.000Z"); // AEST = UTC+10
  });

  it("converts arrAt via the to-stop's zone, independent of a differently-zoned dep stop", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-tz-2", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-tz-2", mode: "TRAIN" }); // before row
    stopFindManyMock.mockResolvedValue([
      { id: "s-paris", tripId: "trip-1", forkId: null, timezone: "Europe/Paris" },
      { id: "s-tokyo", tripId: "trip-1", forkId: null, timezone: "Asia/Tokyo" },
    ]);
    transportUpdateMock.mockResolvedValue({ id: "tu-tz-2", mode: "TRAIN" });

    await updateTransport("tu-tz-2", {
      mode: "TRAIN",
      fromStopId: "s-paris",
      toStopId: "s-tokyo",
      depAt: "2026-07-01T08:00",
      arrAt: "2026-07-01T20:00",
    });

    const updateArg = transportUpdateMock.mock.calls[0][0];
    expect(updateArg.data.depAt.toISOString()).toBe("2026-07-01T06:00:00.000Z"); // Paris CEST = UTC+2
    expect(updateArg.data.arrAt.toISOString()).toBe("2026-07-01T11:00:00.000Z"); // Tokyo JST = UTC+9
  });

  it("interprets the dep wall time in the to-stop's zone on a home-departure leg (no from-stop)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-tz-3", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-tz-3", mode: "TRAIN" }); // before row
    stopFindManyMock.mockResolvedValue([
      { id: "s-paris", tripId: "trip-1", forkId: null, timezone: "Europe/Paris" },
    ]);
    transportUpdateMock.mockResolvedValue({ id: "tu-tz-3", mode: "TRAIN" });

    await updateTransport("tu-tz-3", {
      mode: "TRAIN",
      depIsHome: true,
      toStopId: "s-paris",
      depAt: "2026-07-01T08:00",
    });

    const updateArg = transportUpdateMock.mock.calls[0][0];
    expect(updateArg.data.depAt.toISOString()).toBe("2026-07-01T06:00:00.000Z"); // Paris CEST = UTC+2
  });
});

// ---------------------------------------------------------------------------
// Home-end wall times are read in the Trip's Home timezone
// ---------------------------------------------------------------------------

describe("Home-end wall times", () => {
  it("createTransport reads a Home departure in the Trip's Home zone", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "stop-dps", timezone: "Asia/Makassar", tripId: "trip-1", forkId: null }]);
    tripFindUniqueMock.mockResolvedValue({ homeTimezone: "Australia/Brisbane" });
    transportCreateMock.mockResolvedValue({ id: "t-home-1" });

    await createTransport("trip-1", { mode: "FLIGHT", depIsHome: true, toStopId: "stop-dps", depAt: "2026-12-04T17:50" });

    expect(transportCreateMock.mock.calls[0][0].data.depAt).toEqual(new Date("2026-12-04T07:50:00Z"));
  });

  it("falls back to the far end when the Trip has no Home zone", async () => {
    stopFindManyMock.mockResolvedValue([{ id: "stop-dps", timezone: "Asia/Makassar", tripId: "trip-1", forkId: null }]);
    tripFindUniqueMock.mockResolvedValue({ homeTimezone: null });
    transportCreateMock.mockResolvedValue({ id: "t-home-2" });

    await createTransport("trip-1", { mode: "FLIGHT", depIsHome: true, toStopId: "stop-dps", depAt: "2026-12-04T15:50" });

    expect(transportCreateMock.mock.calls[0][0].data.depAt).toEqual(new Date("2026-12-04T07:50:00Z"));
  });

  it("updateTransport reads a Home arrival in the Trip's Home zone", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-home-arr", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-home-arr", mode: "TRAIN" }); // before row
    stopFindManyMock.mockResolvedValue([
      { id: "stop-rome", tripId: "trip-1", forkId: null, timezone: "Europe/Rome" },
    ]);
    tripFindUniqueMock.mockResolvedValue({ homeTimezone: "Australia/Brisbane" });
    transportUpdateMock.mockResolvedValue({ id: "tu-home-arr", mode: "TRAIN" });

    await updateTransport("tu-home-arr", {
      mode: "TRAIN",
      fromStopId: "stop-rome",
      arrIsHome: true,
      arrAt: "2027-01-08T17:30",
    });

    const updateArg = transportUpdateMock.mock.calls[0][0];
    expect(updateArg.data.arrAt).toEqual(new Date("2027-01-08T07:30:00Z"));
  });

  describe("a stored point on a Home end", () => {
    const homeLeg = { id: "t-home", mode: "FLIGHT", depIsHome: true, depPlace: "Gold Coast (OOL)", toStopId: "stop-dps", arrIsHome: false };

    beforeEach(() => {
      transportFindUniqueMock
        .mockResolvedValueOnce({ id: "t-home", tripId: "trip-1", forkId: null }) // requireTransportAccess
        .mockResolvedValueOnce(homeLeg); // before row
      stopFindManyMock.mockResolvedValue([{ id: "stop-dps", tripId: "trip-1", forkId: null, timezone: "Asia/Makassar" }]);
      tripFindUniqueMock.mockResolvedValue({ homeTimezone: "Australia/Brisbane" });
      transportUpdateMock.mockResolvedValue(homeLeg);
    });

    it("survives an edit that does not mention it", async () => {
      await updateTransport("t-home", { depAt: "2026-12-04T17:50" });

      expect(transportUpdateMock.mock.calls[0][0].data).toMatchObject({ depIsHome: true, depPlace: "Gold Coast (OOL)" });
    });

    it("survives the form's save of the same Home end", async () => {
      await updateTransport("t-home", { depIsHome: true, depAt: "2026-12-04T17:50" });

      expect(transportUpdateMock.mock.calls[0][0].data).toMatchObject({ depIsHome: true, depPlace: "Gold Coast (OOL)" });
    });

    it("clears when the patch sends it empty", async () => {
      await updateTransport("t-home", { depPlace: null });

      expect(transportUpdateMock.mock.calls[0][0].data).toMatchObject({ depIsHome: true, depPlace: null });
    });
  });
});

describe("a place end's own zone", () => {
  const DPS = { id: "stop-dps", tripId: "trip-1", forkId: null, timezone: "Asia/Makassar" };
  const BKK = { arrPlace: "Bangkok (BKK)", arrPlaceId: "bkk-id", arrLat: 13.69, arrLng: 100.75 };

  beforeEach(() => {
    transportFindFirstMock.mockResolvedValue(null);
    stopFindManyMock.mockResolvedValue([DPS]);
    tripFindUniqueMock.mockResolvedValue({ homeTimezone: "Australia/Brisbane", homeCurrency: "AUD" });
    transportCreateMock.mockResolvedValue({ id: "t-zone" });
    transportUpdateMock.mockResolvedValue({ id: "t-zone" });
  });

  const created = () => transportCreateMock.mock.calls[0][0].data;
  const updated = () => transportUpdateMock.mock.calls[0][0].data;
  const heldLeg = (row: Record<string, unknown>) => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "t-zone", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "t-zone", mode: "FLIGHT", fromStopId: "stop-dps", ...row });
  };

  describe("createTransport", () => {
    it("a place end with coordinates and no Stop is saved with the zone at that point, and its time is read in it", async () => {
      await createTransport("trip-1", { mode: "FLIGHT", fromStopId: "stop-dps", ...BKK, arrAt: "2026-12-05T22:15" });

      expect(created()).toMatchObject({ depTimezone: null, arrTimezone: "Asia/Bangkok" });
      expect(created().arrAt.toISOString()).toBe("2026-12-05T15:15:00.000Z");
    });

    it("an end that is a Stop or Home stores no zone", async () => {
      await createTransport("trip-1", {
        mode: "FLIGHT",
        fromStopId: "stop-dps", depPlace: "Denpasar (DPS)", depPlaceId: "dps-id", depLat: -8.75, depLng: 115.17,
        arrIsHome: true, arrAt: "2026-12-05T22:15",
      });

      expect(created()).toMatchObject({ depTimezone: null, arrTimezone: null });
      expect(created().arrAt.toISOString()).toBe("2026-12-05T12:15:00.000Z");
    });

    describe("with the booking import's zone for an end with no Stop", () => {
      const OOL = { id: "stop-ool", tripId: "trip-1", forkId: null, timezone: "Australia/Brisbane" };
      const toDenpasar = { mode: "FLIGHT" as const, fromStopId: "stop-ool", arrPlace: "Denpasar (DPS)", arrAt: "2026-12-04T14:15" };

      it("a place it finds stores that place's zone and reads the typed time in it", async () => {
        stopFindManyMock.mockResolvedValue([OOL]);
        geocodePlaceMock.mockResolvedValue({ lat: -8.75, lng: 115.17, placeId: "dps-id" });

        await createTransport("trip-1", toDenpasar, undefined, { arrTimezone: "Asia/Jakarta" });

        expect(created()).toMatchObject({ arrTimezone: "Asia/Makassar" });
        expect(created().arrAt.toISOString()).toBe("2026-12-04T06:15:00.000Z");
      });

      const shownArrival = (row: { fromStopId?: string | null; arrAt: Date | null; arrTimezone?: string | null }) =>
        transportTimeDisplay({ depAt: null, arrAt: row.arrAt, ...endZones(row, (id) => (id === OOL.id ? OOL.timezone : null)) }).arr;

      it("a place it cannot find reads the typed time in the import's zone, stores that zone, and shows the typed time", async () => {
        stopFindManyMock.mockResolvedValue([OOL]);

        await createTransport("trip-1", toDenpasar, undefined, { arrTimezone: "Asia/Jakarta" });

        expect(created()).toMatchObject({ arrLat: null, arrTimezone: "Asia/Jakarta" });
        expect(created().arrAt.toISOString()).toBe("2026-12-04T07:15:00.000Z");
        expect(shownArrival(created())?.time).toBe("14:15");
      });

      it.each([
        ["a number", 7],
        ["an object", { zone: "Asia/Jakarta" }],
        ["a string that is not a zone", "Not/AZone"],
      ])("a non-string or invalid importZones value is ignored (%s)", async (_name, bad) => {
        stopFindManyMock.mockResolvedValue([OOL]);

        await createTransport("trip-1", toDenpasar, undefined, { arrTimezone: bad } as never);

        expect(created()).toMatchObject({ arrTimezone: null });
        expect(created().arrAt.toISOString()).toBe("2026-12-04T04:15:00.000Z");
      });
    });

    it("a place end with no coordinates stores no zone and borrows the other end's, as before", async () => {
      await createTransport("trip-1", { mode: "FLIGHT", fromStopId: "stop-dps", arrPlace: "Bangkok", arrAt: "2026-12-05T22:15" });

      expect(created()).toMatchObject({ arrLat: null, arrTimezone: null });
      expect(created().arrAt.toISOString()).toBe("2026-12-05T14:15:00.000Z");
    });
  });

  describe("updateTransport", () => {
    it("a place end with coordinates and no Stop is saved with the zone at that point, and its time is read in it", async () => {
      heldLeg({});

      await updateTransport("t-zone", { ...BKK, arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ depTimezone: null, arrTimezone: "Asia/Bangkok" });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T15:15:00.000Z");
    });

    it("an end that is a Stop or Home stores no zone", async () => {
      heldLeg({ depPlace: "Denpasar (DPS)", depLat: -8.75, depLng: 115.17, depPlaceId: "dps-id" });

      await updateTransport("t-zone", { arrIsHome: true, arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ depTimezone: null, arrTimezone: null });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T12:15:00.000Z");
    });

    it("a place end with no coordinates stores no zone and borrows the other end's, as before", async () => {
      heldLeg({});

      await updateTransport("t-zone", { arrPlace: "Bangkok", arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ arrLat: null, arrTimezone: null });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T14:15:00.000Z");
    });

    describe("updating an existing place end without changing its place keeps its stored zone null and its time where it was", () => {
      const legacy = { ...BKK, arrTimezone: null, arrAt: new Date("2026-12-05T14:15:00.000Z") };
      const shownArrival = (row: { arrAt: Date | null; arrTimezone?: string | null }) =>
        transportTimeDisplay({ depAt: null, arrAt: row.arrAt, ...endZones({ fromStopId: "stop-dps", ...row }, (id) => (id === "stop-dps" ? DPS.timezone : null)) }).arr;

      it.each([
        ["only the notes", { notes: "Window seat please" }],
        ["only the booking state (set_booking_state's patch)", { bookingState: "BOOKED" as const, bookBy: null }],
      ])("%s", async (_name, patch) => {
        heldLeg(legacy);

        await updateTransport("t-zone", patch);

        expect(updated().arrTimezone).toBeNull();
        expect(updated().arrAt.toISOString()).toBe("2026-12-05T14:15:00.000Z");
        expect(shownArrival(updated())).toEqual(shownArrival(legacy));
        expect(shownArrival(updated())?.time).toBe("22:15");
      });
    });

    it("a never-located place end keeps no zone on a save that changes nothing, even when the lookup now finds it", async () => {
      const neverLocated = { arrPlace: "Bangkok", arrLat: null, arrLng: null, arrTimezone: null, arrAt: new Date("2026-12-05T14:15:00.000Z") };
      heldLeg(neverLocated);
      geocodePlaceMock.mockResolvedValue({ lat: 13.69, lng: 100.75, placeId: "bkk-id" });
      const shown = (row: { arrAt: Date | null; arrTimezone?: string | null }) =>
        transportTimeDisplay({ depAt: null, arrAt: row.arrAt, ...endZones({ fromStopId: "stop-dps", ...row }, (id) => (id === "stop-dps" ? DPS.timezone : null)) }).arr;

      await updateTransport("t-zone", { notes: "Window seat please" });

      expect(updated().arrTimezone).toBeNull();
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T14:15:00.000Z");
      expect(shown(updated())).toEqual(shown(neverLocated));
    });

    it("changing only the place's text with no pick re-reads its zone from the looked-up point", async () => {
      heldLeg({ ...BKK, arrTimezone: "Asia/Bangkok" });
      geocodePlaceMock.mockResolvedValue({ lat: 1.36, lng: 103.99, placeId: "sin-id" });

      await updateTransport("t-zone", { arrPlace: "Singapore Changi", arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ arrTimezone: "Asia/Singapore" });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T14:15:00.000Z");
    });

    it("a pick at the saved coordinates with new text keeps the held zone", async () => {
      heldLeg({ ...BKK, arrTimezone: null });

      await updateTransport("t-zone", { arrPlace: "Suvarnabhumi Airport", arrPlaceId: "bkk-id", arrLat: 13.69, arrLng: 100.75, arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ arrPlace: "Suvarnabhumi Airport", arrTimezone: null });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T14:15:00.000Z");
    });

    it("changing a place end to a different place gives it the new place's zone and reads the submitted time in it", async () => {
      heldLeg({ ...BKK, arrTimezone: "Asia/Bangkok" });

      await updateTransport("t-zone", { arrPlace: "Singapore (SIN)", arrPlaceId: "sin-id", arrLat: 1.36, arrLng: 103.99, arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ arrTimezone: "Asia/Singapore" });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T14:15:00.000Z");
    });

    it("changing an end from a Stop to a place stores the place's zone", async () => {
      stopFindManyMock.mockResolvedValue([DPS, { id: "stop-bkk", tripId: "trip-1", forkId: null, timezone: "Asia/Bangkok" }]);
      heldLeg({ toStopId: "stop-bkk", arrTimezone: null });

      await updateTransport("t-zone", { toStopId: null, ...BKK, arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ toStopId: null, arrTimezone: "Asia/Bangkok" });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T15:15:00.000Z");
    });

    it("changing an end from a place to a Stop clears it", async () => {
      stopFindManyMock.mockResolvedValue([DPS, { id: "stop-bkk", tripId: "trip-1", forkId: null, timezone: "Asia/Bangkok" }]);
      heldLeg({ ...BKK, arrTimezone: "Asia/Bangkok" });

      await updateTransport("t-zone", { toStopId: "stop-bkk", arrPlace: null });

      expect(updated()).toMatchObject({ toStopId: "stop-bkk", arrTimezone: null });
    });

    it("re-saving a place end that already has a stored zone, place unchanged, keeps that zone", async () => {
      heldLeg({ ...BKK, arrLat: 13.690001, arrTimezone: "Asia/Bangkok" });

      await updateTransport("t-zone", { arrPlace: BKK.arrPlace, arrAt: "2026-12-05T22:15" });

      expect(updated()).toMatchObject({ arrTimezone: "Asia/Bangkok" });
      expect(updated().arrAt.toISOString()).toBe("2026-12-05T15:15:00.000Z");
    });

    it("clearing the place clears its zone", async () => {
      heldLeg({ ...BKK, arrTimezone: "Asia/Bangkok" });

      await updateTransport("t-zone", { toStopId: null, arrPlace: null });

      expect(updated()).toMatchObject({ arrPlace: null, arrLat: null, arrTimezone: null });
    });
  });
});

// ---------------------------------------------------------------------------
// deleteTransport
// ---------------------------------------------------------------------------

describe("deleteTransport", () => {
  it("deletes and revalidates", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1" });
    transportDeleteMock.mockResolvedValue({});

    const result = await deleteTransport("t-1");

    expect(result.success).toBe(true);
    expect(transportDeleteMock).toHaveBeenCalledWith({ where: { id: "t-1" } });
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("access-checks via transport's tripId", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-5" });
    transportDeleteMock.mockResolvedValue({});

    await deleteTransport("t-1");

    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-5");
    expectAccessCheckedBeforeWrite(requireRowAccessMock, transportDeleteMock);
  });

  it("records DELETED activity with the snapshotted label", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "t-1", tripId: "trip-1" }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "t-1", mode: "FLIGHT", reference: "BA490", depPlace: "Heathrow" }); // doomed label
    transportDeleteMock.mockResolvedValue({});

    await deleteTransport("t-1");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "TRANSPORT", entityLabel: "BA490" }),
    );
  });

  it("runs delete, cost cleanup and side-data cleanup in one transaction", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1", mode: "FLIGHT", reference: "BA490" });
    attachmentFindManyMock.mockResolvedValue([{ storageKey: "k1" }]);
    costFindManyMock.mockResolvedValue([]);

    const result = await deleteTransport("t-1");

    expect(result.success).toBe(true);
    expect(transactionMock).toHaveBeenCalledTimes(1); // one tx wraps it all
    expect(transportDeleteMock).toHaveBeenCalledWith({ where: { id: "t-1" } });
    expect(attachmentDeleteManyMock).toHaveBeenCalled(); // inside the tx
    expect(noteDeleteManyMock).toHaveBeenCalled();
  });

  it("converts the transport's paid cost to an Other cost", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1", mode: "FLIGHT", reference: "BA490" });
    costFindManyMock.mockResolvedValue([
      { id: "c1", paidMinor: 4000, paidAt: null, label: null, ownerType: "TRANSPORT", ownerId: "t-1" },
    ]);

    await deleteTransport("t-1");

    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { ownerType: "OTHER", ownerId: null, label: "BA490 (deleted)" },
    });
  });
});

// ---------------------------------------------------------------------------
// revalidation scope
// ---------------------------------------------------------------------------

describe("revalidation: plan scope", () => {
  it("deleteTransport revalidates the trip's plan scope (NAV-02: no longer layout-wide)", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-rv", tripId: "trip-rv", forkId: null });
    transportDeleteMock.mockResolvedValue({});

    await deleteTransport("t-rv");

    expect(revalidateTripMock).toHaveBeenCalledWith("trip-rv", "plan");
  });
});

// ---------------------------------------------------------------------------
// fork-silent: activity must NOT fire for fork-scoped mutations
// ---------------------------------------------------------------------------

describe("fork-silent: createTransport in a fork does NOT record activity", () => {
  it("does not call recordActivity when forkId is set (fork-scoped create)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "ft-1", mode: "FLIGHT" });

    await createTransport("trip-1", VALID_INPUT, "fork-x");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when forkId is null (real-plan create)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "rt-1", mode: "FLIGHT" });

    await createTransport("trip-1", VALID_INPUT);

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "CREATED", entityType: "TRANSPORT" }),
    );
  });
});

describe("fork-silent: updateTransport in a fork does NOT record activity", () => {
  it("does not call recordActivity when transport.forkId is non-null (fork-scoped update)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "ft-2", tripId: "trip-1", forkId: "fork-x" }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "ft-2", mode: "FLIGHT" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "ft-2", mode: "TRAIN" });

    await updateTransport("ft-2", { mode: "TRAIN" as const });

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when transport.forkId is null (real-plan update)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "rt-2", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "rt-2", mode: "FLIGHT" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "rt-2", mode: "TRAIN" });

    await updateTransport("rt-2", { mode: "TRAIN" as const });

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "UPDATED", entityType: "TRANSPORT" }),
    );
  });
});

describe("fork-silent: deleteTransport in a fork does NOT record activity", () => {
  it("does not call recordActivity when transport.forkId is non-null (fork-scoped delete)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "ft-3", tripId: "trip-1", forkId: "fork-x" }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "ft-3", mode: "FLIGHT", reference: null, depPlace: null }); // doomed label
    transportDeleteMock.mockResolvedValue({});

    await deleteTransport("ft-3");

    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("DOES call recordActivity when transport.forkId is null (real-plan delete)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "rt-3", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "rt-3", mode: "FLIGHT", reference: null, depPlace: null }); // doomed label
    transportDeleteMock.mockResolvedValue({});

    await deleteTransport("rt-3");

    expect(recordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "DELETED", entityType: "TRANSPORT" }),
    );
  });
});

// ---------------------------------------------------------------------------
// Inline cost: createTransport with cost fields
// ---------------------------------------------------------------------------

describe("createTransport: inline cost creation", () => {
  it("creates a Cost with ownerType TRANSPORT and the new transport id when costMinor+currency are provided", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-cost-1", mode: "FLIGHT" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });
    costFindManyMock.mockResolvedValue([]); // not called on create path but reset for clarity

    const result = await createTransport("trip-1", {
      mode: "FLIGHT",
      costMinor: 12000,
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
          ownerType: "TRANSPORT",
          ownerId: "t-cost-1",
          costMinor: 12000,
          currency: "EUR",
          rateToHome: 0.6,
        }),
      }),
    );
  });

  it("does NOT create a Cost when no costMinor is provided", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-no-cost", mode: "TRAIN" });

    await createTransport("trip-1", { mode: "TRAIN" });

    expect(transactionMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
  });

  it("snapshots rateToHome=1 when cost currency equals home currency", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-same-cur", mode: "BUS" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 1, persist: null });

    await createTransport("trip-1", {
      mode: "BUS",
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
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-persist", mode: "FLIGHT" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({
      rate: 0.55,
      persist: { base: "USD", quote: "AUD", rate: 0.55 },
    });

    await createTransport("trip-1", {
      mode: "FLIGHT",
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
// Inline cost: updateTransport with cost fields
// ---------------------------------------------------------------------------

describe("updateTransport: inline cost update/create", () => {
  it("creates a Cost when transport has 0 existing costs and costMinor is provided", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-1", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-1", mode: "FLIGHT" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "tu-1", mode: "TRAIN" });
    costFindManyMock.mockResolvedValue([]); // 0 existing costs
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });

    const result = await updateTransport("tu-1", {
      mode: "TRAIN",
      costMinor: 7500,
      currency: "EUR",
    });

    expect(result.success).toBe(true);
    expect(costCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerType: "TRANSPORT",
          ownerId: "tu-1",
          costMinor: 7500,
          currency: "EUR",
        }),
      }),
    );
  });

  it("updates the existing Cost when transport has exactly 1 cost and costMinor is provided", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-2", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-2", mode: "FLIGHT" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "tu-2", mode: "FLIGHT" });
    costFindManyMock.mockResolvedValue([
      { id: "existing-cost-1", ownerType: "TRANSPORT", ownerId: "tu-2" },
    ]); // exactly 1 existing cost
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.65, persist: null });

    const result = await updateTransport("tu-2", {
      mode: "FLIGHT",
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
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-2b", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "tu-2b", mode: "FLIGHT" });
    transportUpdateMock.mockResolvedValue({ id: "tu-2b", mode: "FLIGHT" });
    costFindManyMock.mockResolvedValue([
      { id: "existing-cost-2b", ownerType: "TRANSPORT", ownerId: "tu-2b" },
    ]);
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.65, persist: null });

    const result = await updateTransport("tu-2b", {
      mode: "FLIGHT",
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

  it("refuses cost fields when transport has >1 existing costs (CostEditor authoritative)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-3", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-3", mode: "FLIGHT" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "tu-3", mode: "FLIGHT" });
    costFindManyMock.mockResolvedValue([
      { id: "c-a", ownerType: "TRANSPORT", ownerId: "tu-3" },
      { id: "c-b", ownerType: "TRANSPORT", ownerId: "tu-3" },
    ]); // >1 costs

    const result = await updateTransport("tu-3", {
      mode: "FLIGHT",
      costMinor: 5000,
      currency: "AUD",
    });

    // Deviation 9 (card 3.L): refused for every caller, not silently skipped.
    expect(result).toMatchObject({ success: false, errors: { costMinor: [expect.stringMatching(/more than one Cost/)] } });
    expect(transportUpdateMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
    // Transaction should not be called for cost when >1 costs
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("does NOT create or update costs when costMinor is absent (even with 0 existing costs)", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-4", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-4", mode: "FLIGHT" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "tu-4", mode: "TRAIN" });
    costFindManyMock.mockResolvedValue([]); // 0 existing costs

    await updateTransport("tu-4", { mode: "TRAIN" });

    expect(transactionMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });
});

describe("updateTransport: the inline Cost's paid currency", () => {
  const owning = () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-pc", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "tu-pc", mode: "FLIGHT" });
    transportUpdateMock.mockResolvedValue({ id: "tu-pc", mode: "FLIGHT" });
    costFindManyMock.mockResolvedValue([
      { id: "cost-pc", costMinor: 55_000, currency: "EUR", paidMinor: null, paidAt: null, paidCurrency: null, refundMinor: null, refundedAt: null },
    ]);
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });
  };

  it("editing a Cost with no paid currency, paid and naming none, writes no paid currency", async () => {
    owning();

    const result = await updateTransport("tu-pc", { mode: "FLIGHT", costMinor: 55_000, currency: "EUR", paidMinor: 55_000, paidAt: "2026-06-01" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing a Cost with no paid currency to another currency, paid and naming none, writes no paid currency", async () => {
    owning();

    const result = await updateTransport("tu-pc", { mode: "FLIGHT", costMinor: 8_000_000, currency: "JPY", paidMinor: 8_000_000, paidAt: "2026-06-01" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ currency: "JPY" });
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });
});

describe("updateTransport (PATCH, ADR 0075)", () => {
  const row = {
    id: "t1", tripId: "trip-1", forkId: null,
    mode: "TRAIN", fromStopId: "stop-a", toStopId: "stop-b", anchorStopId: "stop-a", depIsHome: false, arrIsHome: false,
    depPlace: "Roma Termini", arrPlace: null, depAt: new Date("2026-05-04T08:00:00Z"), arrAt: new Date("2026-05-04T11:00:00Z"),
    reference: "FR 9512", notes: null, bookingState: "BOOKED", bookingStateSet: false, bookBy: null,
  };
  beforeEach(() => {
    transportFindUniqueMock.mockResolvedValue(row); // guard row, then the held row
    stopFindManyMock.mockResolvedValue([
      { id: "stop-a", tripId: "trip-1", forkId: null, timezone: "Europe/Rome" },
      { id: "stop-b", tripId: "trip-1", forkId: null, timezone: "Europe/Rome" },
    ]);
    transportUpdateMock.mockResolvedValue({ ...row });
  });

  it("a reference-only patch keeps both ends, the anchor and the instants, reading the row once", async () => {
    await updateTransport("t1", { reference: "FR 9514" });
    expect(transportUpdateMock).toHaveBeenCalledWith({ where: { id: "t1" }, data: expect.objectContaining({
      fromStopId: "stop-a", toStopId: "stop-b", anchorStopId: "stop-a", depPlace: "Roma Termini",
      depAt: new Date("2026-05-04T08:00:00Z"), arrAt: new Date("2026-05-04T11:00:00Z"), reference: "FR 9514",
    }) });
    expect(transportFindUniqueMock).toHaveBeenCalledTimes(2); // guard + held row; auditedUpdate does not re-read
  });

  it("a Travel details patch writes the one it names and keeps the others", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, seat: "32A" });
    await updateTransport("t1", { gate: "B14" });
    expect(transportUpdateMock).toHaveBeenCalledWith({ where: { id: "t1" }, data: expect.objectContaining({ gate: "B14", seat: "32A" }) });
  });

  it("a blank Travel detail in a patch clears it", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, gate: "B14" });
    await updateTransport("t1", { gate: "" });
    expect(transportUpdateMock).toHaveBeenCalledWith({ where: { id: "t1" }, data: expect.objectContaining({ gate: null }) });
  });

  it("an unchanged point calls no lookup and keeps its place", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, depLat: 41.9, depLng: 12.5, depPlaceId: "termini-id" });
    await updateTransport("t1", { reference: "FR 9514" });
    await updateTransport("t1", { mode: "TRAIN", fromStopId: "stop-a", depPlace: "Roma Termini", toStopId: "stop-b", arrPlace: "" });
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    for (const [call] of transportUpdateMock.mock.calls) {
      expect(call.data).toMatchObject({ depLat: 41.9, depLng: 12.5, depPlaceId: "termini-id", arrLat: null, arrLng: null, arrPlaceId: null });
    }
  });

  it("a changed point is looked up and replaces its place; the other end is kept", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, depLat: 41.9, depLng: 12.5, depPlaceId: "termini-id", arrPlace: "Napoli Centrale", arrLat: 40.85, arrLng: 14.27, arrPlaceId: "napoli-id" });
    geocodePlaceMock.mockResolvedValue({ lat: 41.87, lng: 12.51, placeId: "tiburtina-id" });
    await updateTransport("t1", { depPlace: "Roma Tiburtina" });
    expect(geocodePlaceMock).toHaveBeenCalledTimes(1);
    expect(geocodePlaceMock).toHaveBeenCalledWith("Roma Tiburtina");
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      depLat: 41.87, depLng: 12.51, depPlaceId: "tiburtina-id", arrLat: 40.85, arrLng: 14.27, arrPlaceId: "napoli-id",
    }) }));
  });

  it("a picked point is stored and looks nothing up", async () => {
    await updateTransport("t1", { depPlace: "Roma Tiburtina", depPlaceId: "tiburtina-id", depLat: 41.87, depLng: 12.51 });
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      depPlace: "Roma Tiburtina", depLat: 41.87, depLng: 12.51, depPlaceId: "tiburtina-id",
    }) }));
  });

  it("a Home end clears its place ID", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, depLat: 41.9, depLng: 12.5, depPlaceId: "termini-id" });
    await updateTransport("t1", { depIsHome: true, fromStopId: null, depPlace: null });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      depIsHome: true, depPlace: null, depLat: null, depLng: null, depPlaceId: null,
    }) }));
  });

  it("explicit null clears the notes and the departure point", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, notes: "coach 4" });
    await updateTransport("t1", { notes: null, depPlace: null });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      notes: null, depPlace: null, depLat: null, depLng: null, fromStopId: "stop-a",
    }) }));
  });

  it("costMinor-only on a paid owned Cost keeps it paid (passes the real transportSchema)", async () => {
    costFindManyMock.mockResolvedValue([{ id: "c1", costMinor: 20000, currency: "GBP", paidMinor: 20000, paidAt: new Date("2026-03-01T00:00:00Z") }]);
    const r = await updateTransport("t1", { costMinor: 21000 });
    expect(r).toEqual({ success: true });
    expect(costFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { ownerType: "TRANSPORT", ownerId: "t1" } }));
    expect(costUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c1" }, data: expect.objectContaining({
      costMinor: 21000, currency: "GBP", paidMinor: 20000, paidAt: new Date("2026-03-01"),
    }) }));
  });

  it("refuses a book-by date on a leg set to No booking needed, and writes nothing (spec R2)", async () => {
    const r = await updateTransport("t1", { bookingState: "NONE", bookBy: "2027-05-01" });
    expect(r).toEqual({ success: false, errors: { bookBy: ["A book-by date is only for something still to book."] } });
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });

  it("a malformed book-by date is refused by the schema", async () => {
    const r = await updateTransport("t1", { bookingState: "TO_BOOK", bookBy: "May 1" });
    expect(r).toMatchObject({ success: false, errors: { bookBy: [expect.any(String)] } });
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });

  it("a mode change on an unchosen leg re-derives its state: TRAIN to CAR with no reference is No booking needed (I4)", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, reference: null, bookingState: "TO_BOOK" });
    expect(await updateTransport("t1", { mode: "CAR" })).toEqual({ success: true });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ mode: "CAR", bookingState: "NONE", bookingStateSet: false }) }));
    transportUpdateMock.mockClear();
    transportFindUniqueMock.mockResolvedValue({ ...row, mode: "CAR", reference: null, bookingState: "NONE" });
    await updateTransport("t1", { mode: "TRAIN" });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ bookingState: "TO_BOOK", bookingStateSet: false }) }));
  });

  it("a mode change keeps a state the Traveller chose (I4)", async () => {
    transportFindUniqueMock.mockResolvedValue({ ...row, reference: null, bookingState: "TO_BOOK", bookingStateSet: true });
    await updateTransport("t1", { mode: "CAR" });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ bookingState: "TO_BOOK", bookingStateSet: true }) }));
  });

  it("an endpoint refusal writes nothing", async () => {
    const r = await updateTransport("t1", { depIsHome: true, fromStopId: "stop-c" });
    expect(r.success).toBe(false);
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Home base endpoint: createTransport
// ---------------------------------------------------------------------------

describe("createTransport: home base departure", () => {
  it("persists depIsHome=true and skips geocoding depPlace, nulls fromStopId/depPlace/depLat/depLng", async () => {
    requireTripAccessMock.mockResolvedValue({ tripId: "t1", userId: "u1" });
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "tr1", mode: "FLIGHT" });
    // depIsHome clears fromStopId, so no stop FK validation for dep side.
    // toStopId "s1" must pass validation.
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "t1", forkId: null }]);

    const result = await createTransport("t1", { mode: "FLIGHT", depIsHome: true, toStopId: "s1" });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          depIsHome: true,
          fromStopId: null,
          depPlace: null,
          depLat: null,
          depLng: null,
        }),
      }),
    );
  });

  it("persists arrIsHome=true and skips geocoding arrPlace, nulls toStopId/arrPlace/arrLat/arrLng", async () => {
    requireTripAccessMock.mockResolvedValue({ tripId: "t1", userId: "u1" });
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "tr2", mode: "FLIGHT" });
    // arrIsHome clears toStopId, so no stop FK validation for arr side.
    // fromStopId "s1" must pass validation.
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "t1", forkId: null }]);

    const result = await createTransport("t1", { mode: "FLIGHT", fromStopId: "s1", arrIsHome: true, arrPlace: "should be ignored" });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          arrIsHome: true,
          toStopId: null,
          arrPlace: null,
          arrLat: null,
          arrLng: null,
        }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// Home base endpoint: updateTransport
// ---------------------------------------------------------------------------

describe("updateTransport: home base departure", () => {
  it("persists depIsHome=true and skips geocoding depPlace, nulls fromStopId/depPlace/depLat/depLng", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tr1", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tr1", mode: "FLIGHT" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "tr1", mode: "FLIGHT" });
    // depIsHome clears fromStopId; toStopId "s1" must pass FK validation.
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "trip-1", forkId: null }]);

    const result = await updateTransport("tr1", { mode: "FLIGHT", depIsHome: true, toStopId: "s1" });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          depIsHome: true,
          fromStopId: null,
          depPlace: null,
          depLat: null,
          depLng: null,
        }),
      }),
    );
  });

  it("persists arrIsHome=true and skips geocoding arrPlace, nulls toStopId/arrPlace/arrLat/arrLng", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tr2", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tr2", mode: "FLIGHT", toStopId: "s2", arrPlace: "Gare du Nord" }); // before snapshot
    transportUpdateMock.mockResolvedValue({ id: "tr2", mode: "FLIGHT" });
    // arrIsHome clears the held toStopId/arrPlace; fromStopId "s1" must pass FK validation.
    stopFindManyMock.mockResolvedValue([{ id: "s1", tripId: "trip-1", forkId: null }]);

    const result = await updateTransport("tr2", { mode: "FLIGHT", fromStopId: "s1", arrIsHome: true });

    expect(result.success).toBe(true);
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          arrIsHome: true,
          toStopId: null,
          arrPlace: null,
          arrLat: null,
          arrLng: null,
        }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// anchorStopId: createTransport persists anchorStopId and validates it
// ---------------------------------------------------------------------------

describe("anchorStopId: createTransport round-trips and validates", () => {
  it("persists anchorStopId when a valid stop is provided", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    // stops: stopA (from) and stopB (anchor)
    stopFindManyMock.mockResolvedValue([
      { id: "stop-a", tripId: "trip-1", forkId: null },
      { id: "stop-b", tripId: "trip-1", forkId: null },
    ]);
    transportCreateMock.mockResolvedValue({ id: "t-anchor-1", mode: "FLIGHT" });

    const result = await createTransport("trip-1", {
      mode: "FLIGHT",
      fromStopId: "stop-a",
      anchorStopId: "stop-b",
    });

    expect(result.success).toBe(true);
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ anchorStopId: "stop-b" }),
    });
  });

  it("rejects anchorStopId from a different trip (cross-trip stop)", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    // stopFindMany returns empty (no stops matching the given IDs in this plan)
    stopFindManyMock.mockResolvedValue([]);

    const result = await createTransport("trip-1", {
      mode: "FLIGHT",
      anchorStopId: "stop-other-trip",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors._).toBeDefined();
    }
    expect(transportCreateMock).not.toHaveBeenCalled();
  });

  it("null anchorStopId round-trips as null in create", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    stopFindManyMock.mockResolvedValue([]);
    transportCreateMock.mockResolvedValue({ id: "t-no-anchor", mode: "TRAIN" });

    const result = await createTransport("trip-1", { mode: "TRAIN" });

    expect(result.success).toBe(true);
    expect(transportCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ anchorStopId: null }),
    });
  });
});

describe("anchorStopId: updateTransport persists anchorStopId and validates it", () => {
  it("persists anchorStopId when a valid stop is provided on update", async () => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tu-anchor", tripId: "trip-1", forkId: null }) // requireTransportAccess
      .mockResolvedValueOnce({ id: "tu-anchor", mode: "FLIGHT" }); // before snapshot
    stopFindManyMock.mockResolvedValue([
      { id: "stop-a", tripId: "trip-1", forkId: null },
      { id: "stop-b", tripId: "trip-1", forkId: null },
    ]);
    transportUpdateMock.mockResolvedValue({ id: "tu-anchor", mode: "FLIGHT" });

    const result = await updateTransport("tu-anchor", {
      mode: "FLIGHT",
      fromStopId: "stop-a",
      anchorStopId: "stop-b",
    });

    expect(result.success).toBe(true);
    expect(transportUpdateMock).toHaveBeenCalledWith({
      where: { id: "tu-anchor" },
      data: expect.objectContaining({ anchorStopId: "stop-b" }),
    });
  });

  it("rejects anchorStopId from a different trip on update", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "tu-bad-anchor", tripId: "trip-1", forkId: null });
    // No matching stops — the anchor stop belongs to another trip
    stopFindManyMock.mockResolvedValue([]);

    const result = await updateTransport("tu-bad-anchor", {
      mode: "FLIGHT",
      anchorStopId: "stop-other-trip",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors._).toBeDefined();
    }
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// reorderTransports
// ---------------------------------------------------------------------------

describe("reorderTransports", () => {
  it("writes anchorStopId and sortOrder for each item", async () => {
    // Two legs in trip-1, both anchored to stop-a; reorder moves leg-2 to stop-b
    transportFindManyMock.mockResolvedValue([
      { id: "leg-1", tripId: "trip-1", forkId: null },
      { id: "leg-2", tripId: "trip-1", forkId: null },
    ]);

    const items = [
      { id: "leg-1", anchorStopId: "stop-a", sortOrder: 0 },
      { id: "leg-2", anchorStopId: "stop-b", sortOrder: 0 },
    ];

    const result = await reorderTransports("trip-1", items);

    expect(result.success).toBe(true);
    // transaction called with a callback
    expect(transactionMock).toHaveBeenCalled();
    // transport.update called inside tx for each item
    expect(transportUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "leg-1" },
        data: expect.objectContaining({ anchorStopId: "stop-a", sortOrder: 0 }),
      }),
    );
    expect(transportUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "leg-2" },
        data: expect.objectContaining({ anchorStopId: "stop-b", sortOrder: 0 }),
      }),
    );
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan");
  });

  it("returns success: true with empty items (no-op)", async () => {
    const result = await reorderTransports("trip-1", []);
    expect(result.success).toBe(true);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("rejects a leg from another trip", async () => {
    // leg-bad belongs to trip-2, not trip-1
    transportFindManyMock.mockResolvedValue([
      { id: "leg-good", tripId: "trip-1", forkId: null },
      // leg-bad is NOT in the result (it belongs to another trip)
    ]);

    const items = [
      { id: "leg-good", anchorStopId: "stop-a", sortOrder: 0 },
      { id: "leg-bad", anchorStopId: "stop-a", sortOrder: 1 },
    ];

    const result = await reorderTransports("trip-1", items);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.id).toBeDefined();
    }
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("calls requirePlanAccess for auth check", async () => {
    transportFindManyMock.mockResolvedValue([
      { id: "leg-1", tripId: "trip-1", forkId: null },
    ]);
    const items = [{ id: "leg-1", anchorStopId: "stop-a", sortOrder: 0 }];

    await reorderTransports("trip-1", items);

    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", undefined);
    expectAccessCheckedBeforeWrite(requirePlanAccessMock, transportUpdateMock);
  });

  it("scopes the findMany query to the given forkId", async () => {
    transportFindManyMock.mockResolvedValue([
      { id: "leg-f", tripId: "trip-1", forkId: "fork-9" },
    ]);
    const items = [{ id: "leg-f", anchorStopId: "stop-a", sortOrder: 0 }];

    await reorderTransports("trip-1", items, "fork-9");

    expect(transportFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ forkId: "fork-9" }),
      }),
    );
  });

  it("locks the WHOLE plan's transports FOR UPDATE in id order (ADR 0007)", async () => {
    // Previously reorderTransports took no lock at all.
    transportFindManyMock.mockResolvedValue([
      { id: "leg-1", tripId: "trip-1", forkId: null },
    ]);
    const items = [{ id: "leg-1", anchorStopId: "stop-a", sortOrder: 0 }];

    await reorderTransports("trip-1", items);

    expect(queryRawMock).toHaveBeenCalled();
    const lockSql = queryRawMock.mock.calls
      .map((c: unknown[]) => (c[0] as string[]).join("?"))
      .find((s: string) => s.includes("FOR UPDATE"));
    expect(lockSql).toBeDefined();
    expect(lockSql).toContain('FROM "Transport"');
    expect(lockSql).toContain('"tripId" =');
    expect(lockSql).toContain('ORDER BY "id" ASC');
  });
});

describe("Transport ends know their country and Region", () => {
  const row = {
    id: "t1", tripId: "trip-1", forkId: null,
    mode: "TRAIN", fromStopId: null, toStopId: null, anchorStopId: null, depIsHome: false, arrIsHome: false,
    depPlace: "Munich Hbf", arrPlace: "Salzburg Hbf", depAt: null, arrAt: null,
    reference: null, notes: null, bookingState: "TO_BOOK", bookingStateSet: false, bookBy: null,
    depLat: 48.14, depLng: 11.56, depPlaceId: "muc-id", depCountryCode: "de", depRegion: "Bavaria",
    arrLat: 47.81, arrLng: 13.05, arrPlaceId: "szg-id", arrCountryCode: "at", arrRegion: "Salzburg",
  };

  it("a picked end stores its country and Region", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });
    await createTransport("trip-1", {
      mode: "TRAIN",
      depPlace: "Munich Hbf", depPlaceId: "muc-id", depLat: 48.14, depLng: 11.56, depCountryCode: "DE", depRegion: "Bavaria",
      arrPlace: "Salzburg Hbf", arrPlaceId: "szg-id", arrLat: 47.81, arrLng: 13.05, arrCountryCode: "at", arrRegion: "Salzburg",
    });
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({
      depCountryCode: "de", depRegion: "Bavaria", arrCountryCode: "at", arrRegion: "Salzburg",
    }) });
  });

  it("a typed end takes its country and Region from the lookup", async () => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-1" });
    geocodePlaceMock.mockResolvedValue({ lat: 48.14, lng: 11.56, placeId: "muc-id", countryCode: "DE", region: "Bavaria" });
    await createTransport("trip-1", { mode: "TRAIN", depPlace: "Munich Hbf" });
    expect(transportCreateMock).toHaveBeenCalledWith({ data: expect.objectContaining({
      depCountryCode: "de", depRegion: "Bavaria", arrCountryCode: null, arrRegion: null,
    }) });
  });

  it("a held end keeps its country and Region, looking nothing up", async () => {
    transportFindUniqueMock.mockResolvedValue(row);
    transportUpdateMock.mockResolvedValue({ ...row });
    await updateTransport("t1", { reference: "RJ 63" });
    expect(geocodePlaceMock).not.toHaveBeenCalled();
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      depCountryCode: "de", depRegion: "Bavaria", arrCountryCode: "at", arrRegion: "Salzburg",
    }) }));
  });

  it("a changed end replaces its country and Region; the other end is kept", async () => {
    transportFindUniqueMock.mockResolvedValue(row);
    transportUpdateMock.mockResolvedValue({ ...row });
    await updateTransport("t1", {
      depPlace: "Zurich HB", depPlaceId: "zrh-id", depLat: 47.38, depLng: 8.54, depCountryCode: "ch", depRegion: "Zurich",
    });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      depCountryCode: "ch", depRegion: "Zurich", arrCountryCode: "at", arrRegion: "Salzburg",
    }) }));
  });

  it("a changed typed end the lookup cannot find clears its country and Region", async () => {
    transportFindUniqueMock.mockResolvedValue(row);
    transportUpdateMock.mockResolvedValue({ ...row });
    geocodePlaceMock.mockResolvedValue(null);
    await updateTransport("t1", { depPlace: "Somewhere vague" });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      depCountryCode: null, depRegion: null, arrCountryCode: "at", arrRegion: "Salzburg",
    }) }));
  });

  it("a Home end stores no country or Region", async () => {
    transportFindUniqueMock.mockResolvedValue(row);
    transportUpdateMock.mockResolvedValue({ ...row });
    await updateTransport("t1", { depIsHome: true, fromStopId: null, depPlace: null });
    expect(transportUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      depIsHome: true, depCountryCode: null, depRegion: null, arrCountryCode: "at", arrRegion: "Salzburg",
    }) }));
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-2" });
    await createTransport("trip-1", { mode: "FLIGHT", arrIsHome: true, arrPlace: "x", arrPlaceId: "p", arrLat: 1, arrLng: 2, arrCountryCode: "at", arrRegion: "Salzburg" });
    expect(transportCreateMock).toHaveBeenLastCalledWith({ data: expect.objectContaining({ arrIsHome: true, arrCountryCode: null, arrRegion: null }) });
  });
});

describe("updateTransport: a Refund on the inline Cost", () => {
  const refundedCost = {
    id: "rc1", costMinor: 20000, currency: "EUR", paidMinor: 20000, paidAt: new Date("2026-04-01T00:00:00Z"),
    refundMinor: 5000, refundedAt: null,
  };
  beforeEach(() => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "tr1", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "tr1", mode: "FLIGHT" });
    transportUpdateMock.mockResolvedValue({ id: "tr1", mode: "FLIGHT" });
    costFindManyMock.mockResolvedValue([refundedCost]);
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 1, persist: null });
  });

  it("un-paying it fails the save with the unpay message and writes neither the Transport nor the Cost", async () => {
    const r = await updateTransport("tr1", { mode: "FLIGHT", costMinor: 20000, currency: "EUR", paidAt: null });
    expect(r).toEqual({ success: false, errors: { _: ["Remove the refund before marking this unpaid."] } });
    expect(transportUpdateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });

  it("an amount-only edit leaves the refund columns out of the Cost write", async () => {
    const r = await updateTransport("tr1", { mode: "FLIGHT", costMinor: 21000, currency: "EUR" });
    expect(r.success).toBe(true);
    const data = costUpdateMock.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("refundMinor");
    expect(data).not.toHaveProperty("refundedAt");
  });
});

describe("deleteTransport with refund answers", () => {
  const paidCost = { id: "c1", paidMinor: 20000, paidAt: new Date("2026-06-01"), label: null, ownerType: "TRANSPORT", ownerId: "t-1" };

  it("refuses a cost that is not this owner's, and deletes nothing", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1", mode: "FLIGHT", reference: "BA490" });
    costFindManyMock.mockResolvedValue([]);

    const result = await deleteTransport("t-1", [{ costId: "not-mine", refundMinor: 100, refundedAt: null }]);

    expect(result).toEqual({ success: false, errors: { _: [REFUND_MESSAGES.notThisThing] } });
    expect(transportDeleteMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
    expect(costDeleteManyMock).not.toHaveBeenCalled();
  });

  it("refuses more than was paid, and deletes nothing", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1", mode: "FLIGHT", reference: "BA490" });
    costFindManyMock.mockResolvedValue([paidCost]);

    const result = await deleteTransport("t-1", [{ costId: "c1", refundMinor: 25000, refundedAt: null }]);

    expect(result).toEqual({ success: false, errors: { _: [REFUND_MESSAGES.tooMuch] } });
    expect(transportDeleteMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });

  it("deletes and passes a valid answer through to the converted cost", async () => {
    transportFindUniqueMock.mockResolvedValue({ id: "t-1", tripId: "trip-1", mode: "FLIGHT", reference: "BA490" });
    costFindManyMock.mockResolvedValue([paidCost, { ...paidCost, id: "c2", paidMinor: null, paidAt: null }]);

    const result = await deleteTransport("t-1", [{ costId: "c1", refundMinor: 15000, refundedAt: "2026-07-02" }]);

    expect(result.success).toBe(true);
    expect(transportDeleteMock).toHaveBeenCalledWith({ where: { id: "t-1" } });
    expect(costUpdateMock).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: {
        ownerType: "OTHER",
        ownerId: null,
        label: "BA490 (cancelled)",
        costMinor: 20000,
        refundMinor: 15000,
        refundedAt: new Date("2026-07-02"),
      },
    });
    expect(costDeleteManyMock).toHaveBeenCalledWith({ where: { id: { in: ["c2"] } } });
  });
});

describe("saveTransportWithLayover", () => {
  const DPS = { id: "stop-dps", tripId: "trip-1", forkId: null, timezone: "Asia/Makassar" };
  const MUC = { id: "stop-muc", tripId: "trip-1", forkId: null, timezone: "Europe/Berlin" };
  const JOURNEY = {
    mode: "FLIGHT" as const,
    fromStopId: "stop-dps",
    toStopId: "stop-muc",
    anchorStopId: "stop-dps",
    depAt: "2026-12-05T19:00",
    arrAt: "2026-12-06T06:45",
    reference: "ABC123",
    carrier: "Thai Airways",
    serviceNumber: "TG 432",
    seat: "12A",
  };
  const LAYOVER = {
    place: "Bangkok (BKK)",
    placeId: "bkk",
    lat: 13.69,
    lng: 100.7501,
    landAt: "2026-12-05T22:15",
    leaveAt: "2026-12-06T00:50",
    serviceNumber: "TG 924",
    seat: "44J",
  };

  type Row = Record<string, unknown> & { id: string; sortOrder: number };
  let committed: Map<string, Row>;
  let createdCount: number;
  const txCreateMock = vi.fn();
  const txUpdateMock = vi.fn();
  const txUpdateManyMock = vi.fn();
  const originalTransaction = transactionMock.getMockImplementation();
  const originalFindUnique = transportFindUniqueMock.getMockImplementation();

  const rows = () => [...committed.values()].sort((a, b) => a.sortOrder - b.sortOrder);
  const transportCreatedId = () => `t-new-${++createdCount}`;

  beforeEach(() => {
    committed = new Map();
    createdCount = 0;
    stopFindManyMock.mockResolvedValue([DPS, MUC]);
    tripFindUniqueMock.mockResolvedValue({ homeTimezone: "Australia/Brisbane", homeCurrency: "AUD" });
    transportFindUniqueMock.mockImplementation(async (args?: { where: { id: string } }) => committed.get(args?.where.id ?? "t-edit") ?? null);
    transportFindManyMock.mockImplementation(async (args?: { where?: { id?: { not?: string } } }) =>
      [...committed.values()].filter((r) => r.id !== args?.where?.id?.not));
    txCreateMock.mockReset();
    txUpdateMock.mockReset();
    txUpdateManyMock.mockReset();
    transactionMock.mockImplementation(async (arg: unknown) => {
      if (typeof arg !== "function") return originalTransaction!(arg);
      const draft = new Map([...committed].map(([id, row]) => [id, { ...row }]));
      txCreateMock.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: transportCreatedId(), ...data } as Row;
        draft.set(row.id, row);
        return row;
      });
      txUpdateMock.mockImplementation(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = { ...draft.get(where.id)!, ...data };
        draft.set(where.id, row);
        return row;
      });
      txUpdateManyMock.mockImplementation(async ({ where, data }: { where: { sortOrder: { gt: number } }; data: { sortOrder: { increment: number } } }) => {
        let count = 0;
        for (const row of draft.values()) {
          if (row.sortOrder > where.sortOrder.gt) {
            row.sortOrder += data.sortOrder.increment;
            count++;
          }
        }
        return { count };
      });
      const tx = {
        $queryRaw: vi.fn(async () => [...draft.values()].map(({ id, sortOrder }) => ({ id, sortOrder }))),
        transport: {
          create: txCreateMock,
          update: txUpdateMock,
          updateMany: txUpdateManyMock,
          findMany: vi.fn(async () => [...draft.values()].map((row) => ({ ...row }))),
        },
        cost: { create: costCreateMock, update: costUpdateMock },
      };
      const out = await (arg as (tx: unknown) => unknown)(tx);
      committed = draft;
      return out;
    });
  });

  afterEach(() => {
    transactionMock.mockImplementation(originalTransaction!);
    if (originalFindUnique) transportFindUniqueMock.mockImplementation(originalFindUnique);
    else transportFindUniqueMock.mockReset();
    transportFindManyMock.mockReset();
    transportFindManyMock.mockResolvedValue([]);
  });

  const EXISTING: Row = {
    id: "t-edit", tripId: "trip-1", forkId: null, mode: "FLIGHT",
    fromStopId: "stop-dps", toStopId: "stop-muc", anchorStopId: "stop-dps", depIsHome: false, arrIsHome: false,
    depPlace: null, arrPlace: null, depPlaceId: null, arrPlaceId: null, depLat: null, depLng: null, arrLat: null, arrLng: null,
    depCountryCode: null, depRegion: null, arrCountryCode: null, arrRegion: null, depTimezone: null, arrTimezone: null,
    depAt: new Date("2026-12-05T11:00:00Z"), arrAt: new Date("2026-12-06T05:45:00Z"),
    reference: "ABC123", notes: "Window seat please", carrier: "Thai Airways", serviceNumber: "TG 432", seat: "12A",
    terminal: null, gate: null, coach: null, platform: null,
    bookingState: "BOOKED", bookingStateSet: false, bookBy: null, nothingToAttach: false, sortOrder: 3,
  };

  it("adding a journey with a layover saves two Transports", async () => {
    const result = await saveTransportWithLayover({ tripId: "trip-1" }, JOURNEY, LAYOVER);

    expect(result).toEqual({ success: true, firstId: "t-new-1", secondId: "t-new-2" });
    const first = committed.get("t-new-1")!;
    const second = committed.get("t-new-2")!;
    expect(first).toMatchObject({
      tripId: "trip-1", forkId: null, mode: "FLIGHT",
      fromStopId: "stop-dps", toStopId: null, arrIsHome: false,
      arrPlace: "Bangkok (BKK)", arrPlaceId: "bkk", arrLat: 13.69, arrLng: 100.7501,
      depTimezone: null, arrTimezone: "Asia/Bangkok",
      serviceNumber: "TG 432", seat: "12A",
    });
    expect((first.depAt as Date).toISOString()).toBe("2026-12-05T11:00:00.000Z");
    expect((first.arrAt as Date).toISOString()).toBe("2026-12-05T15:15:00.000Z");
    expect(second).toMatchObject({
      tripId: "trip-1", forkId: null,
      fromStopId: null, depIsHome: false, toStopId: "stop-muc",
      depPlace: "Bangkok (BKK)", depPlaceId: "bkk", depLat: 13.69, depLng: 100.7501,
      depTimezone: "Asia/Bangkok", arrTimezone: null,
      serviceNumber: "TG 924", seat: "44J",
      reference: first.reference, carrier: first.carrier, mode: first.mode, anchorStopId: first.anchorStopId,
      bookingState: first.bookingState, bookingStateSet: first.bookingStateSet, bookBy: first.bookBy,
      notes: null, terminal: null, gate: null,
    });
    expect((second.depAt as Date).toISOString()).toBe("2026-12-05T17:50:00.000Z");
    expect((second.arrAt as Date).toISOString()).toBe("2026-12-06T05:45:00.000Z");
    expect(second.sortOrder).toBe(first.sortOrder + 1);
    const leg = (r: Row) => r as unknown as Parameters<typeof isConnection>[0];
    expect(isConnection(leg(first), leg(second))).toBe(true);
    expect(sameBooking(leg(first), leg(second))).toBe(true);
    expect(transportCreateMock).not.toHaveBeenCalled();
    expect(transportUpdateMock).not.toHaveBeenCalled();
  });

  it("looks the layover up once when it was typed rather than picked", async () => {
    geocodePlaceMock.mockResolvedValue({ lat: 13.69, lng: 100.7501, placeId: "bkk-found", countryCode: "TH", region: "Bangkok" });

    await saveTransportWithLayover({ tripId: "trip-1" }, JOURNEY, { ...LAYOVER, placeId: undefined, lat: undefined, lng: undefined });

    expect(geocodePlaceMock).toHaveBeenCalledTimes(1);
    const [first, second] = [committed.get("t-new-1")!, committed.get("t-new-2")!];
    expect(first).toMatchObject({ arrPlaceId: "bkk-found", arrLat: 13.69, arrLng: 100.7501, arrCountryCode: "th", arrRegion: "Bangkok", arrTimezone: "Asia/Bangkok" });
    expect(second).toMatchObject({ depPlaceId: "bkk-found", depLat: 13.69, depLng: 100.7501, depCountryCode: "th", depRegion: "Bangkok", depTimezone: "Asia/Bangkok" });
  });

  it("in a What-if plan both Transports are saved in that plan, and nothing is recorded", async () => {
    stopFindManyMock.mockResolvedValue([{ ...DPS, forkId: "fork-1" }, { ...MUC, forkId: "fork-1" }]);

    const result = await saveTransportWithLayover({ tripId: "trip-1", forkId: "fork-1" }, JOURNEY, LAYOVER);

    expect(result.success).toBe(true);
    expect(requirePlanAccessMock).toHaveBeenCalledWith("trip-1", "fork-1");
    expect(rows().map((r) => r.forkId)).toEqual(["fork-1", "fork-1"]);
    expect(stopFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ forkId: "fork-1" }) }));
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("refuses a journey Stop from another trip, and writes nothing", async () => {
    stopFindManyMock.mockResolvedValue([DPS, { ...MUC, tripId: "trip-2" }]);

    const result = await saveTransportWithLayover({ tripId: "trip-1" }, JOURNEY, LAYOVER);

    expect(result.success).toBe(false);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("the Cost entered on the form goes on the first Transport only", async () => {
    const result = await saveTransportWithLayover({ tripId: "trip-1" }, { ...JOURNEY, costMinor: 90000, currency: "AUD" }, LAYOVER);

    expect(result.success).toBe(true);
    expect(costCreateMock).toHaveBeenCalledTimes(1);
    expect(costCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({ ownerType: "TRANSPORT", ownerId: "t-new-1", costMinor: 90000, currency: "AUD", forkId: null }),
    });
    expect(transactionMock).toHaveBeenCalledTimes(1);
  });

  it("editing an existing Transport turns it into the first of the two and keeps its Cost, files, notes and reminders", async () => {
    committed.set("t-edit", { ...EXISTING });

    const result = await saveTransportWithLayover({ transportId: "t-edit" }, { ...JOURNEY, notes: "Window seat please" }, LAYOVER);

    expect(result).toEqual({ success: true, firstId: "t-edit", secondId: "t-new-1" });
    expect(committed.size).toBe(2);
    const first = committed.get("t-edit")!;
    const second = committed.get("t-new-1")!;
    expect(first).toMatchObject({
      fromStopId: "stop-dps", toStopId: null, arrPlace: "Bangkok (BKK)", arrPlaceId: "bkk",
      arrTimezone: "Asia/Bangkok", notes: "Window seat please", sortOrder: 3, serviceNumber: "TG 432",
    });
    expect((first.arrAt as Date).toISOString()).toBe("2026-12-05T15:15:00.000Z");
    expect(second).toMatchObject({ depPlace: "Bangkok (BKK)", depTimezone: "Asia/Bangkok", toStopId: "stop-muc", notes: null, sortOrder: 4 });
    expect((second.depAt as Date).toISOString()).toBe("2026-12-05T17:50:00.000Z");
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
    expect(attachmentFindManyMock).not.toHaveBeenCalled();
    expect(attachmentDeleteManyMock).not.toHaveBeenCalled();
    expect(noteDeleteManyMock).not.toHaveBeenCalled();
    expect(txUpdateMock).toHaveBeenCalledTimes(1);
    expect(txUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "t-edit" } }));
    const leg = (r: Row) => r as unknown as Parameters<typeof isConnection>[0];
    expect(sameBooking(leg(first), leg(second))).toBe(true);
  });

  it("editing a Transport with a paid Cost updates that Cost in place and gives the second none", async () => {
    committed.set("t-edit", { ...EXISTING });
    costFindManyMock.mockResolvedValueOnce([
      { id: "cost-9", costMinor: 90000, currency: "AUD", paidMinor: 90000, paidAt: new Date("2026-10-01"), refundMinor: null, refundedAt: null },
    ]);

    const result = await saveTransportWithLayover(
      { transportId: "t-edit" },
      { ...JOURNEY, costMinor: 90000, currency: "AUD", paidMinor: 90000, paidAt: "2026-10-01" },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).toHaveBeenCalledTimes(1);
    expect(costUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "cost-9" } }));
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("ownerId");
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidMinor: 90000, paidAt: new Date("2026-10-01") });
  });

  it("a journey with a layover paid in Home stores the paid currency on the first Transport's Cost only", async () => {
    const result = await saveTransportWithLayover(
      { tripId: "trip-1" },
      { ...JOURNEY, costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: "2026-10-01", paidCurrency: "AUD" },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    expect(costCreateMock).toHaveBeenCalledTimes(1);
    expect(costCreateMock.mock.calls[0][0].data).toMatchObject({ ownerId: "t-new-1", currency: "EUR", paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("a journey with a layover paid in a third currency is refused with the message and saves nothing", async () => {
    const result = await saveTransportWithLayover(
      { tripId: "trip-1" },
      { ...JOURNEY, costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: "2026-10-01", paidCurrency: "GBP" },
      LAYOVER,
    );

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(committed.size).toBe(0);
  });

  it("editing a Transport paid in Home into a journey with a layover keeps the paid currency on its Cost", async () => {
    committed.set("t-edit", { ...EXISTING });
    costFindManyMock.mockResolvedValueOnce([
      { id: "cost-9", costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: new Date("2026-10-01"), paidCurrency: "AUD", refundMinor: null, refundedAt: null },
    ]);

    const result = await saveTransportWithLayover(
      { transportId: "t-edit" },
      { ...JOURNEY, costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: "2026-10-01" },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    expect(costCreateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).toHaveBeenCalledTimes(1);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("adding a paid journey with a layover that names no paid currency writes no paid currency", async () => {
    const result = await saveTransportWithLayover(
      { tripId: "trip-1" },
      { ...JOURNEY, costMinor: 55_000, currency: "EUR", paidMinor: 55_000, paidAt: "2026-10-01" },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    expect(costCreateMock).toHaveBeenCalledTimes(1);
    expect(costCreateMock.mock.calls[0][0].data).toMatchObject({ ownerId: "t-new-1", paidMinor: 55_000 });
    expect(costCreateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing a paid Transport into a journey with a layover, naming no paid currency, writes no paid currency", async () => {
    committed.set("t-edit", { ...EXISTING });
    costFindManyMock.mockResolvedValueOnce([
      { id: "cost-9", costMinor: 55_000, currency: "EUR", paidMinor: 55_000, paidAt: new Date("2026-10-01"), paidCurrency: null, refundMinor: null, refundedAt: null },
    ]);

    const result = await saveTransportWithLayover(
      { transportId: "t-edit" },
      { ...JOURNEY, costMinor: 55_000, currency: "EUR", paidMinor: 55_000, paidAt: "2026-10-01" },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    expect(costUpdateMock).toHaveBeenCalledTimes(1);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidMinor: 55_000 });
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing a Transport into a journey with a layover paid in a third currency is refused with the message and saves nothing", async () => {
    committed.set("t-edit", { ...EXISTING });
    costFindManyMock.mockResolvedValueOnce([
      { id: "cost-9", costMinor: 55_000, currency: "EUR", paidMinor: null, paidAt: null, paidCurrency: null, refundMinor: null, refundedAt: null },
    ]);

    const result = await saveTransportWithLayover(
      { transportId: "t-edit" },
      { ...JOURNEY, costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: "2026-10-01", paidCurrency: "GBP" },
      LAYOVER,
    );

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("a journey home: the second Transport arrives Home, the first does not", async () => {
    const result = await saveTransportWithLayover(
      { tripId: "trip-1" },
      { ...JOURNEY, toStopId: undefined, arrIsHome: true, arrAt: "2026-12-06T10:00" },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    const first = committed.get("t-new-1")!;
    const second = committed.get("t-new-2")!;
    expect(first).toMatchObject({ arrIsHome: false, toStopId: null, arrPlace: "Bangkok (BKK)" });
    expect(second).toMatchObject({ arrIsHome: true, toStopId: null, arrPlace: null, depPlace: "Bangkok (BKK)" });
    expect((second.arrAt as Date).toISOString()).toBe("2026-12-06T00:00:00.000Z");
  });

  it("the second lands directly after the first and later Transports in the slot keep their order", async () => {
    committed.set("t-before", { ...EXISTING, id: "t-before", sortOrder: 2 });
    committed.set("t-edit", { ...EXISTING });
    committed.set("t-later-a", { ...EXISTING, id: "t-later-a", sortOrder: 4 });
    committed.set("t-later-b", { ...EXISTING, id: "t-later-b", sortOrder: 5 });

    await saveTransportWithLayover({ transportId: "t-edit" }, JOURNEY, LAYOVER);

    expect(rows().map((r) => [r.id, r.sortOrder])).toEqual([
      ["t-before", 2],
      ["t-edit", 3],
      ["t-new-1", 4],
      ["t-later-a", 5],
      ["t-later-b", 6],
    ]);
  });

  const slotOf = (stopId: string) => groupTransportsBySlot(rows(), [DPS, MUC]).get(stopId)?.map((r) => r.id);

  it("a journey with no anchor saves two rows the Plan puts in the same slot, the first before the second", async () => {
    const result = await saveTransportWithLayover(
      { tripId: "trip-1" },
      { ...JOURNEY, fromStopId: undefined, depIsHome: true, anchorStopId: undefined },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    expect(committed.get("t-new-1")!.anchorStopId).toBe("stop-dps");
    expect(committed.get("t-new-2")!.anchorStopId).toBe("stop-dps");
    expect(slotOf("stop-dps")).toEqual(["t-new-1", "t-new-2"]);
    expect(groupTransportsBySlot(rows(), [DPS, MUC]).has(HEAD_SLOT)).toBe(false);
  });

  it("a journey out from Home to the first Stop saves both in the head slot, in order", async () => {
    const result = await saveTransportWithLayover(
      { tripId: "trip-1" },
      { ...JOURNEY, fromStopId: undefined, depIsHome: true, toStopId: "stop-dps", anchorStopId: undefined },
      LAYOVER,
    );

    expect(result.success).toBe(true);
    expect(committed.get("t-new-1")!.anchorStopId).toBeNull();
    expect(committed.get("t-new-2")!.anchorStopId).toBeNull();
    expect(groupTransportsBySlot(rows(), [DPS, MUC]).get(HEAD_SLOT)?.map((r) => r.id)).toEqual(["t-new-1", "t-new-2"]);
  });

  it("on edit, a slot whose rows are tied on sortOrder gets the second straight after the first, and other slots are left alone", async () => {
    committed.set("t-a", { ...EXISTING, id: "t-a", sortOrder: 3 });
    committed.set("t-edit", { ...EXISTING });
    committed.set("t-z", { ...EXISTING, id: "t-z", sortOrder: 3 });
    committed.set("t-zz", { ...EXISTING, id: "t-zz", sortOrder: 4 });
    committed.set("t-m", { ...EXISTING, id: "t-m", anchorStopId: "stop-muc", sortOrder: 5 });

    await saveTransportWithLayover({ transportId: "t-edit" }, JOURNEY, LAYOVER);

    expect(slotOf("stop-dps")).toEqual(["t-a", "t-edit", "t-new-1", "t-z", "t-zz"]);
    expect(committed.get("t-m")!.sortOrder).toBe(5);
  });

  describe("nothing is saved when the second write fails", () => {
    const failSecondCreate = () => {
      const create = txCreateMock.getMockImplementation()!;
      let calls = 0;
      txCreateMock.mockImplementation(async (args: { data: Record<string, unknown> }) => {
        if (args.data.toStopId === "stop-muc" && ++calls === 1) throw new Error("Foreign key constraint violated: toStopId");
        return create(args);
      });
    };

    beforeEach(() => {
      const begin = transactionMock.getMockImplementation()!;
      transactionMock.mockImplementation(async (arg: unknown) => begin(async (tx: unknown) => {
        failSecondCreate();
        return (arg as (tx: unknown) => unknown)(tx);
      }));
    });

    it("on add, no Transport exists", async () => {
      await expect(saveTransportWithLayover({ tripId: "trip-1" }, { ...JOURNEY, costMinor: 90000, currency: "AUD" }, LAYOVER)).rejects.toThrow();

      expect(committed.size).toBe(0);
      expect(transportCreateMock).not.toHaveBeenCalled();
      expect(recordActivity).not.toHaveBeenCalled();
      expect(revalidateTripMock).not.toHaveBeenCalled();
    });

    it("on edit, the existing row is unchanged", async () => {
      committed.set("t-edit", { ...EXISTING });
      committed.set("t-later", { ...EXISTING, id: "t-later", sortOrder: 4 });

      await expect(saveTransportWithLayover({ transportId: "t-edit" }, JOURNEY, LAYOVER)).rejects.toThrow();

      expect(committed.get("t-edit")).toEqual(EXISTING);
      expect(committed.get("t-later")!.sortOrder).toBe(4);
      expect(committed.size).toBe(2);
      expect(transportUpdateMock).not.toHaveBeenCalled();
      expect(recordActivity).not.toHaveBeenCalled();
    });
  });

  describe("refusals", () => {
    const refused = async (journey: Partial<typeof JOURNEY>, layover: Partial<typeof LAYOVER>) => {
      const result = await saveTransportWithLayover({ tripId: "trip-1" }, { ...JOURNEY, ...journey }, { ...LAYOVER, ...layover });
      expect(transactionMock).not.toHaveBeenCalled();
      expect(committed.size).toBe(0);
      return result;
    };

    it("missing place", async () => {
      expect(await refused({}, { place: " ", placeId: undefined, lat: undefined, lng: undefined })).toEqual({
        success: false, errors: { layoverPlace: ["Add where the layover is."] },
      });
    });

    it("missing place on a train says change", async () => {
      expect(await refused({ mode: "TRAIN" as never }, { place: "" })).toEqual({
        success: false, errors: { layoverPlace: ["Add where the change is."] },
      });
    });

    it("landing not after departure", async () => {
      expect(await refused({}, { landAt: "2026-12-05T18:00" })).toEqual({
        success: false, errors: { layoverLandAt: ["Landing must be after you depart."] },
      });
    });

    it("leaving before landing", async () => {
      expect(await refused({}, { leaveAt: "2026-12-05T21:00" })).toEqual({
        success: false, errors: { layoverLeaveAt: ["You can't leave before you land."] },
      });
    });

    it("arriving not after leaving", async () => {
      expect(await refused({}, { leaveAt: "2026-12-06T13:00" })).toEqual({
        success: false, errors: { layoverLeaveAt: ["Arriving must be after you leave the layover."] },
      });
    });

    it("arriving not after leaving, on a train, says change", async () => {
      expect(await refused({ mode: "TRAIN" as never }, { leaveAt: "2026-12-06T13:00" })).toEqual({
        success: false, errors: { layoverLeaveAt: ["Arriving must be after you leave the change."] },
      });
    });

    it("a missing landing time", async () => {
      expect(await refused({}, { landAt: "" })).toEqual({
        success: false, errors: { layoverLandAt: ["Add when you land."] },
      });
    });

    it("a missing arriving time on a train", async () => {
      expect(await refused({ mode: "TRAIN" as never }, { landAt: undefined as never })).toEqual({
        success: false, errors: { layoverLandAt: ["Add when you arrive there."] },
      });
    });

    it("a missing leaving time", async () => {
      expect(await refused({}, { leaveAt: "" })).toEqual({
        success: false, errors: { layoverLeaveAt: ["Add when you leave."] },
      });
    });

    it("one message per field: leaving before landing wins over arriving before leaving", async () => {
      expect(await refused({ arrAt: "2026-12-05T14:00" }, { leaveAt: "2026-12-05T21:00" })).toEqual({
        success: false, errors: { layoverLeaveAt: ["You can't leave before you land."] },
      });
    });

    it("out-of-range coordinates", async () => {
      expect(await refused({}, { lat: 91 })).toEqual({
        success: false, errors: { layoverPlace: ["Add where the layover is."] },
      });
    });

    it("a drive", async () => {
      expect(await refused({ mode: "CAR" as never }, {})).toEqual({
        success: false, errors: { _: ["This transport can't take a layover."] },
      });
    });

    it("a wait of a day or more", async () => {
      expect(await refused({ arrAt: "2026-12-07T06:45" }, { leaveAt: "2026-12-06T22:15" })).toEqual({
        success: false, errors: { layoverLeaveAt: ["A layover is under a day. For a longer stay, add a Stop."] },
      });
    });
  });

  it("both writes are audited, and the trip is revalidated once", async () => {
    await saveTransportWithLayover({ tripId: "trip-1" }, JOURNEY, LAYOVER);

    expect(recordActivity).toHaveBeenCalledTimes(2);
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ verb: "CREATED", entityType: "TRANSPORT", entityId: "t-new-1" }));
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ verb: "CREATED", entityType: "TRANSPORT", entityId: "t-new-2" }));
    expect(revalidateTripMock).toHaveBeenCalledTimes(1);
    expect(revalidateTripMock).toHaveBeenCalledWith("trip-1", "plan", "money");
  });

  it("an edit is audited as an update of the existing Transport and a new one", async () => {
    committed.set("t-edit", { ...EXISTING });

    await saveTransportWithLayover({ transportId: "t-edit" }, JOURNEY, LAYOVER);

    expect(recordActivity).toHaveBeenCalledTimes(2);
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ verb: "UPDATED", entityType: "TRANSPORT", entityId: "t-edit" }));
    expect(recordActivity).toHaveBeenCalledWith(expect.objectContaining({ verb: "CREATED", entityType: "TRANSPORT", entityId: "t-new-1" }));
    expect(revalidateTripMock).toHaveBeenCalledTimes(1);
  });

  it("editing a Transport already in a Connection is refused, and nothing is written", async () => {
    committed.set("t-edit", {
      ...EXISTING, toStopId: null, arrPlace: "Singapore (SIN)", arrPlaceId: "sin", arrAt: new Date("2026-12-05T13:00:00Z"),
    });
    committed.set("t-onward", {
      ...EXISTING, id: "t-onward", fromStopId: null, depPlace: "Singapore (SIN)", depPlaceId: "sin",
      depAt: new Date("2026-12-05T15:00:00Z"), sortOrder: 4,
    });
    const before = structuredClone([...committed.values()]);

    const result = await saveTransportWithLayover({ transportId: "t-edit" }, JOURNEY, LAYOVER);

    expect(result).toEqual({ success: false, errors: { _: ["This transport can't take a layover."] } });
    expect(transactionMock).not.toHaveBeenCalled();
    expect([...committed.values()]).toEqual(before);
  });

  it("the second flight inherits \"no ticket or file needed\" from the first", async () => {
    committed.set("t-edit", { ...EXISTING, nothingToAttach: true });

    await saveTransportWithLayover({ transportId: "t-edit" }, JOURNEY, LAYOVER);

    expect(committed.get("t-new-1")).toMatchObject({ nothingToAttach: true });
  });

  describe("a layover the map cannot find", () => {
    const UNFOUND = { ...LAYOVER, place: "Bangkok", placeId: undefined, lat: undefined, lng: undefined };
    const stopZone = (id: string | null | undefined) => [DPS, MUC].find((s) => s.id === id)?.timezone ?? null;
    const shown = (row: Row) => transportTimeDisplay({
      depAt: row.depAt as Date, arrAt: row.arrAt as Date,
      ...endZones(row as Parameters<typeof endZones>[0], stopZone),
    });
    const leg = (r: Row) => r as unknown as Parameters<typeof waitMinutes>[0];

    it("keeps one zone on both ends", async () => {
      const result = await saveTransportWithLayover({ tripId: "trip-1" }, JOURNEY, UNFOUND);

      expect(result.success).toBe(true);
      const first = committed.get("t-new-1")!;
      const second = committed.get("t-new-2")!;
      expect(first).toMatchObject({ arrLat: null, arrTimezone: "Asia/Makassar" });
      expect(second).toMatchObject({ depLat: null, depTimezone: "Asia/Makassar" });
      expect(waitMinutes(leg(first), leg(second))).toBe(155);
      expect(shown(first).arr?.time).toBe("22:15");
      expect(shown(second).dep?.time).toBe("00:50");
      expect(shown(second).dep?.dateISO).toBe("2026-12-06");
      expect(shown(first).dep?.time).toBe("19:00");
      expect(shown(second).arr?.time).toBe("06:45");
    });

    it("a wait of a day or more is still refused", async () => {
      const result = await saveTransportWithLayover(
        { tripId: "trip-1" },
        { ...JOURNEY, fromStopId: "stop-muc", toStopId: "stop-dps", depAt: "2026-12-05T10:00", arrAt: "2026-12-07T16:00" },
        { ...UNFOUND, landAt: "2026-12-05T22:15", leaveAt: "2026-12-06T22:15" },
      );

      expect(result).toEqual({ success: false, errors: { layoverLeaveAt: ["A layover is under a day. For a longer stay, add a Stop."] } });
      expect(transactionMock).not.toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
// The inline Cost's paid currency (paid in Home)
// ---------------------------------------------------------------------------

describe("the inline Cost on a Transport: paid currency", () => {
  const PAID_IN_HOME = { costMinor: 55_000, currency: "EUR", paidMinor: 90_512, paidAt: "2026-06-01" };
  const owning = (cost: Record<string, unknown>) => {
    transportFindUniqueMock
      .mockResolvedValueOnce({ id: "t-pc", tripId: "trip-1", forkId: null })
      .mockResolvedValueOnce({ id: "t-pc", mode: "FLIGHT" });
    transportUpdateMock.mockResolvedValue({ id: "t-pc", mode: "FLIGHT" });
    costFindManyMock.mockResolvedValue([
      { id: "cost-pc", costMinor: 55_000, currency: "EUR", paidMinor: null, paidAt: null, paidCurrency: null, refundMinor: null, refundedAt: null, ...cost },
    ]);
  };

  beforeEach(() => {
    transportFindFirstMock.mockResolvedValue(null);
    transportCreateMock.mockResolvedValue({ id: "t-new", mode: "FLIGHT" });
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "AUD" });
    resolveRateForTripMock.mockResolvedValue({ rate: 0.6, persist: null });
  });

  it("creating it with a Cost paid in Home stores the paid currency", async () => {
    const result = await createTransport("trip-1", { mode: "FLIGHT", ...PAID_IN_HOME, paidCurrency: "aud" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).toMatchObject({ currency: "EUR", paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("creating it with a paid currency equal to the Cost's stores it as null", async () => {
    const result = await createTransport("trip-1", { mode: "FLIGHT", ...PAID_IN_HOME, paidMinor: 55_000, paidCurrency: "EUR" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("creating it with a third paid currency is refused with the message", async () => {
    const result = await createTransport("trip-1", { mode: "FLIGHT", ...PAID_IN_HOME, paidCurrency: "GBP" });

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(transportCreateMock).not.toHaveBeenCalled();
    expect(costCreateMock).not.toHaveBeenCalled();
  });

  it("creating it with a paid currency and nothing paid stores no paid currency", async () => {
    const result = await createTransport("trip-1", { mode: "FLIGHT", costMinor: 55_000, currency: "EUR", paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costCreateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing it with Paid unticked keeps the paid amount and its currency", async () => {
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });

    const result = await updateTransport("t-pc", { mode: "FLIGHT", costMinor: 55_000, currency: "EUR", paidMinor: undefined, paidAt: null });

    expect(result.success).toBe(true);
    const data = costUpdateMock.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("paidMinor");
    expect(data.paidAt).toBeNull();
    expect(data.paidCurrency).toBe("AUD");
  });

  it("editing it to paid in Home writes the paid currency", async () => {
    owning({});

    const result = await updateTransport("t-pc", { mode: "FLIGHT", ...PAID_IN_HOME, paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidMinor: 90_512, paidCurrency: "AUD" });
  });

  it("editing it naming the Cost's own currency as paid writes no paid currency", async () => {
    owning({});

    const result = await updateTransport("t-pc", { mode: "FLIGHT", ...PAID_IN_HOME, paidMinor: 55_000, paidCurrency: "EUR" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).not.toHaveProperty("paidCurrency");
  });

  it("editing it with a third paid currency is refused with the message and writes nothing", async () => {
    owning({});

    const result = await updateTransport("t-pc", { mode: "FLIGHT", ...PAID_IN_HOME, paidCurrency: "GBP" });

    expect(result).toEqual({ success: false, errors: { paidCurrency: [PAID_CURRENCY_MESSAGE] } });
    expect(transportUpdateMock).not.toHaveBeenCalled();
    expect(costUpdateMock).not.toHaveBeenCalled();
  });

  it("editing a Cost paid in Home to another currency keeps the paid currency, and to Home stores it as null", async () => {
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });
    await updateTransport("t-pc", { mode: "FLIGHT", costMinor: 8_000_000, currency: "JPY" });
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });
    await updateTransport("t-pc", { mode: "FLIGHT", costMinor: 90_512, currency: "AUD" });

    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ currency: "JPY", paidCurrency: "AUD" });
    expect(costUpdateMock.mock.calls[1][0].data).toMatchObject({ currency: "AUD", paidCurrency: null });
  });

  it("editing a Cost left paid in an old Home currency keeps it", async () => {
    tripFindUniqueMock.mockResolvedValue({ homeCurrency: "GBP" });
    owning({ paidMinor: 90_512, paidAt: new Date("2026-06-01"), paidCurrency: "AUD" });

    const result = await updateTransport("t-pc", { mode: "FLIGHT", ...PAID_IN_HOME, paidCurrency: "AUD" });

    expect(result.success).toBe(true);
    expect(costUpdateMock.mock.calls[0][0].data).toMatchObject({ paidCurrency: "AUD" });
  });
});
