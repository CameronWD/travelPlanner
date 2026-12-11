import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestCache } from "@/test/helpers/request-cache";

const {
  stopFindManyMock,
  itemFindManyMock,
  accommodationFindManyMock,
  tripMemberFindManyMock,
} = vi.hoisted(() => ({
  stopFindManyMock: vi.fn(),
  itemFindManyMock: vi.fn(),
  accommodationFindManyMock: vi.fn(),
  tripMemberFindManyMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    stop: { findMany: stopFindManyMock },
    item: { findMany: itemFindManyMock },
    accommodation: { findMany: accommodationFindManyMock },
    tripMember: { findMany: tripMemberFindManyMock },
  },
}));

vi.mock("react", async (orig) => {
  const { requestCache } = await import("@/test/helpers/request-cache");
  return { ...(await orig<typeof import("react")>()), cache: requestCache.cache };
});

import { loadSurpriseVisibilities, loadSurpriseVisibility, maskSurpriseStops, NO_SURPRISES } from "./surprise-visibility";

const TRIP_ID = "trip-1";
const NOW = new Date("2026-06-15T12:00:00.000Z");

const members = [
  { user: { id: "cam", name: "Cam Williams", image: null } },
  { user: { id: "sam", name: "Sam Jones", image: null } },
];

function liveStopRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "stop-1",
    departDate: "2026-06-20",
    timezone: "UTC",
    surprisePlannerId: "cam",
    surpriseForIds: '["sam"]',
    surpriseRevealedAt: null,
    ...overrides,
  };
}

function liveItemRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "item-x",
    forkId: null,
    stopId: null,
    date: "2026-06-20",
    startTime: "09:00",
    endTime: null,
    sortOrder: 3,
    hiddenFromShares: false,
    surprisePlannerId: "cam",
    surpriseForIds: '["sam"]',
    surpriseRevealedAt: null,
    stop: null,
    ...overrides,
  };
}

beforeEach(() => {
  stopFindManyMock.mockReset().mockResolvedValue([]);
  itemFindManyMock.mockReset().mockResolvedValue([]);
  accommodationFindManyMock.mockReset().mockResolvedValue([]);
  tripMemberFindManyMock.mockReset().mockResolvedValue(members);
});

afterEach(() => {
  requestCache.reset();
  vi.useRealTimers();
});

