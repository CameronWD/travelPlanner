import { describe, it, expect } from "vitest";
import { buildComingUp } from "@/lib/coming-up";
import { formatDayLabel } from "@/lib/dates";
import type { DayRows } from "@/lib/day-view-model";

const SURPRISED = { plannerId: "u-pat", plannerName: "Pat", forIds: ["u-viv"], forNames: ["Viv"], youAreSurprised: true };

const stop = (o: Partial<DayRows["stops"][number]> & { id: string; name: string; arriveDate: string; departDate: string; sortOrder: number }) => ({
  country: "France", countryCode: "FR", timezone: "Europe/Paris", localTravelMode: null, lat: 48.57, lng: 7.75, placeId: null, surprise: null, ...o,
});
const item = (o: Partial<DayRows["items"][number]> & { id: string; date: string }) => ({
  title: `Item ${o.id}`, category: "SIGHTSEEING", startTime: null, endTime: null, sortOrder: 0, stopId: "s-paris",
  lat: null, lng: null, placeId: null, address: null, endAddress: null, endLat: null, endLng: null, endPlaceId: null, link: null, booking: null, bookingState: "NONE" as const, bookingStateSet: false,
  bookBy: null, slotTime: null, arriveByMinutes: null, refundable: null, openingHours: null, tryList: null, notes: null, hiddenFromShares: false, photoAttachmentId: null, surprise: null, skipped: false, ...o,
});
const hotel = (o: Partial<DayRows["accommodations"][number]> = {}) => ({
  id: "a-1", stopId: "s-paris", name: "Hôtel Lutèce", address: null, checkIn: "2026-12-17", checkOut: "2026-12-19", checkInTime: null, checkOutTime: null, confirmation: null, notes: null,
  lat: null, lng: null, placeId: null, bookingState: "BOOKED" as const, bookingStateSet: false, bookBy: null, ...o,
});

function rows(over: Partial<DayRows> = {}): DayRows {
  return {
    trip: { name: "Xmas", startDate: "2026-12-10", endDate: "2026-12-20", homeCurrency: "AUD", homeName: "Brisbane", homeTimezone: null, whatsAroundEnabled: false, roundTrip: true, homeLat: null, homeLng: null, drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80 },
    startDate: "2026-12-10",
    endDate: "2026-12-20",
    stops: [stop({ id: "s-paris", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-20", sortOrder: 0 })],
    items: [],
    transports: [],
    accommodations: [],
    wishlist: [],
    attachments: [],
    dayTitles: [],
    thingsToDo: [],
    ...over,
  };
}

describe("buildComingUp (spec R3.1)", () => {
  it("is the next two days, the first labelled Tomorrow", () => {
    const days = buildComingUp(rows(), "2026-12-16");
    expect(days.map((d) => [d.date, d.label])).toEqual([
      ["2026-12-17", "Tomorrow"],
      ["2026-12-18", formatDayLabel("2026-12-18")],
    ]);
  });

  it("is one day when only one is left, and none on the last day", () => {
    expect(buildComingUp(rows(), "2026-12-19").map((d) => d.date)).toEqual(["2026-12-20"]);
    expect(buildComingUp(rows(), "2026-12-20")).toEqual([]);
  });

  it("carries the Day title, the first timed thing and the count, leaving a Skipped Item out", () => {
    const [tomorrow] = buildComingUp(
      rows({
        dayTitles: [{ stopId: "s-paris", dayIndex: 7, title: "Museum day" }],
        items: [
          item({ id: "i-any", date: "2026-12-17" }),
          item({ id: "i-louvre", date: "2026-12-17", title: "Louvre", startTime: "10:00" }),
          item({ id: "i-skip", date: "2026-12-17", startTime: "08:00", skipped: true }),
        ],
      }),
      "2026-12-16",
    );
    expect(tomorrow).toMatchObject({ first: { time: "10:00", title: "Louvre" }, count: 2, surprise: null, stops: ["Paris"] });
    expect(tomorrow.title).toBe("Museum day");
  });

  it("counts the way the Day view does: a check-in counts, and is the first timed thing", () => {
    const [tomorrow] = buildComingUp(
      rows({
        accommodations: [hotel({ checkInTime: "15:00" })],
        items: [item({ id: "i-late", date: "2026-12-17", title: "Dinner", startTime: "19:00" })],
      }),
      "2026-12-16",
    );
    expect(tomorrow.count).toBe(2);
    expect(tomorrow.first).toEqual({ time: "15:00", title: "Check-in: Hôtel Lutèce" });
  });

  it("lists both Stops on a Changeover day, leaving first, and none on a gap day", () => {
    const changeover = rows({
      stops: [
        stop({ id: "s-paris", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-17", sortOrder: 0 }),
        stop({ id: "s-lyon", name: "Lyon", arriveDate: "2026-12-17", departDate: "2026-12-19", sortOrder: 1 }),
      ],
    });
    expect(buildComingUp(changeover, "2026-12-16")[0].stops).toEqual(["Paris", "Lyon"]);
    const gap = rows({
      stops: [
        stop({ id: "s-paris", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-16", sortOrder: 0 }),
        stop({ id: "s-lyon", name: "Lyon", arriveDate: "2026-12-19", departDate: "2026-12-20", sortOrder: 1 }),
      ],
    });
    expect(buildComingUp(gap, "2026-12-16")[0].stops).toEqual([]);
  });

  it("reveals nothing of a day that is wholly a Surprise", () => {
    const secret = rows({
      stops: [
        stop({ id: "s-paris", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-16", sortOrder: 0 }),
        stop({ id: "s-rome", name: "Rome", arriveDate: "2026-12-17", departDate: "2026-12-17", sortOrder: 1, surprise: SURPRISED }),
      ],
      items: [item({ id: "i-1", date: "2026-12-17", startTime: "10:00", stopId: "s-rome" })],
    });
    expect(buildComingUp(secret, "2026-12-16")[0]).toEqual({
      date: "2026-12-17", label: "Tomorrow", title: null, stops: [], first: null, count: 0, surprise: { plannedByName: "Pat" },
    });
  });

  it("neither counts nor leads with a Surprise placeholder Item, and leaves a Surprise Stop out of the Stops", () => {
    const [tomorrow] = buildComingUp(
      rows({
        stops: [
          stop({ id: "s-paris", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-17", sortOrder: 0 }),
          stop({ id: "s-rome", name: "Rome", arriveDate: "2026-12-17", departDate: "2026-12-19", sortOrder: 1, surprise: SURPRISED }),
        ],
        items: [
          item({ id: "i-secret", date: "2026-12-17", title: "Surprise", startTime: "08:00", surprise: SURPRISED }),
          item({ id: "i-real", date: "2026-12-17", title: "Louvre", startTime: "11:00" }),
        ],
      }),
      "2026-12-16",
    );
    expect(tomorrow.surprise).toBeNull();
    expect(tomorrow.stops).toEqual(["Paris"]);
    expect(tomorrow.first).toEqual({ time: "11:00", title: "Louvre" });
    expect(tomorrow.count).toBe(1);
  });
});
