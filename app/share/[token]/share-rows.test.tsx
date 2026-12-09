import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { DayPlan } from "@/lib/itinerary";
import { buildShareRows, ShareRow } from "./share-rows";

const day = {
  dateISO: "2026-12-12",
  stop: null,
  timedItems: [
    { kind: "item", item: { id: "i1", title: "RER to Versailles", category: "GETTING_AROUND", startTime: "08:40", endTime: "09:10", address: null } },
    { kind: "item", item: { id: "i2", title: "Palace + gardens", category: "SIGHTSEEING", startTime: "09:30", endTime: null, address: "Place d'Armes" } },
  ],
  untimedItems: [{ kind: "item", item: { id: "i3", title: "Free wander", category: "OTHER", startTime: null, endTime: null } }],
  transportEntries: [
    { kind: "transport-departure", transport: { id: "t1", mode: "FLIGHT", depPlace: "CDG", arrPlace: "FCO", reference: "PNR-ABC123" }, arrivesSameDay: true, depTimeLabel: "10:05", arrTimeLabel: "12:15" },
  ],
  accommodationEntries: [
    { kind: "accommodation-checkin", accommodation: { id: "a1", stopId: "s", name: "Hôtel Grands Boulevards", checkIn: "2026-12-12", checkOut: "2026-12-15", checkInTime: "15:00", address: "17 Bd Poissonnière", confirmation: "CONF-999" } },
  ],
} as unknown as DayPlan;

describe("buildShareRows", () => {
  it("interleaves items, transport and stays in orderDayEntries order, anytime last", () => {
    const rows = buildShareRows(day, { withAddress: true });
    expect(rows.map((r) => r.title)).toEqual([
      "RER to Versailles", "Palace + gardens", "Flight to FCO", "Check in, Hôtel Grands Boulevards", "Free wander",
    ]);
    expect(rows.map((r) => r.kind)).toEqual(["item", "item", "transport", "stay", "item"]);
  });
  it("carries addresses only when asked, and never a reference or confirmation", () => {
    expect(buildShareRows(day, { withAddress: false }).every((r) => r.sub === null)).toBe(true);
    const json = JSON.stringify(buildShareRows(day, { withAddress: true }));
    expect(json).toContain("17 Bd Poissonnière");
    expect(json).not.toMatch(/PNR-ABC123|CONF-999|reference|confirmation/);
  });
});

describe("buildShareRows walk", () => {
  it("reads a Walk leg as Walk", () => {
    const walkDay = {
      ...day,
      timedItems: [],
      untimedItems: [],
      accommodationEntries: [],
      transportEntries: [
        { kind: "transport-departure", transport: { id: "t2", mode: "WALK", depPlace: "Station", arrPlace: "Home", reference: null }, arrivesSameDay: true, depTimeLabel: "10:05", arrTimeLabel: "10:25" },
      ],
    } as unknown as DayPlan;
    expect(buildShareRows(walkDay, { withAddress: false })[0].title).toBe("Walk to Home");
  });
});

describe("buildShareRows travel places (P19b, P20)", () => {
  const stopNames = new Map([["s2", "Belfast"]]);
  const travelDay = (transport: Record<string, unknown>, kind = "transport-departure") =>
    ({ ...day, timedItems: [], untimedItems: [], accommodationEntries: [], transportEntries: [{ kind, transport: { id: "t", toStopId: "s2", ...transport }, arrivesSameDay: true, depTimeLabel: "10:05", arrTimeLabel: "11:40" }] }) as unknown as DayPlan;
  const title = (transport: Record<string, unknown>, kind?: string) => buildShareRows(travelDay(transport, kind), { withAddress: false, stopNames })[0].title;

  it("names a flight for where it lands, tidied, and falls back to its Stop", () => {
    expect(title({ mode: "FLIGHT", arrPlace: "BELFAST CITY (BHD)" })).toBe("Flight to Belfast City");
    expect(title({ mode: "FLIGHT", arrPlace: "" })).toBe("Flight to Belfast");
    expect(title({ mode: "FLIGHT", arrPlace: "Belfast City (BHD)" }, "transport-arrival")).toBe("Flight lands at Belfast City");
  });
  it("keeps the Stop's name for every other mode", () => {
    expect(title({ mode: "TRAIN", arrPlace: "Belfast Lanyon Place" })).toBe("Train to Belfast");
    expect(title({ mode: "TRAIN", arrPlace: "Belfast Lanyon Place" }, "transport-arrival")).toBe("Train arrives at Belfast");
  });
  it("never names Home, and prints the mode alone with nothing to name", () => {
    expect(title({ mode: "FLIGHT", toStopId: null, arrIsHome: true, arrPlace: "12 Home Rd" })).toBe("Flight home");
    expect(title({ mode: "FLIGHT", toStopId: null, arrIsHome: true, arrPlace: "12 Home Rd" }, "transport-arrival")).toBe("Flight lands");
    expect(title({ mode: "BUS", toStopId: null, arrPlace: null })).toBe("Bus");
  });
});

