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
const STOP = { id: "s1", name: "Paris", sortOrder: 0, lat: null, lng: null, countryCode: null, arriveDate: null, departDate: null, nights: 2 };

const planning = (steps: NextStep[], extra: Record<string, unknown> = {}) => ({
  steps,
  planStops: [STOP],
  stillToBook: [{ id: "t1", kind: "TRANSPORT", title: "Train A → B", subtitle: "x", href: "/trips/eu/plan", bookBy: null }],
  upcomingPayments: [{ costId: "c1", label: "Hotel", costMinor: 1, currency: "EUR", homeMinor: 1, homeCurrency: "EUR", dueDate: "2026-12-02", daysUntil: 1 }],
  confirmations: [],
  ...extra,
});
const empty = (extra: Record<string, unknown> = {}) => ({ steps: [], planStops: [STOP], stillToBook: [], upcomingPayments: [], confirmations: [], ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  db.trip.findUniqueOrThrow.mockResolvedValue({ id: "trip-1", startDate: "2026-12-04", endDate: "2026-12-20" });
  listRemindersForTrip.mockResolvedValue([]);
});

describe("loadHomeNextSteps", () => {
  it("Travelling returns Flag-derived rows", async () => {
    loadHomePlanningData.mockResolvedValue(planning([flagStep]));
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "travelling", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["payment-c1", "book-t1", "stop-no-accom-s1"]);
  });

  it("while Travelling, puts info Flags behind See all", async () => {
    const info: NextStep = { ...flagStep, id: "missing-connection-a-b", severity: "info" };
    loadHomePlanningData.mockResolvedValue(planning([flagStep, info, nudge]));
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "travelling", "u1");
    expect(out.all.map((r) => r.id)).toContain("stop-no-accom-s1");
    expect(out.all.map((r) => r.id)).not.toContain("missing-connection-a-b");
    expect(out.all.map((r) => r.id)).not.toContain("nudge-set-dates");
    expect(out.more.map((r) => r.id)).toEqual(["missing-connection-a-b"]);
  });

  it("has nothing behind See all while Planning", async () => {
    const info: NextStep = { ...flagStep, id: "missing-connection-a-b", severity: "info" };
    loadHomePlanningData.mockResolvedValue(planning([flagStep, info, nudge]));
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "planning", "u1");
    expect(out.more).toEqual([]);
    expect(out.all.map((r) => r.id)).toContain("missing-connection-a-b");
  });

  it("Sketching with a To-book thing gets that row", async () => {
    loadHomePlanningData.mockResolvedValue(planning([nudge]));
    const out = await loadHomeNextSteps("trip-1", "2026-12-01", "sketching", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["nudge-set-dates", "payment-c1", "book-t1"]);
  });

  it("Sketching with nothing to book has nudges and Reminders only", async () => {
    loadHomePlanningData.mockResolvedValue(empty({ steps: [nudge] }));
    listRemindersForTrip.mockResolvedValue([
      { id: "r1", title: "Call", date: "2026-12-01", notes: null, stopId: null, stopName: null, itemId: null, itemTitle: null, transportId: null, transportLabel: null, dismissed: false },
    ]);
    const out = await loadHomeNextSteps("trip-1", "2026-12-01", "sketching", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["nudge-set-dates", "reminder-r1"]);
  });

  it("reads every Surprise-masked source as the viewer, so a hidden Stop's things never reach the list", async () => {
    loadHomePlanningData.mockResolvedValue(empty());
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "planning", "u-viewer");
    expect(loadHomePlanningData).toHaveBeenCalledWith("trip-1", "2026-12-05", "planning", expect.objectContaining({ id: "trip-1" }), "u-viewer");
    expect(listRemindersForTrip).toHaveBeenCalledWith("trip-1", "2026-12-05");
    expect(out.total).toBe(0);
  });

  it("takes the booking confirmations the planning load already read, and never reads them again", async () => {
    loadHomePlanningData.mockResolvedValue(empty({ confirmations: [{ kind: "TRANSPORT", id: "t9", label: "Train A → B", href: "/trips/eu/plan" }] }));
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "planning", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["confirmation-TRANSPORT-t9"]);
    expect(loadBookingConfirmationsToAdd).not.toHaveBeenCalled();
  });

  it("with the page's planning data and Reminders, reads nothing at all", async () => {
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "planning", "u1", {
      planning: planning([flagStep]) as never,
      reminders: [],
    });
    expect(out.all.map((r) => r.id)).toEqual(["payment-c1", "book-t1", "stop-no-accom-s1"]);
    expect(loadHomePlanningData).not.toHaveBeenCalled();
    expect(db.trip.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(listRemindersForTrip).not.toHaveBeenCalled();
    expect(loadBookingConfirmationsToAdd).not.toHaveBeenCalled();
  });

  it("suggests adding a Stop while Planning when the trip has none", async () => {
    loadHomePlanningData.mockResolvedValue(empty({ planStops: [] }));
    const out = await loadHomeNextSteps("trip-1", "2026-12-01", "planning", "u1");
    expect(out.all.map((r) => r.title)).toEqual(["Add your first stop"]);
    expect(out.all[0].href).toBe("/trips/eu/plan?add=stop");
  });

  it("leaves the first Stop out while Sketching, where Home's empty state already asks for one", async () => {
    loadHomePlanningData.mockResolvedValue(empty({ steps: [nudge], planStops: [] }));
    const out = await loadHomeNextSteps("trip-1", "2026-12-01", "sketching", "u1");
    expect(out.all.map((r) => r.title)).toEqual(["Set your trip dates"]);
  });
});

