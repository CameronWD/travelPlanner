import { describe, it, expect, vi, beforeEach, onTestFinished } from "vitest";

const m = vi.hoisted(() => ({
  findMany: vi.fn(),
  userFind: vi.fn(),
  yourTravels: vi.fn(),
  nextSteps: vi.fn(),
  reminders: vi.fn(),
  access: vi.fn(),
  planning: vi.fn(),
  tripRead: vi.fn(async () => ({ id: "t" })),
}));
vi.mock("@/lib/db", () => ({
  db: { tripMember: { findMany: m.findMany }, user: { findUnique: m.userFind }, trip: { findUniqueOrThrow: m.tripRead } },
}));
vi.mock("@/lib/travel-stats-loader", () => ({ loadYourTravels: m.yourTravels }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: m.access }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: vi.fn(async (id: string) => id) }));
// The hero is Home's first Next step: the real loader and builder run over a
// stubbed planning read, so the ranking under test is Home's own.
vi.mock("@/lib/desktop-home-loader", () => ({ loadHomePlanningData: m.planning }));
vi.mock("@/lib/reminder-reads", () => ({ listRemindersForTrip: m.reminders }));

import { loadTripsPage } from "./trips-page-loader";
import { TRIP_SELECT } from "@/lib/home-next-steps-loader";
import { reminderItem } from "@/test/helpers/reminder-item";

const TODAY = "2026-09-28";
const stop = (id: string, name: string, lat: number, lng: number, arrive: string, depart: string, sortOrder: number) => ({
  id, name, lat, lng, arriveDate: arrive, departDate: depart, nights: null, sortOrder, timezone: "Europe/Paris", countryCode: "fr",
});
const trip = (over: Record<string, unknown>) => ({
  id: "t", name: "Trip", startDate: null, endDate: null, roughMonth: null, createdAt: new Date("2026-01-01"), coverImageKey: null,
  coverFocalX: null, coverFocalY: null, homeLat: null, homeLng: null, stops: [], transports: [], ...over,
});

beforeEach(() => {
  m.userFind.mockResolvedValue({ id: "u", name: "Cameron Williams", image: null, displayName: null, photoKey: null, photoUpdatedAt: null });
  m.yourTravels.mockResolvedValue({ stats: { countries: { done: [], planned: [] }, places: { done: 0, planned: 0 }, trips: { done: 0, planned: 0 }, nightsAway: { done: 0, planned: 0 }, accommodationNights: { done: 0, planned: 0 }, transport: { FLIGHT: { done: 0, planned: 0 }, TRAIN: { done: 0, planned: 0 }, BUS: { done: 0, planned: 0 }, FERRY: { done: 0, planned: 0 }, CAR: { done: 0, planned: 0 } }, distanceKm: { done: 0, planned: 0 }, longestTrip: null, mostVisitedCountry: null, farthestFromHome: null }, mapTrips: [] });
  m.nextSteps.mockResolvedValue([]);
  m.reminders.mockResolvedValue([]);
  m.planning.mockImplementation(async () => ({
    steps: await m.nextSteps(),
    planStops: [{ id: "s" }],
    stillToBook: [],
    upcomingPayments: [],
    confirmations: [],
  }));
});

