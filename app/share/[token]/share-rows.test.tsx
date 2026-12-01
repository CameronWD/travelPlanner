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
