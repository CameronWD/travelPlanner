import { describe, it, expect } from "vitest";
import { buildDuplicatePlan, type DuplicateSource } from "./duplicate-trip";

const CHECKED = new Date("2026-10-01T00:00:00Z");

const SOURCE: DuplicateSource = {
  name: "Europe 2026",
  homeCurrency: "AUD",
  drivingWindingFactor: 1.4,
  drivingAvgSpeedKph: 90,
  chapters: [
    { id: "ch1", name: "Italy", colour: "rose", startDate: "2026-08-01", endDate: "2026-08-10", sortOrder: 0 },
  ],
  stops: [
    // scheduled stop — should become rough, nights derived from dates
    { id: "s1", name: "Rome", country: "Italy", lat: 41.9, lng: 12.5, timezone: "Europe/Rome",
      arriveDate: "2026-08-01", departDate: "2026-08-04", nights: null, pinned: true,
      sortOrder: 0, chapterId: "ch1", chapterSortOrder: 0, notes: "near station" },
    // rough stop — keep its nights
    { id: "s2", name: "Florence", country: "Italy", lat: null, lng: null, timezone: null,
      arriveDate: null, departDate: null, nights: 2, pinned: false,
      sortOrder: 1, chapterId: "ch1", chapterSortOrder: 1, notes: null },
  ],
  items: [
    { stopId: "s1", title: "Colosseum", category: "SIGHTSEEING", date: "2026-08-02",
      startTime: "09:00", endTime: "11:00", lat: 41.89, lng: 12.49, countryCode: "it", address: "Rome", link: "x", booking: "BK1", notes: "n",
      hiddenFromShares: true },
    { stopId: null, title: "Gelato somewhere", category: "FOOD", date: null,
      startTime: null, endTime: null, lat: null, lng: null, countryCode: null, address: null, link: null, booking: null, notes: null },
  ],
  transports: [
    { fromStopId: "s1", toStopId: "s2", mode: "TRAIN", depPlace: "Roma Termini", arrPlace: "Firenze",
      depAt: new Date("2026-08-04T08:00:00Z"), arrAt: new Date("2026-08-04T09:30:00Z"),
      reference: "FR9521", notes: "platform 5", carrier: "Trenitalia", seat: "11A", depLat: 41.9, depLng: 12.5, arrLat: 43.7, arrLng: 11.2 },
  ],
  checklistItems: [
    { kind: "PRETRIP", text: "Renew passport", dueDate: "2026-07-01", ownerId: null },
    { kind: "PACKING", text: "Chargers", dueDate: null, ownerId: null },
    { kind: "PACKING", text: "My jacket", dueDate: null, ownerId: "me" },
    { kind: "PACKING", text: "Partner hat", dueDate: null, ownerId: "partner" },
  ],
};

