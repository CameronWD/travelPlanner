import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NO_SURPRISES } from "@/lib/surprise-visibility";

const db = vi.hoisted(() => ({
  stop: { findMany: vi.fn() },
  transport: { findMany: vi.fn() },
  accommodation: { findMany: vi.fn() },
  item: { findMany: vi.fn() },
  cost: { findMany: vi.fn() },
  exchangeRate: { findMany: vi.fn() },
  chapter: { findMany: vi.fn(), count: vi.fn() },
  checklistItem: { count: vi.fn() },
}));
const loadSurpriseVisibility = vi.hoisted(() => vi.fn());
const loadTravelLookupFor = vi.hoisted(() => vi.fn());

vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: vi.fn(async () => "eu") }));
vi.mock("@/lib/surprise-visibility", async (orig) => ({ ...(await orig<typeof import("@/lib/surprise-visibility")>()), loadSurpriseVisibility }));
vi.mock("@/lib/booking-confirmations-loader", () => ({
  loadBookingConfirmationsToAdd: vi.fn(async () => [{ kind: "TRANSPORT", id: "t1", label: "Train", href: "/trips/eu/files" }]),
}));
vi.mock("@/lib/flag-dismissals-read", () => ({ loadMarkedFineRows: vi.fn(async () => []) }));
vi.mock("@/lib/hop-modes", () => ({ loadHopModes: vi.fn(async () => new Map()) }));
vi.mock("@/lib/travel-times/read", () => ({ loadTravelLookupFor }));
// The exchange rates (lib/trip-shell-reads) and Reminders import the auth
// guards; nothing here is guarded.
vi.mock("@/lib/guards", () => ({}));

import { loadBookingConfirmationsToAdd } from "@/lib/booking-confirmations-loader";
import { loadHomePlanningData, type HomePlanningData, type HomeTripInput } from "./desktop-home-loader";
import { loadHomeNextSteps } from "@/lib/home-next-steps-loader";

const TRIP: HomeTripInput = {
  id: "trip-1",
  startDate: "2026-12-04",
  endDate: "2026-12-10",
  homeCurrency: "AUD",
  drivingWindingFactor: 1.3,
  drivingAvgSpeedKph: 80,
  homeName: "Gold Coast",
  homeLat: -28,
  homeLng: 153.4,
  homeCountryCode: "AU",
  homeTimezone: "Australia/Brisbane",
  roundTrip: true,
  chaptersEnabled: false,
};

const stop = (id: string, name: string, arriveDate: string, departDate: string, sortOrder: number) => ({
  id, name, country: "France", countryCode: "FR", lat: 48.85, lng: 2.35, timezone: "Europe/Paris",
  arriveDate, departDate, sortOrder, nights: null, pinned: false, localTravelMode: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  loadSurpriseVisibility.mockResolvedValue({
    ...NO_SURPRISES,
    viewerId: "u1",
    views: { stops: new Map([["s1", { plannerId: "u1" }]]), items: new Map() },
  });
  db.stop.findMany.mockResolvedValue([stop("s1", "Paris", "2026-12-04", "2026-12-07", 0), stop("s2", "Lyon", "2026-12-07", "2026-12-10", 1)]);
  db.transport.findMany.mockResolvedValue([]);
  db.accommodation.findMany.mockResolvedValue([]);
  db.item.findMany.mockResolvedValue([]);
  db.cost.findMany.mockResolvedValue([
    {
      id: "c1", costMinor: 50000, paidMinor: null, paidCurrency: null, currency: "AUD", rateToHome: null, paidAt: null,
      refundMinor: null, refundedAt: null, dueDate: "2026-12-02", ownerType: "OTHER", ownerId: null, label: "Insurance",
      category: "OTHER", settlement: "BEFORE",
    },
  ]);
  db.exchangeRate.findMany.mockResolvedValue([]);
  db.checklistItem.count.mockResolvedValue(0);
});

afterEach(() => vi.restoreAllMocks());

