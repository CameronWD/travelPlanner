import { describe, expect, it } from "vitest";
import { zonedWallTimeToInstant } from "@/lib/tz";
import type { SourceSnapshot } from "../preview-trip";
import { pickMoments } from "./moments";

const BNE = "Australia/Brisbane";
const VIE = "Europe/Vienna";
const TYO = "Asia/Tokyo";

const at = (date: string, hhmm: string, zone: string) => zonedWallTimeToInstant(date, hhmm, zone);

function stop(id: string, sortOrder: number, arriveDate: string, departDate: string, nights: number, timezone: string, surprise = false) {
  return {
    id, name: `Stop ${id}`, sortOrder, arriveDate, departDate, nights, timezone,
    surprisePlannerId: (surprise ? "planner" : null) as string | null,
    surpriseForIds: null as string | null,
  };
}

function transport(id: string, o: Record<string, unknown>) {
  return { id, fromStopId: null, toStopId: null, depIsHome: false, arrIsHome: false, depPlace: null, arrPlace: null, ...o };
}

function item(id: string, stopId: string, date: string | null) {
  return { id, stopId, date, title: `Secret ${id}` };
}

function build(opts: { cSurprise?: boolean; cForIdsOnly?: boolean; abDep?: string; bNights?: number; dNights?: number } = {}): SourceSnapshot {
  const bNights = opts.bNights ?? 4;
  const dNights = opts.dNights ?? 3;
  const stops = [
    stop("A", 0, "2027-03-10", "2027-03-12", 2, VIE),
    stop("B", 1, "2027-03-12", `2027-03-${12 + bNights}`, bNights, VIE),
  ];
  const c = stop("C", 2, "2027-03-16", "2027-03-21", 5, TYO, opts.cSurprise ?? true);
  const d = stop("D", 3, "2027-03-21", `2027-03-${21 + dNights}`, dNights, TYO);
  if (opts.cForIdsOnly) {
    c.surprisePlannerId = null;
    c.surpriseForIds = '["u1"]';
  }
  const all = [...stops, c, d];
  const isS = (s: { surprisePlannerId: string | null; surpriseForIds: string | null }) => s.surprisePlannerId || s.surpriseForIds;
  const real = all.filter((s) => !isS(s));
  const surprise = all.filter(isS);
  const transports = [
    transport("drive", { arrIsHome: false, depIsHome: true, toStopId: null, depAt: at("2027-03-09", "06:00", BNE), arrAt: at("2027-03-09", "07:00", BNE) }),
    transport("flight", { depIsHome: true, toStopId: "A", depAt: at("2027-03-09", "10:00", BNE), arrAt: at("2027-03-10", "08:00", VIE) }),
    transport("ab", { fromStopId: "A", toStopId: "B", depAt: at("2027-03-12", opts.abDep ?? "09:00", VIE), arrAt: at("2027-03-12", "11:00", VIE) }),
    transport("bc", { fromStopId: "B", toStopId: "C", depAt: at("2027-03-16", "08:00", VIE), arrAt: at("2027-03-17", "06:00", TYO) }),
    transport("cd", { fromStopId: "C", toStopId: "D", depAt: at("2027-03-21", "08:00", TYO), arrAt: at("2027-03-21", "10:00", TYO) }),
    transport("home", { fromStopId: "D", arrIsHome: true, depAt: at("2027-03-24", "09:00", TYO), arrAt: at("2027-03-24", "20:00", BNE) }),
  ];
  const items = [item("1", "B", "2027-03-13"), item("2", "B", "2027-03-14"), item("3", "B", "2027-03-14"), item("4", "A", "2027-03-11"), item("5", "B", null)];
  return {
    trip: { id: "t", homeName: "Brisbane", homeTimezone: BNE, startDate: "2027-03-09", endDate: "2027-03-24" },
    stops: real,
    surpriseStops: surprise,
    transports,
    items,
  } as unknown as SourceSnapshot;
}

const find = (ms: ReturnType<typeof pickMoments>, id: string) => ms.find((m) => m.id === id)!;

describe("pickMoments", () => {
  const ms = pickMoments(build());

  it("returns seven distinct moments in order", () => {
    expect(ms.map((m) => m.id)).toEqual(["before", "first-leg", "stop", "changeover", "transit", "last-leg", "after"]);
    for (const m of ms) expect(Number.isNaN(m.at.getTime())).toBe(false);
    expect(new Set(ms.map((m) => m.at.getTime())).size).toBe(7);
  });

  it("puts before and after at noon Home time", () => {
    expect(find(ms, "before").at).toEqual(at("2027-03-04", "12:00", BNE));
    expect(find(ms, "after").at).toEqual(at("2027-03-26", "12:00", BNE));
  });

  it("puts first-leg inside the flight to A, not the drive", () => {
    const t = find(ms, "first-leg").at.getTime();
    expect(t).toBeGreaterThan(at("2027-03-09", "10:00", BNE).getTime());
    expect(t).toBeLessThan(at("2027-03-10", "08:00", VIE).getTime());
  });

  it("picks B on its second day at 10:00, not the longer Surprise", () => {
    const m = find(ms, "stop");
    expect(m.at).toEqual(at("2027-03-13", "10:00", VIE));
    expect(m.why).toContain("Stop B");
    expect(m.why).not.toContain("Surprise");
  });

  it("puts changeover at 08:00 on A's depart date", () => {
    expect(find(ms, "changeover").at).toEqual(at("2027-03-12", "08:00", VIE));
  });

  it("picks the longest Stop-to-Stop leg for transit and D to Home for last-leg", () => {
    const bc = find(ms, "transit").at.getTime();
    expect(bc).toBeGreaterThan(at("2027-03-16", "08:00", VIE).getTime());
    expect(bc).toBeLessThan(at("2027-03-17", "06:00", TYO).getTime());
    const last = find(ms, "last-leg").at.getTime();
    expect(last).toBeGreaterThan(at("2027-03-24", "09:00", TYO).getTime());
    expect(last).toBeLessThan(at("2027-03-24", "20:00", BNE).getTime());
  });

  it("never puts an Item title in why", () => {
    for (const m of ms) expect(m.why).not.toContain("Secret");
  });

  it("treats a Stop with only surpriseForIds as a Surprise", () => {
    const s = pickMoments(build({ bNights: 2, dNights: 2, cForIdsOnly: true }));
    expect(find(s, "stop").why).toContain("Surprise");
  });

  it("leaves an hour before an early changeover leg", () => {
    const m = find(pickMoments(build({ abDep: "06:30" })), "changeover");
    expect(m.at).toEqual(at("2027-03-12", "05:30", VIE));
    expect(m.why).toContain("05:30");
  });

  it("tags a Surprise Stop in a leg name", () => {
    expect(find(ms, "transit").why).toContain("(a Surprise)");
  });

  it("still returns seven when only the Surprise has 3 or more nights", () => {
    const s = pickMoments(build({ bNights: 2, dNights: 2 }));
    expect(s).toHaveLength(7);
    const stopMoment = find(s, "stop");
    expect(stopMoment.why).toContain("Surprise");
    expect(stopMoment.at).toEqual(at("2027-03-17", "10:00", TYO));
  });
});
