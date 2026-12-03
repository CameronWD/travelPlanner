import { describe, it, expect } from "vitest";
import { shareArrivalName, sharePlaceName } from "./place-name";

describe("sharePlaceName (P20)", () => {
  it.each([
    ["DOHA HAMAD INTERNATIONAL", "Doha Hamad International"],
    ["Munich (MUC)", "Munich"],
    ["ROME FIUMICINO Terminal: 3", "Rome Fiumicino"],
    ["Belfast City (BHD)", "Belfast City"],
    ["St Pancras International", "St Pancras International"],
    ["Gold Coast Airport (OOL)", "Gold Coast Airport"],
    ["JFK", "JFK"],
    ["LHR", "LHR"],
    ["DOHA", "Doha"],
    ["OSLO", "Oslo"],
    ["DOHA (DOH) Terminal: 1", "Doha"],
    ["Doha (DOH) ", "Doha"],
  ])("%s → %s", (raw, tidy) => {
    expect(sharePlaceName(raw)).toBe(tidy);
  });

  it.each(["", null, undefined])("%s → empty", (raw) => {
    expect(sharePlaceName(raw)).toBe("");
  });
});

describe("shareArrivalName (P19b)", () => {
  it("names a flight for where it lands, tidied, over the Stop", () => {
    expect(shareArrivalName({ mode: "FLIGHT", arrPlace: "Belfast City (BHD)", arrIsHome: false }, "Belfast")).toBe("Belfast City");
  });
  it("falls back to the Stop's name for a flight with no arrival place (Review Focus 1)", () => {
    expect(shareArrivalName({ mode: "FLIGHT", arrPlace: "", arrIsHome: false }, "Belfast")).toBe("Belfast");
    expect(shareArrivalName({ mode: "FLIGHT", arrPlace: null, arrIsHome: false }, "Belfast")).toBe("Belfast");
  });
  it("keeps the Stop's name for every other mode, then the tidied arrival place", () => {
    expect(shareArrivalName({ mode: "TRAIN", arrPlace: "St Pancras International", arrIsHome: false }, "London")).toBe("London");
    expect(shareArrivalName({ mode: "TRAIN", arrPlace: "St Pancras International", arrIsHome: false }, undefined)).toBe("St Pancras International");
  });
  it("is null with nothing to name, and never names Home", () => {
    expect(shareArrivalName({ mode: "FLIGHT", arrPlace: "", arrIsHome: false }, undefined)).toBeNull();
    expect(shareArrivalName({ mode: "FLIGHT", arrPlace: "12 Home Rd", arrIsHome: true }, undefined)).toBeNull();
  });
});
