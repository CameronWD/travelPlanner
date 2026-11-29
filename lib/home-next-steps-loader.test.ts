import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextStep } from "@/lib/next-steps";

const db = vi.hoisted(() => ({ trip: { findUniqueOrThrow: vi.fn() } }));
const loadHomePlanningData = vi.hoisted(() => vi.fn());
const loadBookingConfirmationsToAdd = vi.hoisted(() => vi.fn());
const listRemindersForTrip = vi.hoisted(() => vi.fn());

vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: vi.fn(async () => "eu") }));
vi.mock("@/lib/desktop-home-loader", () => ({ loadHomePlanningData }));
vi.mock("@/lib/booking-confirmations-loader", () => ({ loadBookingConfirmationsToAdd }));
vi.mock("@/lib/reminder-reads", () => ({ listRemindersForTrip }));

import { loadHomeNextSteps } from "./home-next-steps-loader";

const flagStep: NextStep = {
  id: "stop-no-accom-s1",
  title: "Paris has no stay",
  href: "/trips/eu/plan" as NextStep["href"],
  severity: "warning",
  source: "flag",
};
const nudge: NextStep = { id: "nudge-set-dates", title: "Set your trip dates", href: "/trips/eu/plan" as NextStep["href"], severity: "info", source: "nudge" };

const planning = (steps: NextStep[]) => ({
  steps,
  stillToBook: [{ id: "t1", kind: "TRANSPORT", title: "Train A → B", subtitle: "x", href: "/trips/eu/plan", bookBy: null }],
  upcomingPayments: [{ costId: "c1", label: "Hotel", costMinor: 1, currency: "EUR", homeMinor: 1, homeCurrency: "EUR", dueDate: "2026-12-02", daysUntil: 1 }],
});

beforeEach(() => {
  vi.clearAllMocks();
  db.trip.findUniqueOrThrow.mockResolvedValue({ id: "trip-1", startDate: "2026-12-04", endDate: "2026-12-20" });
  loadBookingConfirmationsToAdd.mockResolvedValue([]);
  listRemindersForTrip.mockResolvedValue([]);
});

describe("loadHomeNextSteps", () => {
  it("Travelling returns Flag-derived rows", async () => {
    loadHomePlanningData.mockResolvedValue(planning([flagStep]));
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "travelling", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["payment-c1", "book-t1", "stop-no-accom-s1"]);
  });

  it("Sketching with a To-book thing gets that row", async () => {
    loadHomePlanningData.mockResolvedValue(planning([nudge]));
    const out = await loadHomeNextSteps("trip-1", "2026-12-01", "sketching", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["nudge-set-dates", "payment-c1", "book-t1"]);
    expect(loadBookingConfirmationsToAdd).toHaveBeenCalledWith("trip-1", "u1");
  });

  it("Sketching with nothing to book has nudges and Reminders only", async () => {
    loadHomePlanningData.mockResolvedValue({ steps: [nudge], stillToBook: [], upcomingPayments: [] });
    listRemindersForTrip.mockResolvedValue([
      { id: "r1", title: "Call", date: "2026-12-01", notes: null, stopId: null, stopName: null, itemId: null, itemTitle: null, transportId: null, transportLabel: null, dismissed: false },
    ]);
    const out = await loadHomeNextSteps("trip-1", "2026-12-01", "sketching", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["nudge-set-dates", "reminder-r1"]);
  });

  it("reads every Surprise-masked source as the viewer, so a hidden Stop's things never reach the list", async () => {
    loadHomePlanningData.mockResolvedValue({ steps: [], stillToBook: [], upcomingPayments: [] });
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "planning", "u-viewer");
    expect(loadHomePlanningData).toHaveBeenCalledWith("trip-1", "2026-12-05", "planning", expect.objectContaining({ id: "trip-1" }), "u-viewer");
    expect(loadBookingConfirmationsToAdd).toHaveBeenCalledWith("trip-1", "u-viewer");
    expect(listRemindersForTrip).toHaveBeenCalledWith("trip-1", "2026-12-05");
    expect(out.total).toBe(0);
  });
});