describe("loadTripsPage", () => {
  it("first run: no cards, Nothing planned yet, no stops", async () => {
    m.findMany.mockResolvedValue([]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.firstName).toBe("Cameron");
    expect(d.cards).toEqual([]);
    expect(d.counts).toEqual({ upcoming: 0, done: 0 });
    expect(d.anyStops).toBe(false);
  });

  // ADR 0067 (Recently deleted): a Trip that's been soft-deleted must never
  // surface on /trips, so the membership read itself excludes it.
  it("reads each Trip's Transports in plan order, with both times, for 'Now in'", async () => {
    m.findMany.mockResolvedValue([]);
    await loadTripsPage("u", TODAY);
    expect(m.findMany.mock.calls[0][0].select.trip.select.transports).toEqual({
      where: { forkId: null }, orderBy: { sortOrder: "asc" }, select: { fromStopId: true, toStopId: true, depAt: true, arrAt: true },
    });
  });

  it("excludes a Trip in Recently deleted from the membership query", async () => {
    m.findMany.mockResolvedValue([]);
    await loadTripsPage("u", TODAY);
    expect(m.findMany.mock.calls[0][0].where).toEqual({ userId: "u", trip: { deletedAt: null } });
  });
  it("builds hero + standard models in carousel order with hues, covers and the next step", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "nz", name: "New Zealand", startDate: "2027-04-23", endDate: "2027-05-03", createdAt: new Date("2026-02-01") }) },
      { role: "owner", trip: trip({ id: "eu", name: "Christmas in Europe 2026", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01"), coverImageKey: "k1", stops: [stop("s1", "London", 51.5, -0.12, "2026-12-08", "2026-12-13", 0), stop("s2", "Rome", 41.9, 12.5, "2026-12-13", "2027-01-08", 1)] }) },
      { role: "member", trip: trip({ id: "old", name: "Bali", startDate: "2025-03-01", endDate: "2025-03-10", createdAt: new Date("2025-01-01") }) },
    ]);
    m.nextSteps.mockResolvedValue([{ id: "nudge-transport-times", title: "Add times to 6 transport legs", href: "/trips/eu/plan", severity: "info", source: "nudge", kind: "transport" }]);
    m.yourTravels.mockResolvedValue({ ...(await m.yourTravels()), mapTrips: [{ id: "eu", name: "Christmas in Europe 2026", dateLabel: "x", when: "upcoming", points: [{ lat: 51.5, lng: -0.12, name: "London" }] }] });
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards.map((c) => c.id)).toEqual(["eu", "nz", "old"]);
    expect(d.cards[0].kind).toBe("up-next");
    expect(d.cards[0].big).toEqual({ value: "9", unit: ["weeks", "to go"] });
    expect(d.cards[0].dateLine).toBe("4 Dec – 8 Jan · 2 stops");
    expect(d.cards[0].nextStep?.title).toBe("Add times to 6 transport legs");
    expect(d.cards[0].cover.photo?.url).toBe("/api/trips/eu/cover?v=k1");
    expect(d.cards[0].cover.stops.map((s) => s.nights)).toEqual([5, 26]);
    expect(d.cards[0].cover.hue).toBe("teal");    // eu created 2026-01-01: second-oldest
    expect(d.cards[1].kind).toBe("planning");
    expect(d.cards[1].cover.hue).toBe("leaf");    // nz created 2026-02-01: third
    expect(d.cards[2].kind).toBe("done");
    expect(d.cards[2].cover.hue).toBe("coral");   // old created 2025-01-01: oldest → coral
    expect(d.counts).toEqual({ upcoming: 2, done: 1 });
    expect(d.hasDoneTrip).toBe(true);
    expect(d.anyStops).toBe(true);
    expect(d.mapTrips?.[0].hue).toBe(d.cards[0].cover.hue);
    expect(m.nextSteps).toHaveBeenCalledTimes(1);
  });

  it("hero's next step is Home's first Next step: a Reminder due tomorrow leads a transport step", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01") }) },
    ]);
    m.nextSteps.mockResolvedValue([{ id: "nudge-transport-times", title: "Add times to 6 transport legs", href: "/trips/eu/plan", severity: "info", source: "nudge", kind: "transport" }]);
    m.reminders.mockResolvedValue([reminderItem({ id: "r1", title: "Pay the deposit", date: "2026-09-29", notes: "Card ending 4421" })]);
    const d = await loadTripsPage("u", TODAY);
    expect(Object.keys(d.cards[0].nextStep ?? {}).sort()).toEqual(["href", "icon", "id", "title", "tone"]);
    expect(m.access).toHaveBeenCalledWith("eu");
    expect(m.reminders).toHaveBeenCalledWith("eu", TODAY);
    expect(m.planning).toHaveBeenCalledWith("eu", TODAY, "planning", expect.anything(), "u");
    expect(d.cards[0].nextStep?.title).toBe("Pay the deposit");
  });

  it("a thing past its book-by date leads the hero over a Reminder five days out, which Home leaves for later", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01") }) },
    ]);
    m.reminders.mockResolvedValue([reminderItem({ id: "r1", title: "Pay the deposit", date: "2026-10-03" })]);
    m.planning.mockResolvedValue({
      steps: [],
      planStops: [{ id: "s" }],
      stillToBook: [{ id: "t1", kind: "TRANSPORT", title: "Train London → Paris", subtitle: "Book by Fri 25 Sep", href: "/trips/eu/plan#t1", bookBy: "2026-09-25" }],
      upcomingPayments: [],
      confirmations: [],
    });
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].nextStep?.title).toBe("Train London → Paris");
    expect(d.cards[0].nextStep?.href).toBe("/trips/eu/plan#t1");
  });

  it("while Travelling the hero leaves planning nudges out, as Home does", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-09-20", endDate: "2026-10-05", createdAt: new Date("2026-01-01") }) },
    ]);
    m.nextSteps.mockResolvedValue([{ id: "nudge-packing", title: "Start your packing list", href: "/trips/eu/checklists", severity: "info", source: "nudge" }]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].kind).toBe("on-the-road");
    expect(d.cards[0].nextStep).toBeNull();
  });

  it("the hero trip is not read a second time", async () => {
    const hero = trip({
      id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01"),
      hardEndDate: null, homeCurrency: "EUR", drivingWindingFactor: 1.3, drivingAvgSpeedKph: 80, homeName: null,
      homeAddressLat: null, homeAddressLng: null, homeCountryCode: null, homeTimezone: null, roundTrip: true, chaptersEnabled: false,
    });
    m.findMany.mockResolvedValue([{ role: "owner", trip: hero }]);
    m.findMany.mockClear();
    m.planning.mockClear();
    m.tripRead.mockClear();
    await loadTripsPage("u", TODAY);
    expect(m.findMany.mock.calls[0][0].select.trip.select).toEqual(expect.objectContaining(TRIP_SELECT));
    expect(m.tripRead).not.toHaveBeenCalled();
    expect(m.planning).toHaveBeenCalledTimes(1);
    expect(m.planning.mock.calls[0][3]).toBe(hero);
  });

  it("when Home's first row is a group, the hero links its first member", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01") }) },
    ]);
    m.planning.mockResolvedValue({
      steps: [],
      planStops: [{ id: "s" }],
      stillToBook: ["t1", "t2", "t3"].map((id) => ({ id, kind: "TRANSPORT", title: `Train ${id}`, subtitle: "x", href: `/trips/eu/plan#${id}`, bookBy: "2026-09-20" })),
      upcomingPayments: [],
      confirmations: [],
    });
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].nextStep?.title).toBe("Train t1");
    expect(d.cards[0].nextStep?.href).toBe("/trips/eu/plan#t1");
  });

  it("hides the map and stats but still builds cards when Your travels fails to load", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01") }) },
    ]);
    m.yourTravels.mockRejectedValue(new Error("db down"));
    const d = await loadTripsPage("u", TODAY);
    expect(d.stats).toBeNull();
    expect(d.mapTrips).toBeNull();
    expect(d.cards).toHaveLength(1);
    expect(d.cards[0].id).toBe("eu");
  });

  it("hero's next step is null when there are neither steps nor reminders (sentinel collapses)", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01") }) },
    ]);
    m.nextSteps.mockResolvedValue([]);
    m.reminders.mockResolvedValue([]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].nextStep).toBeNull();
  });

  it("a rough stop's sketch nights come from its own nights field, not date math", async () => {
    m.findMany.mockResolvedValue([
      {
        role: "owner",
        trip: trip({
          id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01"),
          stops: [{ id: "s1", name: "Rough town", lat: 10, lng: 20, arriveDate: null, departDate: null, nights: 4, sortOrder: 0, timezone: null, countryCode: "fr" }],
        }),
      },
    ]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].cover.stops).toEqual([{ id: "s1", name: "Rough town", lat: 10, lng: 20, nights: 4, sortOrder: 0 }]);
  });

  it("an on-the-road trip with a stop covering today: kind on-the-road, dateLine is 'Now in <stop>'", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    m.findMany.mockResolvedValue([
      {
        role: "owner",
        trip: trip({
          id: "eu", name: "Europe", startDate: "2026-09-20", endDate: "2026-10-05", createdAt: new Date("2026-01-01"),
          stops: [stop("s1", "Lisbon", 38.7, -9.1, "2026-09-25", "2026-10-01", 0)],
        }),
      },
    ]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].kind).toBe("on-the-road");
    expect(d.cards[0].dateLine).toBe("Now in Lisbon");
  });

  it("on a Changeover day, 'Now in' names the Stop being left until its Transport departs", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const paris = { ...stop("par", "Paris", 48.86, 2.35, "2026-12-15", "2026-12-19", 0), timezone: "Europe/Paris" };
    const london = { ...stop("lon", "London", 51.5, -0.12, "2026-12-19", "2026-12-23", 1), timezone: "Europe/London" };
    m.findMany.mockResolvedValue([
      {
        role: "owner",
        trip: trip({
          id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01"),
          stops: [paris, london],
          // 07:02 in Paris.
          transports: [{ fromStopId: "par", toStopId: "lon", depAt: new Date("2026-12-19T06:02:00Z"), arrAt: new Date("2026-12-19T08:30:00Z") }],
        }),
      },
    ]);

    vi.setSystemTime(new Date("2026-12-19T05:30:00Z"));
    expect((await loadTripsPage("u", "2026-12-19")).cards[0].dateLine).toBe("Now in Paris");
    vi.setSystemTime(new Date("2026-12-19T07:00:00Z"));
    expect((await loadTripsPage("u", "2026-12-19")).cards[0].dateLine).not.toMatch(/^Now in/);
    vi.setSystemTime(new Date("2026-12-19T09:00:00Z"));
    expect((await loadTripsPage("u", "2026-12-19")).cards[0].dateLine).toBe("Now in London");
  });

  it("two travelling trips: only the hero (cards[0]) gets the next step; the second on-the-road card is a standard card (Minor 7)", async () => {
    m.nextSteps.mockClear();
    m.planning.mockClear();
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-09-20", endDate: "2026-10-05", createdAt: new Date("2026-01-01") }) },
      { role: "owner", trip: trip({ id: "us", name: "USA", startDate: "2026-09-10", endDate: "2026-10-20", createdAt: new Date("2026-02-01") }) },
    ]);
    // While Travelling the list holds what is due, so a warning Flag, not a planning nudge.
    m.nextSteps.mockResolvedValue([{ id: "stop-no-accom-s1", title: "Lisbon has no stay", href: "/trips/x/plan", severity: "warning", source: "flag" }]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards.map((c) => c.kind)).toEqual(["on-the-road", "on-the-road"]);
    expect(d.cards[0].nextStep?.title).toBe("Lisbon has no stay");
    expect(d.cards[0].index).toBe(0);
    expect(d.cards[1].index).toBe(0);
    expect(d.cards[1].nextStep).toBeNull();
    // The signed-in Traveller reads the card (Surprise visibility, ADR 0051).
    expect(m.planning).toHaveBeenCalledWith(d.cards[0].id, TODAY, "travelling", expect.anything(), "u");
    expect(m.planning).not.toHaveBeenCalledWith(d.cards[1].id, expect.anything(), expect.anything(), expect.anything(), expect.anything());
  });

  it("a date-less trip with a rough month: card lead is Sometime in, cover stamp shows the stamped month", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "idea", name: "Japan", startDate: null, endDate: null, roughMonth: "2027-04", createdAt: new Date("2026-01-01") }) },
    ]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].big.lead).toBe("Sometime in");
    expect(d.cards[0].cover.stampDateLabel).toBe("APR 27");
  });

  it("a dated trip's cover has no stampDateLabel", async () => {
    m.findMany.mockResolvedValue([
      { role: "owner", trip: trip({ id: "eu", name: "Europe", startDate: "2026-12-04", endDate: "2027-01-08", createdAt: new Date("2026-01-01") }) },
    ]);
    const d = await loadTripsPage("u", TODAY);
    expect(d.cards[0].cover.stampDateLabel).toBeNull();
  });
  it("starts Your travels with the first wave, not after the hero's next step (spec 2026-10-06 §C)", async () => {
    let release!: (v: unknown) => void;
    m.yourTravels.mockClear(); // earlier tests' calls would satisfy the wait below
    m.findMany.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const pending = loadTripsPage("u", TODAY);
    await vi.waitFor(() => expect(m.yourTravels).toHaveBeenCalledWith("u", TODAY));
    release([]);
    await pending;
  });
});
