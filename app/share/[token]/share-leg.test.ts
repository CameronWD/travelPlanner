import { describe, it, expect } from "vitest";
import { buildShareLeg, journeyDeparture, shareJourneys, shareRouteLegs, type ShareLegInput, type ShareTransportRow } from "./share-leg";

const lineOf = (l: { when: string; number: string | null }) => [l.when, l.number].filter(Boolean).join(" · ");
const BERLIN = { dep: "Europe/Berlin", arr: "Europe/Berlin" };
const base: ShareLegInput = {
  mode: "TRAIN",
  depPlace: null,
  arrPlace: null,
  depAt: null,
  arrAt: null,
  serviceNumber: null,
};

describe("buildShareLeg", () => {
  it("gives the day, route, duration and number for a train", () => {
    const leg = buildShareLeg(
      {
        ...base,
        depPlace: "Munich Hbf",
        arrPlace: "Strasbourg",
        depAt: new Date("2026-12-10T05:51:00Z"),
        arrAt: new Date("2026-12-10T09:40:00Z"),
        serviceNumber: "ICE 9572",
      },
      BERLIN,
      "Train to Strasbourg",
    );
    expect(leg).toEqual({
      mode: "TRAIN",
      label: "Train to Strasbourg",
      when: "Thu 10 Dec · Munich Hbf · 06:51 → Strasbourg · 10:40 · 3h 49m",
      number: "ICE 9572",
      arrivesAt: "2026-12-10T09:40:00.000Z",
      arrivesLocal: "2026-12-10 10:40",
    });
  });

  it("marks an overnight arrival and keeps the number last", () => {
    const line = lineOf(buildShareLeg(
      {
        ...base,
        mode: "FLIGHT",
        depPlace: "Denpasar (DPS)",
        arrPlace: "Munich (MUC)",
        depAt: new Date("2026-12-05T11:00:00Z"),
        arrAt: new Date("2026-12-06T05:45:00Z"),
        serviceNumber: "TG 440 / TG 924",
      },
      { dep: "Asia/Makassar", arr: "Europe/Berlin" },
      "Flight to Munich",
    ));
    expect(line).toContain("19:00 → Munich · 06:45 +1 · ");
    expect(line.endsWith("· TG 440 / TG 924")).toBe(true);
  });

  it.each(["BUS", "FERRY"] as const)("shows no number for a %s", (mode) => {
    const line = lineOf(buildShareLeg(
      { ...base, mode, depPlace: "A", arrPlace: "B", depAt: new Date("2026-12-10T05:00:00Z"), serviceNumber: "198" },
      BERLIN,
      "x",
    ));
    expect(line).not.toContain("198");
  });

  it("shows no dangling arrow or duration for a departure-only leg", () => {
    const line = lineOf(buildShareLeg(
      { ...base, depPlace: "Munich Hbf", depAt: new Date("2026-12-10T05:51:00Z") },
      BERLIN,
      "x",
    ));
    expect(line).toBe("Thu 10 Dec · Munich Hbf · 06:51");
    expect(line).not.toContain("→");
  });

  it("is empty for a leg with no times and no places", () => {
    expect(lineOf(buildShareLeg(base, BERLIN, "x"))).toBe("");
  });

  it("omits a blank number and trims a padded one", () => {
    expect(lineOf(buildShareLeg({ ...base, serviceNumber: "   " }, BERLIN, "x"))).toBe("");
    expect(lineOf(buildShareLeg({ ...base, serviceNumber: "  ICE 1 " }, BERLIN, "x"))).toBe("ICE 1");
  });

  it("marks an arrival on the day before with a true minus", () => {
    const line = lineOf(buildShareLeg(
      { ...base, mode: "FLIGHT", depPlace: "Munich (MUC)", arrPlace: "Honolulu (HNL)", depAt: new Date("2026-12-05T20:00:00Z"), arrAt: new Date("2026-12-05T23:00:00Z") },
      { dep: "Asia/Tokyo", arr: "Pacific/Honolulu" },
      "x",
    ));
    expect(line).toContain("→ Honolulu · 13:00 \u22121");
  });

  it("shows an arrival-only leg with no arrow or duration", () => {
    const line = lineOf(buildShareLeg({ ...base, arrPlace: "Strasbourg", arrAt: new Date("2026-12-10T09:40:00Z") }, BERLIN, "x"));
    expect(line).toBe("Strasbourg · 10:40");
  });

  it("leaves a hidden end's place out and keeps its time", () => {
    const t = { ...base, mode: "FLIGHT" as const, depPlace: "12 Example St, Gold Coast", arrPlace: "Denpasar (DPS)", depAt: new Date("2026-12-05T07:50:00Z"), arrAt: new Date("2026-12-05T14:15:00Z"), serviceNumber: "QF 1" };
    const zones = { dep: "Australia/Brisbane", arr: "Asia/Makassar" };
    const out = lineOf(buildShareLeg(t, zones, "x", { hideDepPlace: true }));
    expect(out).not.toContain("Example St");
    expect(out).toContain("17:50 \u2192 Denpasar · 22:15");
    const back = lineOf(buildShareLeg({ ...t, depPlace: "Denpasar (DPS)", arrPlace: "1 Home Rd" }, zones, "x", { hideArrPlace: true }));
    expect(back).not.toContain("Home Rd");
    expect(back).toContain("Denpasar · 17:50 \u2192 22:15");
  });

  it("carries the arrival instant and its zone for the viewer's own time", () => {
    const withArrival = buildShareLeg({ ...base, depAt: new Date("2026-12-10T05:51:00Z"), arrAt: new Date("2026-12-10T09:40:00Z") }, BERLIN, "x");
    expect(withArrival.arrivesAt).toBe("2026-12-10T09:40:00.000Z");
    expect(withArrival.arrivesLocal).toBe("2026-12-10 10:40");
    expect(withArrival).not.toHaveProperty("arrZone");
    expect(buildShareLeg(base, BERLIN, "x")).toMatchObject({ arrivesAt: null, arrivesLocal: null });
  });
});