describe("loadSurpriseVisibility", () => {
  it("case 1: no Surprise rows at all -> isEmpty, every where.* is {}, no inside queries", async () => {
    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });

    expect(v.isEmpty).toBe(true);
    expect(v).toMatchObject({ ...NO_SURPRISES, viewerId: "sam" });
    for (const w of Object.values(v.where)) expect(w).toEqual({});
    expect(accommodationFindManyMock).not.toHaveBeenCalled();
    expect(itemFindManyMock).toHaveBeenCalledTimes(1); // only the pre-query
    expect(tripMemberFindManyMock).not.toHaveBeenCalled();
  });

  it("case 2: a live Surprise Stop hides its insides from the named viewer", async () => {
    stopFindManyMock.mockResolvedValue([liveStopRow()]);
    itemFindManyMock
      .mockResolvedValueOnce([]) // pre-query: no live Items
      .mockResolvedValueOnce([{ id: "item-in-1" }]); // inside query
    accommodationFindManyMock.mockResolvedValue([{ id: "acc-1" }]);

    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });

    expect(v.isEmpty).toBe(false);
    expect(v.hiddenStopIds).toEqual(["stop-1"]);
    expect(v.hiddenItemIds).toEqual(["item-in-1"]);
    expect(v.hiddenAccommodationIds).toEqual(["acc-1"]);
    expect(v.where.item).toEqual({
      AND: [{ OR: [{ stopId: null }, { stopId: { notIn: ["stop-1"] } }] }, { id: { notIn: [] } }],
    });
    expect(v.where.cost).toEqual({
      AND: [{ OR: [{ ownerId: null }, { ownerId: { notIn: ["item-in-1", "acc-1"] } }] }],
    });
    // Accommodation.stopId and Note.targetId are non-nullable columns, so
    // their fragments are the plain notIn form -- the OR-with-null form is
    // an invalid Prisma filter on them and throws at runtime.
    expect(v.where.accommodation).toEqual({ AND: [{ stopId: { notIn: ["stop-1"] } }] });
    expect(v.where.note).toEqual({
      AND: [{ targetId: { notIn: ["stop-1", "item-in-1", "acc-1"] } }],
    });
    // Reminder.stopId/itemId and Attachment.targetId are nullable, so they keep
    // the OR-with-null form. F8: a Reminder about a hidden Item is hidden too.
    expect(v.where.reminder).toEqual({
      AND: [
        { OR: [{ stopId: null }, { stopId: { notIn: ["stop-1"] } }] },
        { OR: [{ itemId: null }, { itemId: { notIn: ["item-in-1"] } }] },
      ],
    });
    expect(v.where.attachment).toEqual({
      AND: [{ OR: [{ targetId: null }, { targetId: { notIn: ["stop-1", "item-in-1", "acc-1"] } }] }],
    });
    expect(v.where.dayTitle).toEqual({ AND: [{ stopId: { notIn: ["stop-1"] } }] });
    // Every hidden Item, not only the roots: a row stamped with an Item inside the Stop stays hidden.
    expect(v.where.activity).toEqual({
      AND: [{ OR: [{ surpriseOfId: null }, { surpriseOfId: { notIn: ["stop-1", "item-in-1"] } }] }],
    });
  });

  it("case 2b: a Surprise Item inside a Surprise Stop stays out of the activity of a Traveller surprised only by the Stop", async () => {
    stopFindManyMock.mockResolvedValue([liveStopRow()]);
    itemFindManyMock
      // pre-query: the nested Item is a live Surprise for alex, not sam
      .mockResolvedValueOnce([liveItemRow({ id: "item-nested", stopId: "stop-1", surpriseForIds: '["alex"]', stop: { timezone: "UTC" } })])
      .mockResolvedValueOnce([{ id: "item-nested" }, { id: "item-plain" }]); // inside query

    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });

    expect(v.hiddenRootItemIds).toEqual([]);
    expect(v.hiddenRootIds).toEqual(["stop-1"]);
    expect(v.where.activity).toEqual({
      AND: [{ OR: [{ surpriseOfId: null }, { surpriseOfId: { notIn: ["stop-1", "item-nested", "item-plain"] } }] }],
    });
  });

  it("F8: a Reminder about a Surprise Item the viewer is surprised by is filtered out", async () => {
    itemFindManyMock.mockResolvedValueOnce([liveItemRow({ id: "item-root" })]); // pre-query; surprises sam
    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });
    expect(v.where.reminder).toEqual({
      AND: [
        { OR: [{ stopId: null }, { stopId: { notIn: [] } }] },
        { OR: [{ itemId: null }, { itemId: { notIn: ["item-root"] } }] },
      ],
    });
  });

  it("case 3: the planner viewing the same rows sees isEmpty, but still gets the Stop's view", async () => {
    stopFindManyMock.mockResolvedValue([liveStopRow()]);

    const v = await loadSurpriseVisibility(TRIP_ID, "cam", { now: NOW });

    expect(v.isEmpty).toBe(true);
    expect(accommodationFindManyMock).not.toHaveBeenCalled();
    const view = v.views.stops.get("stop-1");
    expect(view).toBeDefined();
    expect(view!.youAreSurprised).toBe(false);
  });

  it("case 4: a revealed Surprise is invisible as a Surprise at all -- isEmpty, no views", async () => {
    stopFindManyMock.mockResolvedValue([liveStopRow({ surpriseRevealedAt: new Date("2026-01-01T00:00:00Z") })]);

    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });

    expect(v.isEmpty).toBe(true);
    expect(v.views.stops.size).toBe(0);
    expect(v.views.items.size).toBe(0);
    expect(tripMemberFindManyMock).not.toHaveBeenCalled();
  });

  it("case 5: a root Surprise Item produces one masked placeholder", async () => {
    itemFindManyMock.mockResolvedValueOnce([liveItemRow()]);

    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });

    expect(v.hiddenRootItemIds).toEqual(["item-x"]);
    expect(v.placeholderItems).toHaveLength(1);
    const p = v.placeholderItems[0]!;
    expect(p).toMatchObject({
      id: "item-x",
      tripId: TRIP_ID,
      forkId: null,
      stopId: null,
      date: "2026-06-20",
      startTime: "09:00",
      endTime: null,
      title: "Surprise",
      category: "OTHER",
      address: null,
      link: null,
      booking: null,
      notes: null,
      lat: null,
      lng: null,
      placeId: null,
      endAddress: null,
      endLat: null,
      endLng: null,
      endPlaceId: null,
      businessStatus: null,
      countryCode: null,
      hiddenFromShares: false,
      sortOrder: 3,
      photoAttachmentId: null,
      sourceItemId: null,
      // Spec 2026-10-17 R2–R4: nothing about the booking, the ticket or the place leaks.
      bookingState: "NONE",
      bookingStateSet: false,
      bookBy: null,
      slotTime: null,
      arriveByMinutes: null,
      refundable: null,
      openingHours: null,
      // Spec 2026-10-17 R6: the Try list says what the surprise is; it never leaks.
      tryList: null,
    });
    expect(p.surprise.youAreSurprised).toBe(true);
  });

  it("a surprised Traveller's placeholder carries no placeId or businessStatus", async () => {
    itemFindManyMock.mockResolvedValueOnce([{ ...liveItemRow(), placeId: "ChIJsecret", businessStatus: "OPERATIONAL" }]);

    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });
    const p = v.placeholderItems[0]!;

    expect(p.placeId).toBeNull();
    expect(p.businessStatus).toBeNull();
    expect(JSON.stringify(p)).not.toContain("ChIJsecret");
  });

  it("a surprised Traveller's placeholder carries no end address or end pin", async () => {
    itemFindManyMock.mockResolvedValueOnce([
      { ...liveItemRow(), endAddress: "Secret Bridge", endLat: 51.5, endLng: -0.12, endPlaceId: "ChIJsecretend" },
    ]);

    const v = await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });
    const p = v.placeholderItems[0]!;

    expect(p).toMatchObject({ endAddress: null, endLat: null, endLng: null, endPlaceId: null });
    expect(JSON.stringify(p)).not.toContain("Secret Bridge");
    expect(JSON.stringify(p)).not.toContain("ChIJsecretend");
  });

  it("case 5b: the placeholder carries the root Item's real hiddenFromShares, selected by the pre-query", async () => {
    itemFindManyMock.mockResolvedValueOnce([
      liveItemRow({ id: "item-off-shares", hiddenFromShares: true }),
      liveItemRow({ id: "item-on-shares", hiddenFromShares: false }),
    ]);

    const v = await loadSurpriseVisibility(TRIP_ID, null, { now: NOW });

    expect(itemFindManyMock).toHaveBeenNthCalledWith(1, expect.objectContaining({
      select: expect.objectContaining({ hiddenFromShares: true }),
    }));
    expect(v.placeholderItems.map((p) => [p.id, p.hiddenFromShares])).toEqual([
      ["item-off-shares", true],
      ["item-on-shares", false],
    ]);
  });

  it("case 6 (Review Focus 1): the inside-Items query filters by stopId only, never by date", async () => {
    stopFindManyMock.mockResolvedValue([liveStopRow()]);
    itemFindManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });

    expect(itemFindManyMock).toHaveBeenNthCalledWith(2, {
      where: { tripId: TRIP_ID, stopId: { in: ["stop-1"] } },
      select: { id: true },
    });
  });

  it("case 7: a null viewer (share/calendar) is hidden from every live Surprise", async () => {
    stopFindManyMock.mockResolvedValue([liveStopRow()]);
    itemFindManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const v = await loadSurpriseVisibility(TRIP_ID, null, { now: NOW });

    expect(v.hiddenStopIds).toEqual(["stop-1"]);
    expect(v.viewerId).toBeNull();
  });
});