describe("buildDuplicatePlan", () => {
  it("sets trip name + copies currency and driving settings, no dates", () => {
    const plan = buildDuplicatePlan(SOURCE, "Copy of Europe 2026", "me");
    expect(plan.trip).toEqual({
      name: "Copy of Europe 2026",
      homeCurrency: "AUD",
      drivingWindingFactor: 1.4,
      drivingAvgSpeedKph: 90,
    });
  });

  it("carries chapters but resets their dates (rough)", () => {
    const plan = buildDuplicatePlan(SOURCE, "x", "me");
    expect(plan.chapters).toEqual([
      { sourceId: "ch1", data: { name: "Italy", colour: "rose", startDate: null, endDate: null, sortOrder: 0 } },
    ]);
  });

  it("makes every stop rough: clears dates, clears pin, derives nights for scheduled stops, keeps place facts", () => {
    const plan = buildDuplicatePlan(SOURCE, "x", "me");
    const rome = plan.stops.find((s) => s.sourceId === "s1")!;
    expect(rome.data).toEqual({
      name: "Rome", country: "Italy", countryCode: null, region: null, lat: 41.9, lng: 12.5, placeId: null, timezone: "Europe/Rome",
      arriveDate: null, departDate: null, nights: 3, pinned: false,
      sortOrder: 0, chapterSortOrder: 0, notes: "near station", localTravelMode: null,
      surprisePlannerId: null, surpriseForIds: null, surpriseRevealedAt: null,
    });
    expect(rome.sourceChapterId).toBe("ch1");
    const flor = plan.stops.find((s) => s.sourceId === "s2")!;
    expect(flor.data.nights).toBe(2); // rough stop keeps its nights
  });

  it("turns all items into unscheduled wishlist items, clearing date/time/booking, keeping research", () => {
    const plan = buildDuplicatePlan(SOURCE, "x", "me");
    const col = plan.items[0];
    expect(col.sourceStopId).toBe("s1");
    expect(col.data).toEqual({
      title: "Colosseum", category: "SIGHTSEEING",
      date: null, startTime: null, endTime: null, booking: null,
      lat: 41.89, lng: 12.49, countryCode: "it", placeId: null, businessStatus: null, statusCheckedAt: null, endAddress: null, endLat: null, endLng: null, endPlaceId: null, address: "Rome", link: "x", notes: "n",
      sortOrder: 0, hiddenFromShares: true,
      openingHours: null, tryList: null, skipped: false,
      surprisePlannerId: null, surpriseForIds: null, surpriseRevealedAt: null,
    });
  });

  // Spec 2026-10-17 R4: Opening hours belong to the place, so they survive a
  // Duplicate like the address does. Booking state, book-by and Slot time go
  // with the reference and the dates: the copy's rows take the column defaults.
  it("keeps an Item's Opening hours; leaves Booking state and Slot time to the defaults", () => {
    const hours = '{"week":{"mon":[]},"seasons":[],"closed":[]}';
    const plan = buildDuplicatePlan({ ...SOURCE, items: [{ ...SOURCE.items[0], openingHours: hours }] }, "x", "me");
    expect(plan.items[0].data.openingHours).toBe(hours);
    for (const key of ["bookingState", "bookingStateSet", "bookBy", "slotTime", "arriveByMinutes", "refundable"]) {
      expect(plan.items[0].data).not.toHaveProperty(key);
    }
    // A Transport leg starts at its mode's default (I4): no reference is copied.
    expect(plan.transports[0].data).toMatchObject({ bookingState: "TO_BOOK", bookingStateSet: false });
    expect(plan.transports[0].data).not.toHaveProperty("bookBy");
  });

  it("a duplicated drive (a CAR leg) needs no booking (I4)", () => {
    const plan = buildDuplicatePlan({ ...SOURCE, transports: [{ ...SOURCE.transports[0], mode: "CAR" }] }, "x", "me");
    expect(plan.transports[0].data).toMatchObject({ mode: "CAR", bookingState: "NONE", bookingStateSet: false });
  });

  // Spec 2026-10-17 R6: the Try list belongs to the thing to do, so a Duplicate
  // keeps its entries — but a fresh Trip has tried nothing yet.
  it("keeps an Item's Try list with every tick reset to untried", () => {
    const list = JSON.stringify([{ id: "aaaa1111", text: "Drei im Weggla", tried: true }, { id: "bbbb2222", text: "Lebkuchen", tried: false }]);
    const plan = buildDuplicatePlan({ ...SOURCE, items: [{ ...SOURCE.items[0], tryList: list }] }, "x", "me");
    expect(JSON.parse(plan.items[0].data.tryList!)).toEqual([
      { id: "aaaa1111", text: "Drei im Weggla", tried: false },
      { id: "bbbb2222", text: "Lebkuchen", tried: false },
    ]);
  });

  it("an unreadable Try list is not copied", () => {
    const plan = buildDuplicatePlan({ ...SOURCE, items: [{ ...SOURCE.items[0], tryList: "not json" }] }, "x", "me");
    expect(plan.items[0].data.tryList).toBeNull();
  });

  it("copies each stop's countryCode and region", () => {
    const plan = buildDuplicatePlan({ ...SOURCE, stops: [{ ...SOURCE.stops[0], countryCode: "de", region: "Bavaria" }, SOURCE.stops[1]] }, "x", "me");
    expect(plan.stops[0].data).toMatchObject({ countryCode: "de", region: "Bavaria" });
    expect(plan.stops[1].data).toMatchObject({ countryCode: null, region: null });
  });

  it("copies each Transport end's country and region; none copies as null", () => {
    const plan = buildDuplicatePlan({
      ...SOURCE,
      transports: [{ ...SOURCE.transports[0], depCountryCode: "de", depRegion: "Bavaria", arrCountryCode: "it", arrRegion: "Tuscany" }],
    }, "x", "me");
    expect(plan.transports[0].data).toMatchObject({ depCountryCode: "de", depRegion: "Bavaria", arrCountryCode: "it", arrRegion: "Tuscany" });
    expect(buildDuplicatePlan(SOURCE, "x", "me").transports[0].data).toMatchObject({ depCountryCode: null, depRegion: null, arrCountryCode: null, arrRegion: null });
  });

  it("copies a place end's own zone; none copies as null", () => {
    const plan = buildDuplicatePlan({ ...SOURCE, transports: [{ ...SOURCE.transports[0], arrTimezone: "Asia/Bangkok" }] }, "x", "me");
    expect(plan.transports[0].data).toMatchObject({ depTimezone: null, arrTimezone: "Asia/Bangkok" });
    expect(buildDuplicatePlan(SOURCE, "x", "me").transports[0].data).toMatchObject({ depTimezone: null, arrTimezone: null });
  });

  it("carries a null countryCode through when the source item has none", () => {
    const plan = buildDuplicatePlan(SOURCE, "x", "me");
    const gelato = plan.items[1];
    expect(gelato.data.countryCode).toBeNull();
  });

  // Review fix (Task 9): a hidden Item stays hidden in the duplicate;
  // a source item without the field (pre-migration-shaped row) copies as false.
  it("never carries Skipped: every copied thing to do starts not Skipped", () => {
    const plan = buildDuplicatePlan({ ...SOURCE, items: [{ ...SOURCE.items[0], skipped: true }] }, "x", "me");
    expect(plan.items[0].data.skipped).toBe(false);
  });

  it("carries hiddenFromShares into the duplicate; a missing one copies as false", () => {
    const plan = buildDuplicatePlan(SOURCE, "x", "me");
    expect(plan.items[0].data.hiddenFromShares).toBe(true); // Colosseum
    expect(plan.items[1].data.hiddenFromShares).toBe(false); // Gelato somewhere
  });

  // CONTEXT.md "Surprise" (spec 2026-10-12-tc-12): a Surprise on the source
  // Stop/Item carries into the duplicate with the same three values.
  it("carries a Surprise's three columns into the duplicate", () => {
    const revealedAt = new Date("2026-08-03T00:00:00Z");
    const plan = buildDuplicatePlan({
      ...SOURCE,
      stops: [{ ...SOURCE.stops[0], surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt }, SOURCE.stops[1]],
      items: [{ ...SOURCE.items[0], surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt }, SOURCE.items[1]],
    }, "x", "me");
    expect(plan.stops[0].data).toMatchObject({ surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt });
    expect(plan.items[0].data).toMatchObject({ surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt });
  });

  it("keeps transport connections but strips times/reference/notes/cost-bearing fields", () => {
    const plan = buildDuplicatePlan(SOURCE, "x", "me");
    expect(plan.transports).toHaveLength(1);
    const t = plan.transports[0];
    expect(t.sourceFromStopId).toBe("s1");
    expect(t.sourceToStopId).toBe("s2");
    expect(t.data).toEqual({
      mode: "TRAIN", depPlace: "Roma Termini", arrPlace: "Firenze",
      depAt: null, arrAt: null, reference: null, notes: null,
      carrier: null, serviceNumber: null, seat: null, terminal: null, gate: null, coach: null, platform: null,
      depLat: 41.9, depLng: 12.5, arrLat: 43.7, arrLng: 11.2, depPlaceId: null, arrPlaceId: null,
      depCountryCode: null, depRegion: null, arrCountryCode: null, arrRegion: null, sortOrder: 0,
      depTimezone: null, arrTimezone: null,
      bookingState: "TO_BOOK", bookingStateSet: false,
    });
  });

  it("copies checklist text and owner, unticked, clearing due date and assignee, dropping another Traveller's personal Packing", () => {
    const plan = buildDuplicatePlan(SOURCE, "x", "me");
    expect(plan.checklistItems).toEqual([
      { data: { kind: "PRETRIP", text: "Renew passport", done: false, dueDate: null, assignedToId: null, ownerId: null, sortOrder: 0 } },
      { data: { kind: "PACKING", text: "Chargers", done: false, dueDate: null, assignedToId: null, ownerId: null, sortOrder: 1 } },
      { data: { kind: "PACKING", text: "My jacket", done: false, dueDate: null, assignedToId: null, ownerId: "me", sortOrder: 2 } },
    ]);
  });

  // Spec 2026-10-04 §D. Every copied Stop is rough, so the copy's plan order is
  // plain sortOrder — the slot is resolved against that, not the source's dates.
  it("gives each leg the slot it resolves to on the copy (sortOrder order)", () => {
    const venice = { ...SOURCE.stops[1], id: "s3", name: "Venice", arriveDate: "2026-07-20", departDate: "2026-07-25", sortOrder: 2 };
    const t = SOURCE.transports[0];
    const plan = buildDuplicatePlan(
      {
        ...SOURCE,
        stops: [SOURCE.stops[0], SOURCE.stops[1], venice],
        transports: [
          t,                                                          // Rome → Florence: after Rome
          { ...t, fromStopId: null, toStopId: "s1" },                 // arrives at Rome, first by sortOrder: head
          { ...t, fromStopId: null, toStopId: "s3" },                 // arrives at Venice: after Florence
          { ...t, anchorStopId: "s3" },                               // explicit anchor kept
        ],
      },
      "x",
      "me",
    );
    expect(plan.transports.map((x) => x.sourceAnchorStopId)).toEqual(["s1", null, "s2", "s3"]);
  });

  it("keeps every copied row's place ID; a missing one copies as null", () => {
    const plan = buildDuplicatePlan({
      ...SOURCE,
      stops: [{ ...SOURCE.stops[0], placeId: "rome-id" }, SOURCE.stops[1]],
      items: [{ ...SOURCE.items[0], placeId: "colosseum-id", businessStatus: "OPERATIONAL", statusCheckedAt: CHECKED }, SOURCE.items[1]],
      transports: [{ ...SOURCE.transports[0], depPlaceId: "termini-id", arrPlaceId: "smn-id" }],
    }, "x", "me");
    expect(plan.stops[0].data.placeId).toBe("rome-id");
    expect(plan.stops[1].data.placeId).toBeNull();
    expect(plan.items[0].data).toMatchObject({ placeId: "colosseum-id", businessStatus: "OPERATIONAL", statusCheckedAt: CHECKED });
    expect(plan.items[1].data).toMatchObject({ placeId: null, businessStatus: null, statusCheckedAt: null });
    expect(plan.transports[0].data).toMatchObject({ depPlaceId: "termini-id", arrPlaceId: "smn-id" });
  });

  it("keeps a Stop's Local travel mode; none copies as null", () => {
    const plan = buildDuplicatePlan({ ...SOURCE, stops: [{ ...SOURCE.stops[0], localTravelMode: "TRANSIT" }, SOURCE.stops[1]] }, "x", "me");
    expect(plan.stops[0].data.localTravelMode).toBe("TRANSIT");
    expect(plan.stops[1].data.localTravelMode).toBeNull();
  });
});