describe("loadHomePlanningData", () => {
  it("lists Flag-derived steps when the travel lookup loads", async () => {
    loadTravelLookupFor.mockResolvedValue(new Map());
    const out = await loadHomePlanningData("trip-1", "2026-12-05", "planning", TRIP, "u1");
    expect(out.steps.some((s) => s.source === "flag")).toBe(true);
  });

  it("hands the booking confirmations the rows Home already read", async () => {
    loadTravelLookupFor.mockResolvedValue(new Map());
    const booked = (id: string, stopId: string | null, bookingState: string) => ({
      id, stopId, date: "2026-12-05", title: id, category: "SIGHTSEEING", bookingState, bookBy: null, skipped: false, nothingToAttach: false, photoAttachmentId: null,
    });
    db.item.findMany.mockResolvedValue([booked("i-booked", "s1", "BOOKED"), booked("i-wish", null, "BOOKED"), booked("i-tobook", "s1", "TO_BOOK")]);
    await loadHomePlanningData("trip-1", "2026-12-05", "planning", TRIP, "u1");
    const rows = vi.mocked(loadBookingConfirmationsToAdd).mock.calls[0][2]!;
    expect(rows.items.map((i) => i.id)).toEqual(["i-booked"]);
    expect(rows.stops.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(rows.visibility).toBe(await loadSurpriseVisibility.mock.results[0].value);
    expect(rows.trip).toEqual({ startDate: TRIP.startDate, endDate: TRIP.endDate, homeTimezone: TRIP.homeTimezone });
  });

  it("selects skipped on Items so Skipped ones raise no nudge", async () => {
    loadTravelLookupFor.mockResolvedValue(new Map());
    await loadHomePlanningData("trip-1", "2026-12-05", "planning", TRIP, "u1");
    expect(db.item.findMany.mock.calls[0][0].select).toEqual(expect.objectContaining({ skipped: true }));
  });

  it("Still to book leaves out a Skipped To-book Item", async () => {
    loadTravelLookupFor.mockResolvedValue(new Map());
    const item = (id: string, skipped: boolean) => ({
      id, stopId: "s1", date: "2026-12-05", title: id, category: "SIGHTSEEING", bookingState: "TO_BOOK", bookBy: "2026-12-01", skipped,
    });
    db.item.findMany.mockResolvedValue([item("kept", false), item("dropped", true)]);
    const out = await loadHomePlanningData("trip-1", "2026-12-05", "planning", TRIP, "u1");
    expect(out.stillToBook.map((r) => r.id)).toEqual(["kept"]);
  });

  it("D19: a failed travel lookup still returns the load, with every non-Flag step and no Flag step", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    loadTravelLookupFor.mockRejectedValue(new Error("travel times unreachable"));
    const out = await loadHomePlanningData("trip-1", "2026-12-05", "planning", TRIP, "u1");

    expect(out.datedStops.map((s) => s.name)).toEqual(["Paris", "Lyon"]);
    expect(out.budget.costCount).toBe(1);
    expect(out.upcomingPayments.map((p) => p.costId)).toEqual(["c1"]);
    expect(out.confirmations.map((c) => c.id)).toEqual(["t1"]);
    expect(out.steps.filter((s) => s.source === "flag")).toEqual([]);
    expect(out.steps.map((s) => s.id)).toEqual(
      expect.arrayContaining([
        "nudge-booking-confirmations",
        "nudge-packing",
        "nudge-pretrip",
        "nudge-add-outbound-flight",
        "nudge-add-return-flight",
        "nudge-reveal-surprise-s1",
      ]),
    );
    expect(out.steps.map((s) => s.id)).not.toContain("nudge-set-dates");
    expect(error).toHaveBeenCalled();
  });

  describe("while Travelling", () => {
    const CHAPTERS_TRIP: HomeTripInput = { ...TRIP, chaptersEnabled: true };

    beforeEach(() => {
      loadTravelLookupFor.mockResolvedValue(new Map());
      db.chapter.findMany.mockResolvedValue([]);
      db.chapter.count.mockResolvedValue(2);
      db.item.findMany.mockResolvedValue([
        { id: "i-late", stopId: "s1", date: "2026-12-08", title: "Louvre", category: "SIGHTSEEING", bookingState: "TO_BOOK", bookBy: "2026-12-01", skipped: false, nothingToAttach: false, photoAttachmentId: null },
      ]);
    });

    it("Travelling: `stepsFor('travelling', …)` output, stillToBook, payments and confirmations equal the ungated load for the same fixture", async () => {
      const ungated = await loadHomePlanningData("trip-1", "2026-12-05", "planning", CHAPTERS_TRIP, "u1");
      const gated = await loadHomePlanningData("trip-1", "2026-12-05", "travelling", CHAPTERS_TRIP, "u1");

      expect(ungated.steps.map((s) => s.id)).toEqual(
        expect.arrayContaining(["nudge-undated-chapters", "nudge-packing", "nudge-pretrip", "nudge-reveal-surprise-s1"]),
      );
      const shown = async (planning: HomePlanningData) =>
        (await loadHomeNextSteps("trip-1", "2026-12-05", "travelling", "u1", { planning, reminders: [] })).all;
      expect((await shown(ungated)).length).toBeGreaterThan(0);
      expect(await shown(gated)).toEqual(await shown(ungated));
      expect(gated.stillToBook).toEqual(ungated.stillToBook);
      expect(gated.upcomingPayments).toEqual(ungated.upcomingPayments);
      expect(gated.confirmations).toEqual(ungated.confirmations);
    });

    it("Travelling reads no checklist counts", async () => {
      await loadHomePlanningData("trip-1", "2026-12-05", "travelling", CHAPTERS_TRIP, "u1");
      expect(db.checklistItem.count).not.toHaveBeenCalled();
      expect(db.chapter.count).not.toHaveBeenCalled();
      expect(db.chapter.findMany).toHaveBeenCalledTimes(1);
    });
  });
});
