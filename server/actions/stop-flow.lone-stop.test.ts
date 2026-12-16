import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { scheduleLoneStopTx, shiftStopPayloadTx } from "./stop-flow";

function tx(opts: {
  trip: { startDate: string | null; endDate: string | null } | null;
  stops: Array<{ id: string; arriveDate: string | null; departDate: string | null; timezone: string | null; country: string | null; countryCode: string | null; lat?: number | null; lng?: number | null }>;
  items?: Array<{ id: string; date: string; stopId: string }>;
  accommodations?: Array<{ id: string; checkIn: string; checkOut: string }>;
}) {
  const update = vi.fn().mockResolvedValue({});
  const findMany = vi.fn().mockResolvedValue(opts.stops);
  const itemUpdate = vi.fn().mockResolvedValue({});
  const accommodationUpdate = vi.fn().mockResolvedValue({});
  return {
    client: {
      trip: { findUnique: vi.fn().mockResolvedValue(opts.trip) },
      stop: { findMany, update, findUnique: vi.fn().mockResolvedValue({ tripId: "trip1" }) },
      item: { findMany: vi.fn().mockResolvedValue(opts.items ?? []), update: itemUpdate },
      accommodation: { findMany: vi.fn().mockResolvedValue(opts.accommodations ?? []), update: accommodationUpdate },
    } as never,
    update,
    findMany,
    itemUpdate,
    accommodationUpdate,
  };
}

// lib/tz.ts COUNTRY_TO_TZ keys both "au" and "australia" to "Australia/Sydney"
// (not "Australia/Brisbane" as a first draft might assume) — see task-1 brief.
const rough = { id: "s1", arriveDate: null, departDate: null, timezone: null, country: "Australia", countryCode: "au" };

describe("scheduleLoneStopTx (ADR 0073)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("schedules a rough lone Stop to the Trip's dates and derives its timezone", async () => {
    const t = tx({ trip: { startDate: "2026-11-04", endDate: "2026-11-05" }, stops: [rough] });
    await expect(scheduleLoneStopTx(t.client, "trip1", "fill")).resolves.toBe(true);
    expect(t.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: "trip1" } }));
    expect(t.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { arriveDate: "2026-11-04", departDate: "2026-11-05", nights: null, timezone: "Australia/Sydney" },
    });
  });

  it("a rough lone Stop with a point takes the zone at its point, not the country's (F3)", async () => {
    const t = tx({ trip: { startDate: "2026-11-04", endDate: "2026-11-05" }, stops: [{ ...rough, lat: -31.95, lng: 115.86 }] });
    await expect(scheduleLoneStopTx(t.client, "trip1", "fill")).resolves.toBe(true);
    expect(t.findMany).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({ lat: true, lng: true }) }));
    expect(t.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { arriveDate: "2026-11-04", departDate: "2026-11-05", nights: null, timezone: "Australia/Perth" },
    });
  });

  it("does nothing when the Trip has no end date", async () => {
    const t = tx({ trip: { startDate: "2026-11-04", endDate: null }, stops: [rough] });
    await expect(scheduleLoneStopTx(t.client, "trip1", "fill")).resolves.toBe(false);
    expect(t.update).not.toHaveBeenCalled();
  });

  it("does nothing when the plan has two Stops", async () => {
    const t = tx({ trip: { startDate: "2026-11-04", endDate: "2026-11-05" }, stops: [rough, { ...rough, id: "s2" }] });
    await expect(scheduleLoneStopTx(t.client, "trip1", "fill")).resolves.toBe(false);
    expect(t.update).not.toHaveBeenCalled();
  });

  it("fill leaves a scheduled lone Stop alone", async () => {
    const scheduled = { ...rough, arriveDate: "2026-11-04", departDate: "2026-11-04", timezone: "Australia/Sydney" };
    const t = tx({ trip: { startDate: "2026-11-04", endDate: "2026-11-05" }, stops: [scheduled] });
    await expect(scheduleLoneStopTx(t.client, "trip1", "fill")).resolves.toBe(false);
    expect(t.update).not.toHaveBeenCalled();
  });

  it("follow moves a scheduled lone Stop onto the Trip's dates and keeps its timezone", async () => {
    const scheduled = { ...rough, arriveDate: "2026-11-04", departDate: "2026-11-04", timezone: "Australia/Sydney" };
    const t = tx({ trip: { startDate: "2026-11-10", endDate: "2026-11-12" }, stops: [scheduled] });
    await expect(scheduleLoneStopTx(t.client, "trip1", "follow")).resolves.toBe(true);
    expect(t.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { arriveDate: "2026-11-10", departDate: "2026-11-12", nights: null, timezone: "Australia/Sydney" },
    });
  });

  it("follow is a no-op when the Stop already matches", async () => {
    const scheduled = { ...rough, arriveDate: "2026-11-04", departDate: "2026-11-05", timezone: "Australia/Sydney" };
    const t = tx({ trip: { startDate: "2026-11-04", endDate: "2026-11-05" }, stops: [scheduled] });
    await expect(scheduleLoneStopTx(t.client, "trip1", "follow")).resolves.toBe(false);
  });

  it("follow shifts the Stop's payload: dated Items and Accommodation move with it", async () => {
    const scheduled = { ...rough, arriveDate: "2026-11-04", departDate: "2026-11-06", timezone: "Australia/Sydney" };
    const t = tx({
      trip: { startDate: "2026-11-10", endDate: "2026-11-12" },
      stops: [scheduled],
      items: [{ id: "i1", date: "2026-11-05", stopId: "s1" }],
      accommodations: [{ id: "a1", checkIn: "2026-11-04", checkOut: "2026-11-06" }],
    });
    await expect(scheduleLoneStopTx(t.client, "trip1", "follow")).resolves.toBe(true);
    expect(t.itemUpdate).toHaveBeenCalledWith({ where: { id: "i1" }, data: { date: "2026-11-11", skipped: false } });
    expect(t.accommodationUpdate).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { checkIn: "2026-11-10", checkOut: "2026-11-12" },
    });
  });

  it("fill (rough to dated) has no payload to shift", async () => {
    const t = tx({ trip: { startDate: "2026-11-04", endDate: "2026-11-05" }, stops: [rough] });
    await scheduleLoneStopTx(t.client, "trip1", "fill");
    expect(t.itemUpdate).not.toHaveBeenCalled();
    expect(t.accommodationUpdate).not.toHaveBeenCalled();
  });
});

