import { beforeEach, describe, expect, it, vi } from "vitest";

const stopFindManyMock = vi.hoisted(() => vi.fn());
const itemFindManyMock = vi.hoisted(() => vi.fn());
const transportFindManyMock = vi.hoisted(() => vi.fn());
const accommodationFindManyMock = vi.hoisted(() => vi.fn());
const snackFindManyMock = vi.hoisted(() => vi.fn());
const tripFindUniqueMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({
  db: {
    trip: { findUnique: tripFindUniqueMock },
    stop: { findMany: stopFindManyMock },
    item: { findMany: itemFindManyMock },
    transport: { findMany: transportFindManyMock },
    accommodation: { findMany: accommodationFindManyMock },
    snack: { findMany: snackFindManyMock },
  },
}));

import { loadFileOwners, ownerKey, REMOVED_OWNER } from "./files-index-loader";

beforeEach(() => {
  for (const m of [stopFindManyMock, itemFindManyMock, transportFindManyMock, accommodationFindManyMock, snackFindManyMock]) {
    m.mockReset().mockResolvedValue([]);
  }
  tripFindUniqueMock.mockReset().mockResolvedValue({ homeName: "Brisbane", homeTimezone: "Australia/Brisbane" });
});

describe("loadFileOwners", () => {
  it("names each owner and links to where it lives", async () => {
    stopFindManyMock
      .mockResolvedValueOnce([{ id: "s-rome", name: "Rome" }]) // the STOP owners
      .mockResolvedValueOnce([{ id: "s-rome", name: "Rome" }, { id: "s-flo", name: "Florence" }]); // leg endpoints
    itemFindManyMock.mockResolvedValue([
      { id: "i-sched", title: "Colosseum", date: "2026-12-05", stopId: "s-rome" },
      { id: "i-idea", title: "Gelato", date: null, stopId: "s-rome" },
      { id: "i-wish", title: "Someday", date: null, stopId: null },
    ]);
    transportFindManyMock.mockResolvedValue([{ id: "t1", fromStopId: "s-rome", toStopId: "s-flo" }]);
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", name: "Hotel Roma", stopId: "s-rome" }]);

    const owners = await loadFileOwners("trip-1", "europe", [
      { targetType: "STOP", targetId: "s-rome" },
      { targetType: "ITEM", targetId: "i-sched" },
      { targetType: "ITEM", targetId: "i-idea" },
      { targetType: "ITEM", targetId: "i-wish" },
      { targetType: "TRANSPORT", targetId: "t1" },
      { targetType: "ACCOMMODATION", targetId: "a1" },
      { targetType: "JOURNAL", targetId: "2026-12-06" },
    ]);

    expect(owners.get(ownerKey("STOP", "s-rome"))).toMatchObject({ label: "Rome", href: "/trips/europe/plan#open=s-rome" });
    expect(owners.get(ownerKey("ITEM", "i-sched"))).toMatchObject({ label: "Colosseum", href: "/trips/europe/day/2026-12-05" });
    expect(owners.get(ownerKey("ITEM", "i-idea"))).toMatchObject({ label: "Gelato", href: "/trips/europe/plan#open=s-rome" });
    expect(owners.get(ownerKey("ITEM", "i-wish"))).toMatchObject({ label: "Someday", href: "/trips/europe/wishlist" });
    expect(owners.get(ownerKey("TRANSPORT", "t1"))).toMatchObject({ label: "Rome → Florence", href: "/trips/europe/plan#open=s-rome" });
    expect(owners.get(ownerKey("ACCOMMODATION", "a1"))).toMatchObject({ label: "Hotel Roma", href: "/trips/europe/plan#open=s-rome" });
    expect(owners.get(ownerKey("JOURNAL", "2026-12-06"))).toEqual({ label: "Journal · 2026-12-06", href: "/trips/europe/journal" });
  });

  it("labels a Snack photo with its Snack's name", async () => {
    snackFindManyMock.mockResolvedValue([{ id: "sn1", name: "Glühwein" }]);
    const owners = await loadFileOwners("trip-1", "europe", [{ targetType: "SNACK", targetId: "sn1" }]);
    expect(snackFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: "trip-1", id: { in: ["sn1"] } } }));
    expect(owners.get(ownerKey("SNACK", "sn1"))).toEqual({ label: "Snack · Glühwein", href: "/trips/europe/snacks" });
  });

  it("leaves a deleted Snack's photo without an owner", async () => {
    const owners = await loadFileOwners("trip-1", "europe", [{ targetType: "SNACK", targetId: "gone" }]);
    expect(owners.get(ownerKey("SNACK", "gone"))).toBeUndefined();
  });

  it("scopes every lookup to the trip and only to the ids asked for", async () => {
    await loadFileOwners("trip-1", "europe", [{ targetType: "ITEM", targetId: "i1" }]);
    expect(itemFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: "trip-1", id: { in: ["i1"] } } }));
    expect(stopFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: "trip-1", id: { in: [] } } }));
  });

  // Review Focus 4: a deleted owner is absent from the map; the page shows REMOVED_OWNER.
  it("leaves a missing owner out, and REMOVED_OWNER has no link", async () => {
    const owners = await loadFileOwners("trip-1", "europe", [{ targetType: "ITEM", targetId: "gone" }]);
    expect(owners.get(ownerKey("ITEM", "gone"))).toBeUndefined();
    expect(REMOVED_OWNER).toEqual({ label: "(removed)", href: null });
  });

  it("names a transport by whichever endpoint it has — no bare '?' for a missing origin or destination (LA-162)", async () => {
    stopFindManyMock
      .mockResolvedValueOnce([]) // no STOP owners asked for
      .mockResolvedValueOnce([{ id: "s-rov", name: "Rovaniemi (Lapland)" }, { id: "s-hel", name: "Helsinki" }]); // leg endpoints
    transportFindManyMock.mockResolvedValue([
      { id: "t-in", fromStopId: null, toStopId: "s-rov" },
      { id: "t-out", fromStopId: "s-hel", toStopId: null },
      { id: "t-none", fromStopId: null, toStopId: null },
    ]);

    const owners = await loadFileOwners("trip-1", "europe", [
      { targetType: "TRANSPORT", targetId: "t-in" },
      { targetType: "TRANSPORT", targetId: "t-out" },
      { targetType: "TRANSPORT", targetId: "t-none" },
    ]);

    expect(owners.get(ownerKey("TRANSPORT", "t-in"))).toMatchObject({ label: "→ Rovaniemi (Lapland)", href: "/trips/europe/plan" });
    expect(owners.get(ownerKey("TRANSPORT", "t-out"))).toMatchObject({ label: "Helsinki →", href: "/trips/europe/plan#open=s-hel" });
    expect(owners.get(ownerKey("TRANSPORT", "t-none"))).toMatchObject({ label: "Transport", href: "/trips/europe/plan" });
    for (const o of owners.values()) expect(o.label).not.toContain("?");
  });

  it("fills place from the Stop, date and departure of each owner", async () => {
    stopFindManyMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "s-rome", name: "Rome", timezone: "Europe/Rome" }, { id: "s-flo", name: "Florence", timezone: "Europe/Rome" }]);
    itemFindManyMock.mockResolvedValue([{ id: "i1", title: "Colosseum", date: "2026-12-05", stopId: "s-rome" }]);
    transportFindManyMock.mockResolvedValue([{ id: "t1", fromStopId: "s-rome", toStopId: "s-flo", depAt: new Date("2026-12-07T23:30:00Z"), depTimezone: null }]);
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", name: "Hotel Roma", stopId: "s-rome", checkIn: "2026-12-05", checkOut: "2026-12-08" }]);
    const owners = await loadFileOwners("trip-1", "europe", [
      { targetType: "ITEM", targetId: "i1" },
      { targetType: "TRANSPORT", targetId: "t1" },
      { targetType: "ACCOMMODATION", targetId: "a1" },
    ]);
    expect(owners.get(ownerKey("ITEM", "i1"))?.place).toMatchObject({ targetType: "ITEM", stopId: "s-rome", date: "2026-12-05" });
    expect(owners.get(ownerKey("TRANSPORT", "t1"))?.place).toMatchObject({ targetType: "TRANSPORT", stopId: "s-rome", date: "2026-12-08" });
    expect(owners.get(ownerKey("ACCOMMODATION", "a1"))?.place).toEqual({ targetType: "ACCOMMODATION", stopId: "s-rome", date: "2026-12-05", until: "2026-12-07" });
  });

  it("dates a departure from Home in the Trip's Home timezone, and names the Home end with the Home base", async () => {
    stopFindManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "s-dps", name: "Denpasar", timezone: "Asia/Makassar" }, { id: "s-rome", name: "Rome", timezone: "Europe/Rome" }]);
    transportFindManyMock.mockResolvedValue([
      { id: "t-out", fromStopId: null, toStopId: "s-dps", depIsHome: true, arrIsHome: false, depAt: new Date("2026-12-04T20:00:00Z"), depTimezone: null, arrTimezone: null },
      { id: "t-back", fromStopId: "s-rome", toStopId: null, depIsHome: false, arrIsHome: true, depAt: null, depTimezone: null, arrTimezone: null },
    ]);
    const owners = await loadFileOwners("trip-1", "europe", [
      { targetType: "TRANSPORT", targetId: "t-out" },
      { targetType: "TRANSPORT", targetId: "t-back" },
    ]);
    expect(owners.get(ownerKey("TRANSPORT", "t-out"))).toMatchObject({ label: "Brisbane → Denpasar", place: { stopId: null, date: "2026-12-05" } });
    expect(owners.get(ownerKey("TRANSPORT", "t-back"))).toMatchObject({ label: "Rome → Brisbane" });
  });

  it("names an end with no Stop by its departure or arrival point, as the Plan does", async () => {
    stopFindManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "s-rome", name: "Rome", timezone: "Europe/Rome" }]);
    transportFindManyMock.mockResolvedValue([
      { id: "t-doha", fromStopId: "s-rome", toStopId: null, depIsHome: false, arrIsHome: false, depPlace: "FCO T3", arrPlace: "Doha (DOH)", depAt: null, depTimezone: null, arrTimezone: null },
      { id: "t-bne", fromStopId: null, toStopId: null, depIsHome: false, arrIsHome: false, depPlace: "Doha (DOH)", arrPlace: "Brisbane (BNE)", depAt: null, depTimezone: null, arrTimezone: null },
    ]);
    const owners = await loadFileOwners("trip-1", "europe", [
      { targetType: "TRANSPORT", targetId: "t-doha" },
      { targetType: "TRANSPORT", targetId: "t-bne" },
    ]);
    expect(owners.get(ownerKey("TRANSPORT", "t-doha"))?.label).toBe("Rome → Doha (DOH)");
    expect(owners.get(ownerKey("TRANSPORT", "t-bne"))?.label).toBe("Doha (DOH) → Brisbane (BNE)");
  });

  it("names a Home end Home when the Trip has no Home base name", async () => {
    tripFindUniqueMock.mockResolvedValue({ homeName: null, homeTimezone: null });
    stopFindManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "s-dps", name: "Denpasar", timezone: null }]);
    transportFindManyMock.mockResolvedValue([{ id: "t-out", fromStopId: null, toStopId: "s-dps", depIsHome: true, arrIsHome: false, depAt: null, depTimezone: null, arrTimezone: null }]);
    const owners = await loadFileOwners("trip-1", "europe", [{ targetType: "TRANSPORT", targetId: "t-out" }]);
    expect(owners.get(ownerKey("TRANSPORT", "t-out"))?.label).toBe("Home → Denpasar");
  });

  it("never places, names or links a hidden Stop: a Transport leg at one is labelled by its other end", async () => {
    stopFindManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "s-rome", name: "Rome", timezone: null }]);
    itemFindManyMock.mockResolvedValue([{ id: "i-in", title: "Dinner", date: null, stopId: "s-secret" }]);
    transportFindManyMock.mockResolvedValue([
      { id: "t-to", fromStopId: "s-rome", toStopId: "s-secret", arrPlace: "Secret Hbf", depAt: null, depTimezone: null },
      { id: "t-from", fromStopId: "s-secret", toStopId: "s-rome", depAt: null, depTimezone: null },
    ]);
    accommodationFindManyMock.mockResolvedValue([{ id: "a1", name: "Hotel", stopId: "s-secret", checkIn: "2026-12-10", checkOut: "2026-12-12" }]);
    const owners = await loadFileOwners(
      "trip-1",
      "europe",
      [
        { targetType: "ITEM", targetId: "i-in" },
        { targetType: "TRANSPORT", targetId: "t-to" },
        { targetType: "TRANSPORT", targetId: "t-from" },
        { targetType: "ACCOMMODATION", targetId: "a1" },
      ],
      ["s-secret"],
    );
    expect(stopFindManyMock).toHaveBeenLastCalledWith(expect.objectContaining({ where: { tripId: "trip-1", id: { in: ["s-rome", "s-rome"] } } }));
    expect(owners.get(ownerKey("TRANSPORT", "t-to"))).toMatchObject({ label: "Rome →", href: "/trips/europe/plan#open=s-rome", place: { stopId: "s-rome" } });
    expect(owners.get(ownerKey("TRANSPORT", "t-from"))).toMatchObject({ label: "→ Rome", href: "/trips/europe/plan", place: { stopId: null } });
    expect(owners.get(ownerKey("ITEM", "i-in"))).toMatchObject({ href: "/trips/europe/wishlist", place: { stopId: null } });
    expect(owners.get(ownerKey("ACCOMMODATION", "a1"))).toMatchObject({ href: "/trips/europe/plan", place: { stopId: null, date: null, until: null } });
    expect(JSON.stringify([...owners.values()])).not.toContain("s-secret");
  });
});
