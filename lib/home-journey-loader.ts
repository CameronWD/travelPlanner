import { journeyShortfalls, readyLeg, type JourneyLeg, type ReadyLegs, type Shortfall } from "@/lib/home-journey";
import { homePointOf, resolveHop } from "@/lib/travel-times/hops";
import { legTravelNow } from "@/lib/travel-times/refresh";

export async function loadReadyLegs(input: {
  trip: {
    homeLat: number | null; homeLng: number | null;
    homeAddressLat?: number | null; homeAddressLng?: number | null;
    roundTrip: boolean | null;
    drivingWindingFactor: number; drivingAvgSpeedKph: number;
  };
  firstStopId: string | null;
  lastStopId: string | null;
  legs: JourneyLeg[];
  now?: Date;
}): Promise<ReadyLegs> {
  const { trip, now } = input;
  const home = homePointOf(trip);
  const shortfalls = journeyShortfalls(input.legs, input.firstStopId, input.lastStopId, trip.roundTrip ?? true);
  const opts = { windingFactor: trip.drivingWindingFactor, avgSpeedKph: trip.drivingAvgSpeedKph };

  const ready = async (s: Shortfall | null) => {
    const { lat, lng } = s?.point ?? {};
    if (!s || !home || lat == null || lng == null) return null;
    const point = { lat, lng };
    const routeMode = resolveHop(point, home, "DRIVE", null, new Map(), opts).mode === "walk" ? "WALK" : "DRIVE";
    const [from, to] = s.direction === "out" ? [home, point] : [point, home];
    const travel = await legTravelNow(routeMode, from, to, opts, now);
    return readyLeg(s, { routeMode, minutes: travel.minutes, estimated: travel.estimated });
  };

  const [out, back] = await Promise.all([ready(shortfalls.out), ready(shortfalls.home)]);
  return { out, home: back };
}