describe("loadHomeNextSteps by Phase", () => {
  const reminder = (id: string, date: string) => ({
    id, title: `Remind ${id}`, date, notes: null, stopId: null, stopName: null, itemId: null, itemTitle: null, transportId: null, transportLabel: null, dismissed: false,
  });
  const step = (id: string, source: "flag" | "nudge", severity: "warning" | "info"): NextStep => ({
    id, title: id, href: "/trips/eu/plan" as NextStep["href"], severity, source,
  });
  const STEPS = [
    step("nudge-reveal-surprise-s9", "nudge", "info"),
    step("nudge-packing", "nudge", "info"),
    step("nudge-set-home-base", "nudge", "info"),
    step("stop-no-accom-s1", "flag", "warning"),
    step("empty-day-2026-12-07", "flag", "info"),
    step("book-by-overdue-t1", "flag", "warning"),
  ];
  const full = () =>
    planning(STEPS, {
      stillToBook: [
        { id: "t1", kind: "TRANSPORT", title: "Train A → B", subtitle: "x", href: "/trips/eu/plan", bookBy: "2026-12-01" },
        { id: "i1", kind: "ITEM", title: "Tour", subtitle: "x", href: "/trips/eu/plan", bookBy: null },
      ],
      confirmations: [{ kind: "ITEM", id: "i2", label: "Opera", href: "/trips/eu/files" }],
    });

  beforeEach(() => listRemindersForTrip.mockResolvedValue([reminder("r1", "2026-12-06"), reminder("r2", "2026-12-12")]));

  it.each(["sketching", "planning", "final-prep"] as const)("%s keeps every rank, the reveal nudge and info Flags included", async (phase) => {
    loadHomePlanningData.mockResolvedValue(full());
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", phase, "u1");
    expect(out.all.map((r) => r.id)).toEqual([
      "nudge-reveal-surprise-s9", "book-t1", "payment-c1", "reminder-r1", "book-i1",
      "stop-no-accom-s1", "nudge-packing", "nudge-set-home-base", "empty-day-2026-12-07", "confirmation-ITEM-i2",
    ]);
  });

  it("while Travelling holds only what is due: overdue bookings, payments, Reminders, other bookings, warning Flags and confirmations", async () => {
    loadHomePlanningData.mockResolvedValue(full());
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "travelling", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["book-t1", "payment-c1", "reminder-r1", "book-i1", "stop-no-accom-s1", "confirmation-ITEM-i2"]);
    expect(out.all.find((r) => r.id === "book-t1")!.kind).toBe("book-overdue");
  });

  it("while Travelling leaves the reveal nudge to its own card, and never asks for a first Stop", async () => {
    loadHomePlanningData.mockResolvedValue(planning([step("nudge-reveal-surprise-s9", "nudge", "info")], { planStops: [] }));
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "travelling", "u1");
    expect(out.all.map((r) => r.id)).not.toContain("nudge-reveal-surprise-s9");
    expect(out.all.map((r) => r.id)).not.toContain("nudge-first-stop");
  });

  it("while Past holds only Reminders due today or tomorrow, and never runs the planning load", async () => {
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "past", "u1");
    expect(out.all.map((r) => r.id)).toEqual(["reminder-r1"]);
    expect(loadHomePlanningData).not.toHaveBeenCalled();
    expect(db.trip.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it("while Past with the page's Reminders reads nothing", async () => {
    const out = await loadHomeNextSteps("trip-1", "2026-12-05", "past", "u1", { reminders: [reminder("r3", "2026-12-05")] });
    expect(out.all.map((r) => r.id)).toEqual(["reminder-r3"]);
    expect(listRemindersForTrip).not.toHaveBeenCalled();
    expect(loadHomePlanningData).not.toHaveBeenCalled();
  });
});