describe("ShareRow", () => {
  it("reads a row plainly, and uses a mode icon for transport", () => {
    const rows = buildShareRows(day, { withAddress: false });
    const { container, rerender } = render(<ShareRow row={rows[0]} />);
    const title = screen.getByText("RER to Versailles");
    expect(title.className).not.toMatch(/tp-strike|line-through/);
    expect(title.closest("[data-done]")).toBeNull();
    expect(container.textContent).toContain("08:40");
    rerender(<ShareRow row={rows[2]} />);
    expect(container.querySelector("svg")).not.toBeNull();
  });
});

describe("ShareRow width (spec 2026-10-02 §A)", () => {
  it("breaks a long unbroken title inside its grid cell", () => {
    const rows = buildShareRows(day, { withAddress: false });
    const long = "Supercalifragilisticexpialidocious-museum-of-very-long-names-and-things";
    const { container } = render(<ShareRow row={{ ...rows[0], title: long }} />);
    const title = screen.getByText(long);
    expect(title.className).toMatch(/\bbreak-words\b/);
    expect(title.className).toMatch(/\bmin-w-0\b/);
    // the grid must size its text column with minmax(0, …), never auto
    expect(container.firstElementChild!.className).toMatch(/minmax\(0,1fr\)/);
  });
});

describe("buildShareRows day lists (P18)", () => {
  const checkIn = (checkInTime: string | null, address: string | null = null) =>
    ({ kind: "accommodation-checkin", accommodation: { id: "a1", stopId: "s", name: "Hotel", checkIn: "2026-12-12", checkOut: "2026-12-15", checkInTime, address } });
  const plan = (over: Record<string, unknown>) =>
    ({ ...day, timedItems: [], untimedItems: [], transportEntries: [], accommodationEntries: [], ...over }) as unknown as DayPlan;
  const arrival = { kind: "transport-arrival", transport: { id: "t9", mode: "FLIGHT", toStopId: "s", arrPlace: "FCO", reference: null }, arrivesSameDay: true, depTimeLabel: "09:00", arrTimeLabel: "16:30" };
  const item = (id: string, startTime: string | null, address: string | null = null) =>
    ({ kind: "item", item: { id, title: `Item ${id}`, category: "OTHER", startTime, endTime: null, address } });

  it("prints a check-in moved after that day's arriving Transport as from in its title with an empty time cell, and an unmoved one as before", () => {
    const moved = buildShareRows(plan({ transportEntries: [arrival], accommodationEntries: [checkIn("14:00")] }), { withAddress: false });
    const stay = moved.find((r) => r.kind === "stay")!;
    expect(stay.time).toBeNull();
    expect(stay.title).toBe("Check in from 14:00, Hotel");
    const kept = buildShareRows(plan({ accommodationEntries: [checkIn("14:00")] }), { withAddress: false });
    expect(kept.find((r) => r.kind === "stay")!.time).toBe("14:00");
  });

  it("puts one Any time divider before the untimed rows, first when nothing is timed, absent when nothing is untimed", () => {
    const mixed = buildShareRows(plan({ timedItems: [item("a", "09:00")], untimedItems: [item("b", null), item("c", null)] }), { withAddress: false, anytimeDivider: true });
    expect(mixed.map((r) => r.title)).toEqual(["Item a", "Any time", "Item b", "Item c"]);
    expect(mixed[1].kind).toBe("divider");
    const only = buildShareRows(plan({ untimedItems: [item("b", null)] }), { withAddress: false, anytimeDivider: true });
    expect(only.map((r) => r.title)).toEqual(["Any time", "Item b"]);
    expect(buildShareRows(plan({ timedItems: [item("a", "09:00")] }), { withAddress: false, anytimeDivider: true }).some((r) => r.kind === "divider")).toBe(false);
    const rightNow = buildShareRows(plan({ untimedItems: [item("b", null)] }), { withAddress: false });
    expect(rightNow.map((r) => r.title)).toEqual(["Item b"]);
  });

  it("prints an address only when it differs from the last address printed; a row with no address does not reset the comparison", () => {
    const rows = buildShareRows(
      plan({ timedItems: [item("a", "09:00", "1 Rue X"), item("b", "10:00", "1 Rue X"), item("c", "11:00", null), item("d", "12:00", "1 Rue X"), item("e", "13:00", "2 Rue Y")] }),
      { withAddress: true },
    );
    expect(rows.map((r) => r.sub)).toEqual(["1 Rue X", null, null, null, "2 Rue Y"]);
  });
});