describe("shiftStopPayloadTx and Skipped (CONTEXT.md Skipped)", () => {
  it("a ripple that moves an Item's day clears Skipped; a re-file that keeps its day leaves it", async () => {
    const t = tx({
      trip: null,
      stops: [{ ...rough, id: "s2", arriveDate: "2026-11-04", departDate: "2026-11-08", timezone: null }],
      items: [{ id: "moved", date: "2026-11-05", stopId: "s1" }, { id: "kept", date: "2026-11-07", stopId: "s1" }],
    });
    await shiftStopPayloadTx(t.client, { id: "s1", arriveDate: "2026-11-04" }, "2026-11-04", "2026-11-06");
    await shiftStopPayloadTx(t.client, { id: "s1", arriveDate: "2026-11-04" }, "2026-11-05", "2026-11-07");
    expect(t.itemUpdate).toHaveBeenCalledWith({ where: { id: "kept" }, data: { date: "2026-11-07", stopId: "s2" } });
    expect(t.itemUpdate).toHaveBeenCalledWith({ where: { id: "moved" }, data: { date: "2026-11-06", skipped: false } });
  });
});

describe("shiftStopPayloadTx and Unplanned", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-06T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("a shift past the Trip's today clears the mark; one that stays on or before today keeps it", async () => {
    const t = tx({
      trip: { homeTimezone: "UTC", stops: [] } as never,
      stops: [{ ...rough, arriveDate: "2026-11-04", departDate: "2026-11-10", timezone: "UTC" }],
      items: [
        { id: "ahead", date: "2026-11-06", stopId: "s1", unplanned: true },
        { id: "kept", date: "2026-11-05", stopId: "s1", unplanned: true },
        { id: "plain", date: "2026-11-04", stopId: "s1", unplanned: false },
      ] as never,
    });
    await shiftStopPayloadTx(t.client, { id: "s1", arriveDate: "2026-11-04" }, "2026-11-05", "2026-11-11");
    expect(t.itemUpdate).toHaveBeenCalledWith({ where: { id: "ahead" }, data: { date: "2026-11-07", skipped: false, unplanned: false } });
    expect(t.itemUpdate).toHaveBeenCalledWith({ where: { id: "kept" }, data: { date: "2026-11-06", skipped: false, unplanned: true } });
    expect(t.itemUpdate).toHaveBeenCalledWith({ where: { id: "plain" }, data: { date: "2026-11-05", skipped: false } });
  });
});
