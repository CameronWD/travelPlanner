import { beforeEach, describe, expect, it, vi } from "vitest";

const legTravelNow = vi.hoisted(() => vi.fn());
vi.mock("@/lib/travel-times/refresh", () => ({ legTravelNow }));

import { loadReadyLegs } from "./home-journey-loader";
import type { JourneyLeg } from "@/lib/home-journey";

const d = (s: string) => new Date(s);
const OOL = "Gold Coast Airport (OOL)";
const BNE = "Brisbane Airport (BNE)";
const HOME = { lat: -28.0, lng: 153.4 };
const OOL_PT = { lat: -28.1644, lng: 153.5047 };
const BNE_PT = { lat: -27.3842, lng: 153.1175 };

const trip = {
  homeLat: HOME.lat, homeLng: HOME.lng, homeAddressLat: null, homeAddressLng: null,
  roundTrip: true, drivingWindingFactor: 1.5, drivingAvgSpeedKph: 80,
};
const OPTS = { windingFactor: 1.5, avgSpeedKph: 80 };

const oolFlight: JourneyLeg = {
  id: "va83", mode: "FLIGHT", depPlace: OOL, depLat: OOL_PT.lat, depLng: OOL_PT.lng, toStopId: "s1",
  depAt: d("2026-12-04T07:50:00Z"), depCountryCode: "au", arrCountryCode: "id",
};
const toDoha: JourneyLeg = { id: "r", mode: "FLIGHT", fromStopId: "s9", arrPlace: "Doha", arrAt: d("2026-12-28T20:00:00Z") };
const toBne: JourneyLeg = {
  id: "q", mode: "FLIGHT", depPlace: "Doha", arrPlace: BNE, arrLat: BNE_PT.lat, arrLng: BNE_PT.lng,
  depAt: d("2026-12-28T23:00:00Z"), arrAt: d("2026-12-29T05:10:00Z"),
};

beforeEach(() => {
  legTravelNow.mockReset();
  legTravelNow.mockResolvedValue({ minutes: 31, distanceKm: 20, mode: "drive", estimated: false, polyline: null });
});

describe("loadReadyLegs", () => {
  it("times the way out to arrive before an international flight, driving from Home to the airport", async () => {
    const r = await loadReadyLegs({ trip, firstStopId: "s1", lastStopId: "s9", legs: [oolFlight] });
    expect(r.out).toMatchObject({
      direction: "out", mode: "CAR", depAt: "2026-12-04T05:19:00.000Z", arrAt: "2026-12-04T05:50:00.000Z", minutes: 31, estimated: false,
    });
    expect(r.out?.point.name).toBe(OOL);
    expect(r.home).toBeNull();
    expect(legTravelNow).toHaveBeenCalledTimes(1);
    expect(legTravelNow).toHaveBeenCalledWith("DRIVE", HOME, OOL_PT, OPTS, undefined);
  });

  it("routes the way home from the airport to Home, leaving after landing", async () => {
    const now = d("2026-12-02T00:00:00Z");
    const r = await loadReadyLegs({ trip, firstStopId: "s1", lastStopId: "s9", legs: [toDoha, toBne], now });
    expect(r.home).toMatchObject({ direction: "home", mode: "CAR", depAt: "2026-12-29T05:55:00.000Z", arrAt: "2026-12-29T06:26:00.000Z" });
    expect(legTravelNow).toHaveBeenCalledWith("DRIVE", BNE_PT, HOME, OPTS, now);
  });

  it("walks when the point is within walking distance of Home, as a Stop's local hop would", async () => {
    legTravelNow.mockResolvedValue({ minutes: 9, distanceKm: 0.6, mode: "walk", estimated: true, polyline: null });
    const station = { lat: HOME.lat + 0.005, lng: HOME.lng };
    const train: JourneyLeg = { id: "t", mode: "TRAIN", depPlace: "Central", depLat: station.lat, depLng: station.lng, toStopId: "s1", depAt: d("2026-12-04T07:00:00Z") };
    const r = await loadReadyLegs({ trip, firstStopId: "s1", lastStopId: null, legs: [train] });
    expect(r.out).toMatchObject({ mode: "WALK", estimated: true, arrAt: "2026-12-04T06:45:00.000Z", depAt: "2026-12-04T06:36:00.000Z" });
    expect(legTravelNow).toHaveBeenCalledWith("WALK", HOME, station, OPTS, undefined);
  });

  it("routes to the Home address when one is set", async () => {
    const address = { lat: -27.9, lng: 153.3 };
    await loadReadyLegs({ trip: { ...trip, homeAddressLat: address.lat, homeAddressLng: address.lng }, firstStopId: "s1", lastStopId: null, legs: [oolFlight] });
    expect(legTravelNow).toHaveBeenCalledWith("DRIVE", address, OOL_PT, OPTS, undefined);
  });

  it("gives no ready legs, and looks nothing up, with no Home point", async () => {
    const r = await loadReadyLegs({
      trip: { ...trip, homeLat: null, homeLng: null }, firstStopId: "s1", lastStopId: "s9", legs: [oolFlight, toDoha, toBne],
    });
    expect(r).toEqual({ out: null, home: null });
    expect(legTravelNow).not.toHaveBeenCalled();
  });

  it("gives no ready leg for a point without coordinates", async () => {
    const r = await loadReadyLegs({ trip, firstStopId: "s1", lastStopId: null, legs: [{ ...oolFlight, depLat: null, depLng: null }] });
    expect(r).toEqual({ out: null, home: null });
    expect(legTravelNow).not.toHaveBeenCalled();
  });

  it("looks nothing up when the journey already reaches Home", async () => {
    const drive: JourneyLeg = { id: "drive", mode: "CAR", depIsHome: true, arrPlace: OOL, arrAt: d("2026-12-04T05:00:00Z") };
    expect(await loadReadyLegs({ trip, firstStopId: "s1", lastStopId: null, legs: [drive, oolFlight] })).toEqual({ out: null, home: null });
    expect(legTravelNow).not.toHaveBeenCalled();
  });

  it("reads a null roundTrip as a round trip, as the Flags do", async () => {
    const r = await loadReadyLegs({ trip: { ...trip, roundTrip: null }, firstStopId: "s1", lastStopId: "s9", legs: [toDoha, toBne] });
    expect(r.home).not.toBeNull();
  });
});
