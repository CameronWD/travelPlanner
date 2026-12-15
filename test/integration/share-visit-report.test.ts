import { afterAll, beforeAll, describe, expect, it } from "vitest";

type DbModule = typeof import("@/lib/db");

const TRIP_ID = "it-sv-report-trip";
const OWNER_ID = "it-sv-report-owner";
const LINK_ID = "it-sv-report-link";
const GONE_LINK_ID = "it-sv-report-gone";
const EDGE_LINK_ID = "it-sv-report-edge";
const BACKFILL_DAYS = ["2001-03-01", "2001-03-02"];

const at = (iso: string) => new Date(iso);

describe.skipIf(process.env.INTEGRATION !== "1")("Share visits report (real Postgres)", () => {
  let db: DbModule["db"];
  let reports: typeof import("@/lib/share-visits/report");

  async function clean() {
    await db.shareVisit.deleteMany({ where: { tripId: TRIP_ID } });
    await db.shareVisitBackfill.deleteMany({ where: { day: { in: BACKFILL_DAYS } } });
    await db.shareVisitBackfillDay.deleteMany({ where: { day: { in: BACKFILL_DAYS } } });
    await db.trip.deleteMany({ where: { id: TRIP_ID } });
    await db.user.deleteMany({ where: { id: OWNER_ID } });
  }

  const base = { tripId: TRIP_ID, startsVisit: true, byTraveller: false };
  const linkOf = (report: Awaited<ReturnType<typeof reports.readShareVisitsReport>>, id: string) =>
    report.links.find((l) => l.shareLinkId === id);

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    reports = await import("@/lib/share-visits/report");
    await clean();

    await db.user.create({ data: { id: OWNER_ID, email: "owner@sv-report.test", name: "Olive", isEmailVerified: true } });
    await db.trip.create({
      data: {
        id: TRIP_ID,
        name: "Share visits trip",
        homeCurrency: "AUD",
        createdById: OWNER_ID,
        members: { create: [{ userId: OWNER_ID, role: "owner" }] },
      },
    });
    await db.shareLink.createMany({
      data: [
        { id: LINK_ID, tripId: TRIP_ID, token: "it-sv-report-token-1", label: "Grandparents" },
        { id: EDGE_LINK_ID, tripId: TRIP_ID, token: "it-sv-report-token-2", label: "Edge" },
      ],
    });

    const link = { shareLinkId: LINK_ID };
    await db.shareVisit.createMany({
      data: [
        { ...base, ...link, page: "share", visitorCode: "A", country: "AU", device: "phone", occurredAt: at("2026-12-01T03:00:00Z") },
        { ...base, ...link, page: "journey", startsVisit: false, visitorCode: "A", country: "AU", device: "phone", occurredAt: at("2026-12-01T03:05:00Z") },
        { ...base, ...link, page: "snacks", startsVisit: false, visitorCode: "A", country: "AU", device: "phone", occurredAt: at("2026-12-01T03:10:00Z") },
        { ...base, ...link, page: "share", visitorCode: "A", country: "AU", device: "phone", occurredAt: at("2026-12-02T03:00:00Z") },
        { ...base, ...link, page: "share", visitorCode: "B", country: "GB", device: "computer", occurredAt: at("2026-12-01T05:00:00Z") },
        { ...base, ...link, page: "share", visitorCode: "T", country: "AU", device: "computer", byTraveller: true, occurredAt: at("2026-12-01T06:00:00Z") },
        { ...base, shareLinkId: EDGE_LINK_ID, page: "share", visitorCode: "E", country: null, device: "tablet", occurredAt: at("2026-12-01T23:30:00Z") },
        { ...base, shareLinkId: GONE_LINK_ID, page: "share", visitorCode: "G", country: "NZ", device: "phone", occurredAt: at("2026-12-01T03:00:00Z") },
      ],
    });
  });

  afterAll(async () => {
    await clean();
  });

  it("reports a link's opens, visitors, returning visitors, album opens and Travellers' opens", async () => {
    const link = linkOf(await reports.readShareVisitsReport("UTC"), LINK_ID);
    expect(link).toMatchObject({
      tripId: TRIP_ID,
      tripName: "Share visits trip",
      label: "Grandparents",
      opens: 3,
      visitors: 2,
      returningVisitors: 1,
      albumOpens: 1,
      snackOpens: 1,
      travellerOpens: 1,
      byDay: [
        { day: "2026-12-01", opens: 2 },
        { day: "2026-12-02", opens: 1 },
      ],
      byCountry: [
        { key: "AU", opens: 2 },
        { key: "GB", opens: 1 },
      ],
      byDevice: [
        { key: "phone", opens: 2 },
        { key: "computer", opens: 1 },
      ],
    });
  });

  it("puts an open at 23:30 UTC on the next day for Australia/Brisbane", async () => {
    const utc = linkOf(await reports.readShareVisitsReport("UTC"), EDGE_LINK_ID);
    const brisbane = linkOf(await reports.readShareVisitsReport("Australia/Brisbane"), EDGE_LINK_ID);
    expect(utc?.byDay).toEqual([{ day: "2026-12-01", opens: 1 }]);
    expect(brisbane?.byDay).toEqual([{ day: "2026-12-02", opens: 1 }]);
  });

  it("lists a removed link with a null label and keeps its counts", async () => {
    const link = linkOf(await reports.readShareVisitsReport("UTC"), GONE_LINK_ID);
    expect(link).toMatchObject({ label: null, tripName: "Share visits trip", opens: 1, visitors: 1 });
  });

  it("sums the backfill into before, with the pages apart", async () => {
    await db.shareVisitBackfill.createMany({
      data: [
        { day: "2001-03-01", page: "share", country: "AU", device: "phone", opens: 5 },
        { day: "2001-03-01", page: "journey", country: "AU", device: "phone", opens: 2 },
        { day: "2001-03-02", page: "share", country: null, device: "computer", opens: 3 },
        { day: "2001-03-02", page: "snacks", country: "AU", device: "phone", opens: 4 },
      ],
    });
    await db.shareVisitBackfillDay.createMany({
      data: [
        { day: "2001-03-01", visitors: 4 },
        { day: "2001-03-02", visitors: 2 },
      ],
    });
    const { before } = await reports.readShareVisitsReport("UTC");
    expect(before).not.toBeNull();
    expect(before!.from <= "2001-03-01").toBe(true);
    expect(before!.to >= "2001-03-02").toBe(true);
    expect(before!.pageViews).toBeGreaterThanOrEqual(14);
    expect(before!.albumOpens).toBeGreaterThanOrEqual(2);
    expect(before!.snackOpens).toBeGreaterThanOrEqual(4);
    expect(before!.visitorDays).toBeGreaterThanOrEqual(6);
    expect(before!.byCountry.find((t) => t.key === "AU")!.opens).toBeGreaterThanOrEqual(11);
    expect(before!.byDevice.find((t) => t.key === "computer")!.opens).toBeGreaterThanOrEqual(3);
  });

  it("gives before: null with no backfill rows", async () => {
    expect(reports.summariseBackfill([], 0)).toBeNull();
    await db.shareVisitBackfill.deleteMany({ where: { day: { in: BACKFILL_DAYS } } });
    if ((await db.shareVisitBackfill.count()) === 0) expect((await reports.readShareVisitsReport("UTC")).before).toBeNull();
  });

  it("tallies countries and devices that add up to the page views", () => {
    const before = reports.summariseBackfill(
      [
        { day: "2001-03-02", page: "share", country: "AU", device: "phone", opens: 5 },
        { day: "2001-03-01", page: "journey", country: "GB", device: "tablet", opens: 2 },
        { day: "2001-03-02", page: "snacks", country: null, device: "computer", opens: 4 },
      ],
      3,
    )!;
    expect(before.pageViews).toBe(11);
    expect(before.byCountry.reduce((n, t) => n + t.opens, 0)).toBe(before.pageViews);
    expect(before.byDevice.reduce((n, t) => n + t.opens, 0)).toBe(before.pageViews);
  });

  it("sums the backfill exactly when summarised on its own", () => {
    expect(
      reports.summariseBackfill(
        [
          { day: "2001-03-02", page: "share", country: "AU", device: "phone", opens: 5 },
          { day: "2001-03-01", page: "journey", country: "AU", device: "phone", opens: 2 },
          { day: "2001-03-02", page: "share", country: null, device: "computer", opens: 3 },
          { day: "2001-03-02", page: "snacks", country: "AU", device: "phone", opens: 4 },
        ],
        6,
      ),
    ).toEqual({
      from: "2001-03-01",
      to: "2001-03-02",
      pageViews: 14,
      albumOpens: 2,
      snackOpens: 4,
      visitorDays: 6,
      byCountry: [
        { key: "AU", opens: 11 },
        { key: null, opens: 3 },
      ],
      byDevice: [
        { key: "phone", opens: 11 },
        { key: "computer", opens: 3 },
      ],
    });
  });
});