describe("buildShareLeg places (P20)", () => {
  it("tidies each end's place and joins it to its time with a dot", () => {
    const line = lineOf(buildShareLeg(
      { ...base, mode: "FLIGHT", depPlace: "ROME FIUMICINO Terminal: 3", arrPlace: "Belfast City (BHD)", depAt: new Date("2026-12-10T07:55:00Z"), arrAt: new Date("2026-12-10T10:40:00Z") },
      BERLIN,
      "x",
    ));
    expect(line).toContain("Rome Fiumicino · 08:55 → Belfast City · 11:40");
  });
});

describe("shareRouteLegs labels (P19b)", () => {
  const row: Omit<ShareTransportRow, "id" | "mode"> = {
    ...base, fromStopId: "s1", toStopId: "s2", depIsHome: false, arrIsHome: false,
    depPlaceId: null, arrPlaceId: null, depTimezone: null, arrTimezone: null,
  };
  const ctx = { stops: [{ id: "s1", name: "Munich", timezone: "Europe/Berlin" }, { id: "s2", name: "Belfast", timezone: "Europe/London" }], homeTimezone: null, zone: "UTC" };
  const label = (t: Partial<ShareTransportRow>) => shareRouteLegs([{ ...row, id: "t", mode: "FLIGHT", ...t }], ctx).between[0]!.legs[0].label;

  it("names a flight for where it lands, tidied", () => expect(label({ arrPlace: "Belfast City (BHD)" })).toBe("Flight to Belfast City"));
  it("names a flight with no arrival place for its Stop (Review Focus 1)", () => {
    expect(label({ arrPlace: "" })).toBe("Flight to Belfast");
    expect(label({ arrPlace: null })).toBe("Flight to Belfast");
  });
  it("keeps the Stop's name for a train", () => expect(label({ mode: "TRAIN", arrPlace: "Belfast Lanyon Place" })).toBe("Train to Belfast"));
});

describe("shareRouteLegs change pills", () => {
  const row: Omit<ShareTransportRow, "id" | "mode"> = {
    ...base, fromStopId: null, toStopId: null, depIsHome: false, arrIsHome: false,
    depPlaceId: null, arrPlaceId: null, depTimezone: null, arrTimezone: null,
  };
  const ctx = { stops: [{ id: "s1", name: "Munich", timezone: "Europe/Berlin" }, { id: "s2", name: "Belfast", timezone: "Europe/London" }], homeTimezone: null, zone: "UTC" };
  const pills = (arrPlace: string, depPlace: string, placeId: string | null = null) =>
    shareRouteLegs([
      { ...row, id: "a", mode: "FLIGHT", fromStopId: "s1", arrPlace, arrPlaceId: placeId, depAt: new Date("2026-12-04T06:00:00Z"), arrAt: new Date("2026-12-04T10:00:00Z") },
      { ...row, id: "b", mode: "FLIGHT", toStopId: "s2", depPlace, depPlaceId: placeId, depAt: new Date("2026-12-04T14:20:00Z"), arrAt: new Date("2026-12-04T18:00:00Z") },
    ], ctx).between[0]!.changeovers;

  it("pairs two ends of one place id whose text differs, and tidies the name", () => {
    expect(pills("DOHA HAMAD INTERNATIONAL (DOH) Terminal: 1", "DOHA HAMAD INTERNATIONAL (DOH)", "place-doh")).toEqual([null, "Layover in Doha Hamad International · 4h 20m"]);
  });
  it("drops a Terminal tail and the capitals from the pill when the text matches", () => {
    expect(pills("DOHA HAMAD INTERNATIONAL (DOH) Terminal: 3", "DOHA HAMAD INTERNATIONAL (DOH) Terminal: 3")[1]).toBe("Layover in Doha Hamad International · 4h 20m");
  });
});

describe("shareJourneys", () => {
  const row: Omit<ShareTransportRow, "id" | "mode"> = {
    ...base, fromStopId: null, toStopId: null, depIsHome: false, arrIsHome: false,
    depPlaceId: null, arrPlaceId: null, depTimezone: null, arrTimezone: null,
  };

  it("lists the drive to OOL before VA 83 on the way out (feedback cmx4fehl9000108jv7o8gqfmi)", () => {
    const va83 = { ...row, id: "va83", mode: "FLIGHT" as const, toStopId: "dps", depPlace: "Gold Coast Airport (OOL)",
      depAt: new Date("2026-12-04T07:50:00Z"), arrAt: new Date("2026-12-04T14:00:00Z") };
    const drive = { ...row, id: "drive", mode: "CAR" as const, depIsHome: true, arrPlace: "Gold Coast Airport (OOL)",
      depAt: new Date("2026-12-04T04:45:00Z"), arrAt: new Date("2026-12-04T05:05:00Z") };
    expect(shareJourneys([va83, drive], ["dps"]).out.map((t) => t.id)).toEqual(["drive", "va83"]);
  });
});

describe("journeyDeparture", () => {
  const leg = (id: string, depAt: string | null) => ({ id, depAt });
  it("takes the first timed leg", () => expect(journeyDeparture([leg("a", null), leg("b", "2026-12-05T14:30:00Z")])?.id).toBe("b"));
  it("falls back to the first leg when none is timed", () => expect(journeyDeparture([leg("a", null)])?.id).toBe("a"));
  it("is undefined for no journey", () => { expect(journeyDeparture(undefined)).toBeUndefined(); expect(journeyDeparture([])).toBeUndefined(); });
});
