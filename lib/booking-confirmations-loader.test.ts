import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_SURPRISES } from "@/lib/surprise-visibility";
import { hiddenVisibility, MARKER_WHERE } from "@/test/helpers/surprise-visibility";

type FileRow = { id: string; targetType: string; targetId: string; hiddenBySurprise?: boolean };

const m = vi.hoisted(() => ({
  files: [] as FileRow[],
  loadSurpriseVisibility: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    trip: { findUniqueOrThrow: vi.fn(async () => ({ startDate: "2030-06-01", endDate: "2030-06-10", homeTimezone: "Australia/Sydney" })) },
    stop: {
      findMany: vi.fn(async () => [
        { id: "bali", name: "Bali", timezone: "Asia/Makassar", arriveDate: "2030-06-01", departDate: "2030-06-05", sortOrder: 0 },
        { id: "london", name: "London", timezone: "Europe/London", arriveDate: "2030-06-06", departDate: "2030-06-10", sortOrder: 1 },
      ]),
    },
    transport: {
      findMany: vi.fn(async () => [
        {
          id: "dps", mode: "FLIGHT", bookingState: "BOOKED", nothingToAttach: false, reference: "DHZU24",
          depPlace: "Denpasar", arrPlace: "Bangkok", depPlaceId: null, arrPlaceId: null,
          depAt: new Date("2030-06-05T03:00:00Z"), arrAt: new Date("2030-06-05T07:15:00Z"),
          fromStopId: "bali", toStopId: null, depIsHome: false, arrIsHome: false, depTimezone: null, arrTimezone: "Asia/Bangkok",
        },
        {
          id: "bkk", mode: "FLIGHT", bookingState: "BOOKED", nothingToAttach: false, reference: "dhzu24 ",
          depPlace: "Bangkok", arrPlace: "London", depPlaceId: null, arrPlaceId: null,
          depAt: new Date("2030-06-05T09:50:00Z"), arrAt: new Date("2030-06-05T21:00:00Z"),
          fromStopId: null, toStopId: "london", depIsHome: false, arrIsHome: false, depTimezone: "Asia/Bangkok", arrTimezone: null,
        },
      ]),
    },
    accommodation: { findMany: vi.fn(async () => []) },
    item: { findMany: vi.fn(async () => []) },
    snack: { findMany: vi.fn(async () => []) },
    attachment: {
      findMany: vi.fn(async ({ where }: { where: { targetId: { in: string[] }; AND?: unknown } }) => {
        const masked = JSON.stringify(where.AND) === JSON.stringify(MARKER_WHERE.attachment.AND);
        return m.files.filter((f) => where.targetId.in.includes(f.targetId) && !(masked && f.hiddenBySurprise));
      }),
    },
  },
}));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: vi.fn(async () => "eu") }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/surprise-visibility")>()),
  loadSurpriseVisibility: m.loadSurpriseVisibility,
}));

import { db } from "@/lib/db";
import { loadBookingConfirmationsToAdd, loadBookingConfirmationsNeeding, type BookingConfirmationRows } from "./booking-confirmations-loader";

describe("loadBookingConfirmationsToAdd and one booking", () => {
  beforeEach(() => {
    m.files = [];
    m.loadSurpriseVisibility.mockResolvedValue(NO_SURPRISES);
  });

  it("a Booked leg with no file whose booking partner has one needs no Booking confirmation", async () => {
    m.files = [{ id: "f1", targetType: "TRANSPORT", targetId: "bkk" }];
    expect(await loadBookingConfirmationsToAdd("trip-1", "u-viewer")).toEqual([]);
  });

  it("a Booked leg with no file, when no leg of the booking has a file, each still needs one", async () => {
    expect(await loadBookingConfirmationsToAdd("trip-1", "u-viewer")).toEqual([
      { kind: "TRANSPORT", id: "dps", label: "Bali → Bangkok", href: expect.stringContaining("/plan") },
      { kind: "TRANSPORT", id: "bkk", label: "Bangkok → London", href: expect.stringContaining("/plan") },
    ]);
  });

  it("a Booked leg with no file: a partner's file hidden from this Traveller by a Surprise does not count", async () => {
    m.loadSurpriseVisibility.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s-secret"] }));
    m.files = [{ id: "f1", targetType: "TRANSPORT", targetId: "bkk", hiddenBySurprise: true }];
    expect(await loadBookingConfirmationsToAdd("trip-1", "u-viewer")).toEqual([
      { kind: "TRANSPORT", id: "dps", label: "Bali → Bangkok", href: expect.stringContaining("/plan") },
      { kind: "TRANSPORT", id: "bkk", label: "Bangkok → London", href: expect.stringContaining("/plan") },
    ]);
  });

  it("a leg's label never names a Stop hidden from this Traveller by a Surprise", async () => {
    m.loadSurpriseVisibility.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["london"] }));
    const out = await loadBookingConfirmationsToAdd("trip-1", "u-viewer");
    expect(out.map((c) => c.id)).toEqual(["dps", "bkk"]);
    expect(out.map((c) => c.label).join("|")).not.toContain("London");
  });

  describe("with the rows the caller already read", () => {
    const rowsFor = async (visibility: BookingConfirmationRows["visibility"]): Promise<BookingConfirmationRows> => ({
      trip: await db.trip.findUniqueOrThrow({ where: { id: "trip-1" } }),
      stops: await db.stop.findMany() as BookingConfirmationRows["stops"],
      transports: await db.transport.findMany() as BookingConfirmationRows["transports"],
      accommodations: [{ id: "a-secret", nothingToAttach: false, checkOut: "2030-06-05" }],
      items: [],
      visibility,
    });

    it("preloaded rows give the same list as the self-loading path", async () => {
      const visibility = hiddenVisibility({ hiddenStopIds: ["s-secret"] });
      m.loadSurpriseVisibility.mockResolvedValue(visibility);
      const selfLoaded = await loadBookingConfirmationsToAdd("trip-1", "u-viewer");
      const preloaded = await loadBookingConfirmationsToAdd("trip-1", "u-viewer", await rowsFor(visibility));
      expect(preloaded).toEqual(selfLoaded);
      expect(preloaded.map((c) => c.id)).toEqual(["dps", "bkk"]);
    });

    it("with rows it reads no Trip, Stop, Transport, Accommodation or Item and no visibility when finding what needs a confirmation", async () => {
      const rows = await rowsFor(NO_SURPRISES);
      vi.clearAllMocks();
      const needing = await loadBookingConfirmationsNeeding("trip-1", "u-viewer", rows);
      expect(needing).toEqual([{ kind: "TRANSPORT", id: "dps" }, { kind: "TRANSPORT", id: "bkk" }, { kind: "ACCOMMODATION", id: "a-secret" }]);
      for (const model of [db.trip.findUniqueOrThrow, db.stop.findMany, db.transport.findMany, db.accommodation.findMany, db.item.findMany]) {
        expect(model).not.toHaveBeenCalled();
      }
      expect(m.loadSurpriseVisibility).not.toHaveBeenCalled();
    });
  });
});