describe("loadSurpriseVisibility once per request per viewer", () => {
  // stop-1 is cam's Surprise for sam; item-x is cam's Surprise for sam; inside stop-1 sit item-in-1 and acc-1.
  function surpriseFixture() {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    stopFindManyMock.mockResolvedValue([liveStopRow()]);
    itemFindManyMock.mockImplementation(async (args: { where: Record<string, unknown> }) =>
      "surprisePlannerId" in args.where ? [liveItemRow()] : [{ id: "item-in-1" }]);
    accommodationFindManyMock.mockResolvedValue([{ id: "acc-1" }]);
  }
  const preQueryCalls = () => itemFindManyMock.mock.calls.filter(([a]) => "surprisePlannerId" in a.where).length;

  it("two calls for the same trip and viewer read the pre-query once", async () => {
    surpriseFixture();

    const a = await loadSurpriseVisibility(TRIP_ID, "sam");
    const b = await loadSurpriseVisibility(TRIP_ID, "sam");

    expect(b).toBe(a);
    expect(stopFindManyMock).toHaveBeenCalledTimes(1);
    expect(preQueryCalls()).toBe(1);
    expect(tripMemberFindManyMock).toHaveBeenCalledTimes(1);
    expect(accommodationFindManyMock).toHaveBeenCalledTimes(1);
  });

  it("two viewers share the pre-query but get their own hidden sets", async () => {
    surpriseFixture();

    const sam = await loadSurpriseVisibility(TRIP_ID, "sam");
    const cam = await loadSurpriseVisibility(TRIP_ID, "cam");

    expect(sam.viewerId).toBe("sam");
    expect(sam.hiddenStopIds).toEqual(["stop-1"]);
    expect(sam.hiddenItemIds).toEqual(["item-x", "item-in-1"]);
    expect(sam.views.stops.get("stop-1")!.youAreSurprised).toBe(true);
    expect(cam.viewerId).toBe("cam");
    expect(cam.isEmpty).toBe(true);
    expect(cam.hiddenStopIds).toEqual([]);
    expect(cam.hiddenItemIds).toEqual([]);
    expect(cam.views.stops.get("stop-1")!.youAreSurprised).toBe(false);
    expect(stopFindManyMock).toHaveBeenCalledTimes(1);
    expect(preQueryCalls()).toBe(1);
    expect(tripMemberFindManyMock).toHaveBeenCalledTimes(1);
  });

  it("a null viewer and a user viewer get different objects", async () => {
    surpriseFixture();

    const shared = await loadSurpriseVisibility(TRIP_ID, null);
    const cam = await loadSurpriseVisibility(TRIP_ID, "cam");

    expect(cam).not.toBe(shared);
    expect(shared.viewerId).toBeNull();
    expect(shared.hiddenStopIds).toEqual(["stop-1"]);
    expect(cam.viewerId).toBe("cam");
    expect(cam.hiddenStopIds).toEqual([]);
  });

  it("a call with `now` always queries, ignoring the memo", async () => {
    surpriseFixture();

    await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });
    await loadSurpriseVisibility(TRIP_ID, "sam", { now: NOW });

    expect(stopFindManyMock).toHaveBeenCalledTimes(2);
    expect(preQueryCalls()).toBe(2);
  });

  it("the cached result deep-equals the `now` path at the same instant", async () => {
    surpriseFixture();

    for (const viewer of ["sam", "cam", null]) {
      const cached = await loadSurpriseVisibility(TRIP_ID, viewer);
      const fresh = await loadSurpriseVisibility(TRIP_ID, viewer, { now: NOW });
      expect(cached).toEqual(fresh);
    }
  });

  it("`loadSurpriseVisibilities` deep-equals N separate `now` calls and reads the pre-query once", async () => {
    surpriseFixture();
    const viewers = [null, "sam", "cam", "alex"];

    const batch = await loadSurpriseVisibilities(TRIP_ID, viewers, { now: NOW });

    expect(stopFindManyMock).toHaveBeenCalledTimes(1);
    expect(preQueryCalls()).toBe(1);
    expect(tripMemberFindManyMock).toHaveBeenCalledTimes(1);
    expect(accommodationFindManyMock).toHaveBeenCalledTimes(1);

    const separate = [];
    for (const viewer of viewers) separate.push(await loadSurpriseVisibility(TRIP_ID, viewer, { now: NOW }));
    expect(batch).toEqual(separate);
  });

  it("an undefined viewer fails closed like a null viewer on every path", async () => {
    surpriseFixture();
    const undef = undefined as unknown as string | null;

    expect(await loadSurpriseVisibility(TRIP_ID, undef, { now: NOW })).toEqual(await loadSurpriseVisibility(TRIP_ID, null, { now: NOW }));
    const cachedNull = await loadSurpriseVisibility(TRIP_ID, null);
    expect(cachedNull.hiddenStopIds).toEqual(["stop-1"]);
    expect(await loadSurpriseVisibility(TRIP_ID, undef)).toEqual(cachedNull);
    expect(await loadSurpriseVisibilities(TRIP_ID, [undef], { now: NOW })).toEqual([cachedNull]);
  });

  it("each hidden set reads its own inside, in one request and in a batch", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    stopFindManyMock.mockResolvedValue([
      liveStopRow({ id: "stop-1", surpriseForIds: '["sam"]' }),
      liveStopRow({ id: "stop-2", surpriseForIds: '["alex"]' }),
    ]);
    const inside: Record<string, { items: string[]; accs: string[] }> = {
      "stop-1": { items: ["item-in-1"], accs: ["acc-1"] },
      "stop-2": { items: ["item-in-2"], accs: ["acc-2"] },
    };
    const insideOf = (key: "items" | "accs") => async (args: { where: { stopId?: { in: string[] }; surprisePlannerId?: unknown } }) =>
      "surprisePlannerId" in args.where ? [] : args.where.stopId!.in.flatMap((s) => inside[s]![key].map((id) => ({ id })));
    itemFindManyMock.mockImplementation(insideOf("items"));
    accommodationFindManyMock.mockImplementation(insideOf("accs"));
    const expectOwn = (sam: { hiddenItemIds: string[]; hiddenAccommodationIds: string[] }, alex: typeof sam) => {
      expect(sam.hiddenItemIds).toEqual(["item-in-1"]);
      expect(sam.hiddenAccommodationIds).toEqual(["acc-1"]);
      expect(alex.hiddenItemIds).toEqual(["item-in-2"]);
      expect(alex.hiddenAccommodationIds).toEqual(["acc-2"]);
    };

    expectOwn(await loadSurpriseVisibility(TRIP_ID, "sam"), await loadSurpriseVisibility(TRIP_ID, "alex"));
    const [sam, alex] = await loadSurpriseVisibilities(TRIP_ID, ["sam", "alex"], { now: NOW });
    expectOwn(sam!, alex!);
  });
});

describe("maskSurpriseStops", () => {
  it("case 8: blanks notes only on hidden Stops, and attaches surprise (null for non-Surprise Stops)", () => {
    const v = { ...NO_SURPRISES, hiddenStopIds: ["stop-1"] };
    const view = { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: true };
    const views = new Map([["stop-1", view]]);
    const stops = [
      { id: "stop-1", notes: "secret plans" },
      { id: "stop-2", notes: "public notes" },
    ];

    const masked = maskSurpriseStops(stops, v, views);

    expect(masked[0]).toEqual({ id: "stop-1", notes: null, surprise: view });
    expect(masked[1]).toEqual({ id: "stop-2", notes: "public notes", surprise: null });
  });
});
