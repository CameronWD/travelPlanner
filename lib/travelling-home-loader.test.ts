import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/journal-loader", () => ({ loadTodaysJournal: vi.fn() }));
vi.mock("@/lib/guards", () => ({}));
vi.mock("@/lib/day-reads", () => ({ readDayRows: vi.fn() }));

import { buildNextTransportCard, buildTonightCard, buildDayWeatherInput } from "./travelling-home-loader";

const NOW = new Date("2026-06-10T09:00:00Z");
const transport = { mode: "FLIGHT", serviceNumber: "QF1", fromStopName: "Sydney", toStopName: "Rome", depPlace: null, arrPlace: null, depIsHome: false, arrIsHome: false };
const base = { id: "t1", depTimeLabel: "14:30", depZone: "CEST", transport, effectiveDate: "2026-06-10", homeName: "Home", now: NOW };

describe("buildNextTransportCard", () => {
  it("a departure later today is not tomorrow", () => {
    const card = buildNextTransportCard({ ...base, depAt: new Date("2026-06-10T12:30:00Z"), dateISO: "2026-06-10" });
    expect(card).toEqual({ id: "t1", mode: "FLIGHT", serviceNumber: "QF1", fromLabel: "Sydney", toLabel: "Rome", depTimeLabel: "14:30", depZone: "CEST", isTomorrow: false });
  });
  it("a departure tomorrow is tomorrow", () => {
    expect(buildNextTransportCard({ ...base, depAt: new Date("2026-06-11T08:00:00Z"), dateISO: "2026-06-11" })?.isTomorrow).toBe(true);
  });
  it("one that left an hour ago is null", () => {
    expect(buildNextTransportCard({ ...base, depAt: new Date("2026-06-10T08:00:00Z"), dateISO: "2026-06-10" })).toBeNull();
  });
  it("one in three days is null", () => {
    expect(buildNextTransportCard({ ...base, depAt: new Date("2026-06-13T08:00:00Z"), dateISO: "2026-06-13" })).toBeNull();
  });
  it("no departure is null", () => {
    expect(buildNextTransportCard({ ...base, depAt: null, dateISO: null, transport: null })).toBeNull();
  });
  it("uses the service number, never the reference", () => {
    const t = { ...transport, serviceNumber: "QF1", reference: "ABC123" };
    expect(buildNextTransportCard({ ...base, transport: t, depAt: new Date("2026-06-10T12:30:00Z"), dateISO: "2026-06-10" })?.serviceNumber).toBe("QF1");
  });
  it("falls back to place names, then Home", () => {
    const t = { ...transport, serviceNumber: null, fromStopName: null, toStopName: null, depIsHome: true, arrPlace: "Fiumicino" };
    const card = buildNextTransportCard({ ...base, transport: t, depAt: new Date("2026-06-10T12:30:00Z"), dateISO: "2026-06-10" });
    expect(card).toMatchObject({ serviceNumber: null, fromLabel: "Home", toLabel: "Fiumicino" });
  });
});

const stay = { id: "a1", name: "Hotel Roma", address: "1 Via Roma", checkIn: "2026-06-10", checkOut: "2026-06-13", checkInTime: "15:00", confirmation: "XYZ", lat: null, lng: null };

describe("buildTonightCard", () => {
  it("is the check-in day on night 1 only", () => {
    const first = buildTonightCard({ accommodation: stay, date: "2026-06-10", localMode: null });
    expect(first).toMatchObject({ id: "a1", name: "Hotel Roma", night: 1, of: 3, isCheckInDay: true, address: "1 Via Roma", checkInTime: "15:00", confirmation: "XYZ" });
    expect(first?.directionsHref).toContain("google");
    const second = buildTonightCard({ accommodation: stay, date: "2026-06-11", localMode: null });
    expect(second).toMatchObject({ night: 2, of: 3, isCheckInDay: false });
  });
  it("is null with no stay", () => {
    expect(buildTonightCard({ accommodation: null, date: "2026-06-10", localMode: null })).toBeNull();
  });
  it("is null when tonight is not a night of the stay", () => {
    expect(buildTonightCard({ accommodation: stay, date: "2026-06-09", localMode: null })).toBeNull();
  });
});

describe("buildDayWeatherInput", () => {
  it("needs coordinates", () => {
    expect(buildDayWeatherInput({ name: "Rome", lat: 41.9, lng: 12.5, timezone: "Europe/Rome" })).toEqual({ lat: 41.9, lng: 12.5, timezone: "Europe/Rome", placeName: "Rome" });
    expect(buildDayWeatherInput({ name: "Rome", lat: null, lng: null, timezone: "Europe/Rome" })).toBeNull();
    expect(buildDayWeatherInput(null)).toBeNull();
  });
});
