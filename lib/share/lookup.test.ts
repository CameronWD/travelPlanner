import { describe, it, expect, vi, beforeEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const { findFirst, findMany } = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { shareLink: { findFirst }, stop: { findMany } } }));

import { findShareLink, loadShareStops } from "./lookup";

beforeEach(() => vi.clearAllMocks());

describe("findShareLink", () => {
  it("looks the token up and selects the dials, never money", async () => {
    findFirst.mockResolvedValue(null);
    expect(await findShareLink("tok")).toBeNull();
    const arg = findFirst.mock.calls[0][0];
    expect(arg.where).toEqual({ token: "tok", trip: { deletedAt: null } });
    expect(Object.keys(arg.select)).toEqual(expect.arrayContaining(["id", "includeJournal", "showTravellers", "trip"]));
    expect(Object.keys(arg.select.trip.select)).not.toContain("homeCurrency");
  });

  it("looks up by the code at the end of a readable address, and a UUID whole", async () => {
    findFirst.mockResolvedValue(null);
    await findShareLink("christmas-in-europe-7hq2mx9kwp4d");
    expect(findFirst.mock.calls[0][0].where).toEqual({ token: "7hq2mx9kwp4d", trip: { deletedAt: null } });
    expect(findFirst.mock.calls[0][0].select.token).toBe(true);
    const uuid = "123e4567-e89b-42d3-a456-426614174000";
    await findShareLink(uuid);
    expect(findFirst.mock.calls[1][0].where.token).toBe(uuid);
  });

  it("never selects the Home address, so it cannot reach a share page", async () => {
    findFirst.mockResolvedValue(null);
    await findShareLink("tok");
    const keys = Object.keys(findFirst.mock.calls[0][0].select.trip.select);
    expect(keys).toEqual(expect.arrayContaining(["homeLat", "homeLng"]));
    expect(keys.filter((k) => k.startsWith("homeAddress"))).toEqual([]);
  });

  it("says whether the Trip is wrapped", async () => {
    findFirst.mockResolvedValue(null);
    await findShareLink("tok");
    expect(findFirst.mock.calls[0][0].select.trip.select).toHaveProperty("wrappedAt", true);
  });

  it("keeps routing's Home point out of the share code", () => {
    const sourceFiles = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return sourceFiles(path);
        return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
      });
    const offenders = [...sourceFiles("lib/share"), ...sourceFiles("app/share")].filter((f) => /homePointOf|homeAddress/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  // ADR 0067 (Recently deleted): findUnique can't filter on a relation, so
  // this lookup is a findFirst — a deleted Trip's token must miss, same as
  // an unknown one.
  it("misses a Trip in Recently deleted, same as an unknown token", async () => {
    findFirst.mockResolvedValue(null);
    await findShareLink("tok");
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { token: "tok", trip: { deletedAt: null } } }),
    );
  });
});

describe("loadShareStops", () => {
  it("reads stops, never notes, and orders them canonically", async () => {
    findMany.mockResolvedValue([
      { id: "b", name: "B", country: null, lat: 1, lng: 1, timezone: null, arriveDate: "2026-01-05", departDate: "2026-01-06", nights: null, sortOrder: 0 },
      { id: "a", name: "A", country: "X", lat: 2, lng: 2, timezone: "Europe/Paris", arriveDate: "2026-01-01", departDate: "2026-01-05", nights: null, sortOrder: 1 },
    ]);
    const stops = await loadShareStops("t1");
    const arg = findMany.mock.calls[0][0];
    expect(Object.keys(arg.select)).not.toContain("notes");
    expect(stops.map((s) => s.id)).toEqual(["a", "b"]);
    expect(stops[1].timezone).toBe("UTC");
  });

  // ADR 0073 (spec 2026-10-13 D4): rough Stops are part of the shared route.
  it("includes rough Stops: no date filter, selects nights, keeps their arranged slot", async () => {
    findMany.mockResolvedValue([
      { id: "d2", name: "D2", country: null, lat: null, lng: null, timezone: "UTC", arriveDate: "2026-01-05", departDate: "2026-01-06", nights: null, sortOrder: 0 },
      { id: "r", name: "Bali", country: "Indonesia", lat: null, lng: null, timezone: null, arriveDate: null, departDate: null, nights: 4, sortOrder: 1 },
      { id: "d1", name: "D1", country: null, lat: null, lng: null, timezone: "UTC", arriveDate: "2026-01-01", departDate: "2026-01-05", nights: null, sortOrder: 2 },
    ]);
    const stops = await loadShareStops("t");
    const arg = findMany.mock.calls[0][0];
    expect(arg.where).toEqual({ tripId: "t" });
    expect(arg.select.nights).toBe(true);
    expect(stops.map((s) => s.id)).toEqual(["d1", "r", "d2"]);
    expect(stops[1]).toMatchObject({ arriveDate: null, departDate: null, nights: 4, timezone: "UTC" });
  });
});
