import { describe, expect, it } from "vitest";
import { homeStats } from "./home-stats";

const stops = (codes: (string | null)[]) => codes.map((countryCode) => ({ countryCode }));

describe("homeStats (Feedback cmumctx4r000504l7lkixq9us)", () => {
  it("gives nights, Stops and countries", () => {
    expect(
      homeStats({ span: { start: "2026-12-04", end: "2027-01-08", rough: false }, stops: stops(["FR", "IT", "IT", null]) }),
    ).toEqual([
      { label: "Nights", value: "35" },
      { label: "Stops", value: "4" },
      { label: "Countries", value: "2" },
    ]);
  });

  it("singularises", () => {
    expect(homeStats({ span: { start: "2026-12-04", end: "2026-12-05", rough: false }, stops: stops(["FR"]) }).map((s) => s.label)).toEqual([
      "Night", "Stop", "Country",
    ]);
  });

  it("omits countries when none are located", () => {
    const out = homeStats({ span: { start: "2026-12-04", end: "2027-01-08", rough: false }, stops: stops([null, null]) });
    expect(out.map((s) => s.label)).toEqual(["Nights", "Stops"]);
  });

  it("is empty for a date-less Trip with no Stops — the row must not render", () => {
    expect(homeStats({ span: null, stops: [] })).toEqual([]);
  });

  it("counts a rough span's nights", () => {
    expect(
      homeStats({ span: { start: "2027-04-10", end: "2027-04-16", rough: true }, stops: stops(["FR", "IT"]) })[0],
    ).toEqual({ label: "Nights", value: "6" });
  });
});