describe("ShareRow divider", () => {
  it("reads as a small muted label, not a plan", () => {
    const { container } = render(<ShareRow row={{ key: "d", time: null, title: "Any time", sub: null, kind: "divider", category: null, mode: null }} />);
    expect(container.textContent).toBe("Any time");
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("buildShareRows moved check-in (P18, from the placement rule)", () => {
  const checkIn = (checkInTime: string | null, address: string | null = null) =>
    ({ kind: "accommodation-checkin", accommodation: { id: "a1", stopId: "s", name: "Hotel", checkIn: "2026-12-12", checkOut: "2026-12-15", checkInTime, address } });
  const plan = (over: Record<string, unknown>) =>
    ({ ...day, timedItems: [], untimedItems: [], transportEntries: [], accommodationEntries: [], ...over }) as unknown as DayPlan;
  const dep = (arrTimeLabel: string, arrivesSameDay = true) => ({ kind: "transport-departure", transport: { id: "t8", mode: "FLIGHT", toStopId: "s", arrPlace: "FCO", reference: null }, arrivesSameDay, depTimeLabel: "09:00", arrTimeLabel });
  const arr = (arrTimeLabel: string) => ({ kind: "transport-arrival", transport: { id: "t9", mode: "FLIGHT", toStopId: "s", arrPlace: "FCO", reference: null }, arrivesSameDay: true, depTimeLabel: "09:00", arrTimeLabel });
  const item = (id: string, startTime: string | null, address: string | null = null) =>
    ({ kind: "item", item: { id, title: `Item ${id}`, category: "OTHER", startTime, endTime: null, address } });
  const stay = (over: Record<string, unknown>) => buildShareRows(plan(over), { withAddress: true }).find((r) => r.key === "accommodation-checkin-a1")!;

  it("a same-day departure arriving after the check-in time moves it", () => {
    const row = stay({ transportEntries: [dep("16:30")], accommodationEntries: [checkIn("14:00")] });
    expect(row.title).toBe("Check in from 14:00, Hotel");
    expect(row.time).toBeNull();
  });
  it("an arrival row after the check-in time moves it", () => {
    expect(stay({ transportEntries: [arr("16:30")], accommodationEntries: [checkIn("14:00")] }).title).toBe("Check in from 14:00, Hotel");
  });
  it("a check-in later than every arrival is not moved", () => {
    const row = stay({ transportEntries: [dep("12:00")], accommodationEntries: [checkIn("14:00")] });
    expect(row).toMatchObject({ time: "14:00", title: "Check in, Hotel" });
  });
  it("an arrival at exactly the check-in time does not move it", () => {
    expect(stay({ transportEntries: [arr("14:00")], accommodationEntries: [checkIn("14:00")] }).time).toBe("14:00");
  });
  it("a preceding check-out printed later than the check-in does not move it", () => {
    const checkOut = { kind: "accommodation-checkout", accommodation: { id: "a0", stopId: "s", name: "Old", checkIn: "2026-12-10", checkOut: "2026-12-12", checkOutTime: "11:00", address: null } };
    expect(stay({ accommodationEntries: [checkOut, checkIn("10:30")] }).time).toBe("10:30");
  });
  it("a preceding untimed row does not move it", () => {
    expect(stay({ untimedItems: [item("u", null)], accommodationEntries: [checkIn("14:00")] }).time).toBe("14:00");
  });
  it("an untimed check-in is never marked", () => {
    expect(stay({ transportEntries: [dep("16:30")], accommodationEntries: [checkIn(null)] }).title).toBe("Check in, Hotel");
  });
  it("a check-in's address follows the same differs-from-the-one-above rule", () => {
    const rows = buildShareRows(plan({ timedItems: [item("a", "09:00", "17 Rue Z")], accommodationEntries: [checkIn("15:00", "17 Rue Z")] }), { withAddress: true });
    expect(rows.map((r) => r.sub)).toEqual(["17 Rue Z", null]);
  });
  it("the Any time divider resets the address comparison", () => {
    const rows = buildShareRows(plan({ timedItems: [item("a", "09:00", "1 Rue X")], untimedItems: [item("b", null, "1 Rue X")] }), { withAddress: true, anytimeDivider: true });
    expect(rows.map((r) => r.sub)).toEqual(["1 Rue X", null, "1 Rue X"]);
  });

  describe("leaving out the Transport that has its own card (R3)", () => {
    const side = { kind: "transport-departure", transport: { id: "side", mode: "TRAIN", toStopId: null, arrPlace: "Braga", reference: null }, arrivesSameDay: true, depTimeLabel: "17:00", arrTimeLabel: "18:00" };

    it("drops the carded Transport's rows and still moves the check-in after its arrival", () => {
      const rows = buildShareRows(plan({ transportEntries: [arr("16:30")], accommodationEntries: [checkIn("14:00")] }), { withAddress: true, carded: new Set(["t9"]) });
      expect(rows.map((r) => r.kind)).toEqual(["stay"]);
      expect(rows[0]).toMatchObject({ time: null, title: "Check in from 14:00, Hotel" });
    });

    it("keeps a Transport with no card, such as a side trip", () => {
      const rows = buildShareRows(plan({ transportEntries: [dep("16:30"), side] }), { withAddress: false, carded: new Set(["t8"]) });
      expect(rows.map((r) => r.title)).toEqual(["Train to Braga"]);
    });

    it("keeps every row without the option", () => {
      expect(buildShareRows(plan({ transportEntries: [dep("16:30"), side] }), { withAddress: false }).map((r) => r.kind)).toEqual(["transport", "transport"]);
    });
  });
});

describe("a Skipped Item (CONTEXT.md Skipped)", () => {
  const skippedDay = {
    ...day,
    timedItems: [{ kind: "item", item: { id: "i1", title: "Palace + gardens", category: "SIGHTSEEING", startTime: "09:30", skipped: true } }],
    untimedItems: [{ kind: "item", item: { id: "i3", title: "Free wander", category: "OTHER", startTime: null, skipped: true } }],
  } as unknown as DayPlan;

  it("keeps its row, marked skipped, timed or any time", () => {
    const rows = buildShareRows(skippedDay, { withAddress: false }).filter((r) => r.kind === "item");
    expect(rows.map((r) => [r.title, r.skipped])).toEqual([["Palace + gardens", true], ["Free wander", true]]);
    expect(buildShareRows(day, { withAddress: false }).some((r) => r.skipped)).toBe(false);
  });

  it("renders struck through and muted", () => {
    const [row] = buildShareRows(skippedDay, { withAddress: false });
    render(<ShareRow row={row} />);
    expect(screen.getByText("Palace + gardens")).toHaveClass("line-through", "text-muted-foreground");
  });
});
