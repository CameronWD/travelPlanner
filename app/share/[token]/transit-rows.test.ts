import { describe, it, expect } from "vitest";
import { transitRows, type TransitLeg } from "./transit-rows";
import type { ShareRowModel } from "./share-rows";

const line = (r: ShareRowModel) => `${r.time} ${r.title}${r.sub ? ` · ${r.sub}` : ""}`;

const TO_BANGKOK: TransitLeg = {
  id: "bkk",
  mode: "FLIGHT",
  toName: "Bangkok",
  toHome: false,
  depAt: new Date("2026-12-02T11:00:00Z"),
  arrAt: new Date("2026-12-02T14:30:00Z"),
  depHHMM: "19:00",
  arrHHMM: "21:30",
  depDateISO: "2026-12-02",
  arrDateISO: "2026-12-02",
};
const TO_MUNICH: TransitLeg = {
  id: "muc",
  mode: "FLIGHT",
  toName: "Munich",
  toHome: false,
  depAt: new Date("2026-12-02T17:50:00Z"),
  arrAt: new Date("2026-12-03T04:10:00Z"),
  depHHMM: "00:50",
  arrHHMM: "05:10",
  depDateISO: "2026-12-03",
  arrDateISO: "2026-12-03",
};

describe("transitRows (S5)", () => {
  it("on the Bangkok layover: the landed leg, the next departure counting down, then where they land", () => {
    const rows = transitRows([TO_BANGKOK, TO_MUNICH], new Date("2026-12-02T16:00:00Z"));
    expect(rows.map(line)).toEqual([
      "19:00 Flight to Bangkok · landed 21:30",
      "00:50 Flight to Munich · departs in 1h 50m",
      "05:10 Lands Munich",
    ]);
    expect(rows.map((r) => r.key)).toEqual(["transit-bkk", "transit-muc", "transit-lands"]);
    expect(rows.every((r) => r.kind === "transport" && r.mode === "FLIGHT" && r.category === null)).toBe(true);
  });

  it("mid-flight reads in the air", () => {
    const rows = transitRows([TO_BANGKOK, TO_MUNICH], new Date("2026-12-02T20:00:00Z"));
    expect(rows.map(line)).toEqual([
      "19:00 Flight to Bangkok · landed 21:30",
      "00:50 Flight to Munich · in the air",
      "05:10 Lands Munich",
    ]);
  });

  it("under an hour away counts minutes; six hours or more shows the departure time", () => {
    expect(transitRows([TO_MUNICH], new Date("2026-12-02T17:15:00Z"))[0].sub).toBe("departs in 35m");
    expect(transitRows([TO_MUNICH], new Date("2026-12-02T11:50:00Z"))[0].sub).toBe("departs 00:50");
    expect(transitRows([TO_MUNICH], new Date("2026-12-02T11:51:00Z"))[0].sub).toBe("departs in 5h 59m");
  });

  it("a train arrives and is under way, and only a flight lands (P19a)", () => {
    const train = { ...TO_MUNICH, id: "tr", mode: "TRAIN", toName: "Vienna" };
    expect(transitRows([train], new Date("2026-12-02T20:00:00Z")).map(line)).toEqual([
      "00:50 Train to Vienna · under way",
      "05:10 Arrives Vienna",
    ]);
    expect(transitRows([{ ...train, toName: null }], new Date("2026-12-02T20:00:00Z")).at(-1)!.title).toBe("Arrives");
    expect(transitRows([train], new Date("2026-12-03T06:00:00Z"))[0].sub).toBe("arrived 05:10");
  });

  it("the journey home names no place, and closes on Home (P17)", () => {
    const home = { ...TO_MUNICH, toName: null, toHome: true };
    expect(transitRows([home], new Date("2026-12-02T20:00:00Z")).map((r) => r.title)).toEqual(["Flight home", "Home"]);
  });

  it("a row starts with its day only when its local day differs from the row before (P17)", () => {
    const rows = transitRows([TO_BANGKOK, TO_MUNICH], new Date("2026-12-02T16:00:00Z"));
    expect(rows.map((r) => r.day)).toEqual([undefined, "Thu 3 Dec", undefined]);
  });

  it("a journey home of one leg, a drive straight home: Car home, then Home with its time (Review Focus 2)", () => {
    const drive: TransitLeg = { id: "drive", mode: "CAR", toName: null, toHome: true, depAt: new Date("2026-12-09T09:00:00Z"), arrAt: new Date("2026-12-09T10:30:00Z"), depHHMM: "19:00", arrHHMM: "20:30", depDateISO: "2026-12-09", arrDateISO: "2026-12-09" };
    const rows = transitRows([drive], new Date("2026-12-09T09:30:00Z"));
    expect(rows.map(line)).toEqual(["19:00 Car home · under way", "20:30 Home"]);
    expect(rows.map((r) => r.day)).toEqual([undefined, undefined]);
  });

  it("a journey home of three legs across two days: each new day once, and Home with its day (Review Focus 2)", () => {
    const legs: TransitLeg[] = [
      { id: "doh", mode: "FLIGHT", toName: "Doha", toHome: false, depAt: new Date("2026-12-08T10:00:00Z"), arrAt: new Date("2026-12-08T16:00:00Z"), depHHMM: "11:00", arrHHMM: "19:00", depDateISO: "2026-12-08", arrDateISO: "2026-12-08" },
      { id: "bne", mode: "FLIGHT", toName: "Brisbane", toHome: false, depAt: new Date("2026-12-08T18:00:00Z"), arrAt: new Date("2026-12-09T08:00:00Z"), depHHMM: "21:00", arrHHMM: "18:00", depDateISO: "2026-12-08", arrDateISO: "2026-12-09" },
      { id: "drive", mode: "CAR", toName: null, toHome: true, depAt: new Date("2026-12-09T09:00:00Z"), arrAt: new Date("2026-12-09T10:30:00Z"), depHHMM: "19:00", arrHHMM: "20:30", depDateISO: "2026-12-09", arrDateISO: "2026-12-09" },
    ];
    const rows = transitRows(legs, new Date("2026-12-08T20:00:00Z"));
    expect(rows.map((r) => r.title)).toEqual(["Flight to Doha", "Flight to Brisbane", "Car home", "Home"]);
    expect(rows.map((r) => r.day)).toEqual([undefined, undefined, "Wed 9 Dec", undefined]);
    const lateDrive = { ...legs[2], depDateISO: "2026-12-09", arrDateISO: "2026-12-10" };
    expect(transitRows([legs[0], lateDrive], new Date("2026-12-08T20:00:00Z")).map((r) => r.day)).toEqual([undefined, "Wed 9 Dec", "Thu 10 Dec"]);
  });

  it("an untimed row carries no day and does not reset the comparison", () => {
    const untimed = { ...TO_MUNICH, id: "x", depAt: null, depHHMM: null, depDateISO: null };
    expect(transitRows([TO_BANGKOK, untimed], new Date("2026-12-02T16:00:00Z")).map((r) => r.day)).toEqual([undefined, undefined, "Thu 3 Dec"]);
  });

  it("legs with no times give rows with no time and no status", () => {
    const untimed = { ...TO_MUNICH, depAt: null, arrAt: null, depHHMM: null, arrHHMM: null, depDateISO: null, arrDateISO: null };
    const rows = transitRows([untimed], new Date("2026-12-02T20:00:00Z"));
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.time).toBeNull();
      expect(r.sub).toBeNull();
    }
  });

  it("no legs, no rows", () => {
    expect(transitRows([], new Date("2026-12-02T20:00:00Z"))).toEqual([]);
  });
});
