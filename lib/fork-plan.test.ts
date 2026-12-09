// lib/fork-plan.test.ts
import { it, expect } from "vitest";
import { buildForkPlan } from "./fork-plan";

const CHECKED = new Date("2026-10-01T00:00:00Z");

const source = {
  chapters: [{ id: "c1", name: "Italy", colour: "#f00", startDate: "2026-07-01", endDate: "2026-07-10", sortOrder: 0 }],
  stops: [{ id: "s1", chapterId: "c1", name: "Rome", country: "IT", lat: 1, lng: 2, timezone: "Europe/Rome",
            arriveDate: "2026-07-01", departDate: "2026-07-04", nights: 3, pinned: true, sortOrder: 0,
            chapterSortOrder: 0, notes: "n" }],
  transports: [{ id: "t1", fromStopId: "s1", toStopId: null, mode: "TRAIN", depPlace: "Rome", arrPlace: "Florence",
                 depAt: new Date("2026-07-04T09:00:00Z"), arrAt: new Date("2026-07-04T11:00:00Z"),
                 depLat: null, depLng: null, arrLat: null, arrLng: null, reference: "TR1", notes: null, sortOrder: 0 }],
  accommodations: [{ id: "a1", stopId: "s1", name: "Hotel", address: "Via X", checkIn: "2026-07-01",
                     checkOut: "2026-07-04", confirmation: "ABC", notes: null, lat: null, lng: null }],
  items: [{ id: "i1", stopId: "s1", title: "Colosseum", category: "SIGHTSEEING", date: "2026-07-02",
            startTime: "10:00", endTime: null, lat: null, lng: null, address: null, link: null,
            booking: "BK1", notes: null, sortOrder: 0 }],
  costs: [{ id: "co1", costMinor: 5000, paidMinor: 4000, currency: "EUR", rateToHome: 1.6,
            paidAt: new Date("2026-06-01T00:00:00Z"), ownerType: "ACCOMMODATION", ownerId: "a1",
            label: null, category: null }],
};

it("keeps dates, pinned, accommodation and estimated cost; drops paid/actual", () => {
  const plan = buildForkPlan(source);
  expect(plan.stops[0].data.arriveDate).toBe("2026-07-01");
  expect(plan.stops[0].data.pinned).toBe(true);
  expect(plan.accommodations[0].data.confirmation).toBe("ABC");
  expect(plan.costs[0].data.costMinor).toBe(5000);
  expect(plan.costs[0].data.paidMinor).toBeNull();   // dropped
  expect(plan.costs[0].data.paidAt).toBeNull();         // dropped
  expect(plan.costs[0].data.rateToHome).toBe(1.6);      // kept for conversion
});

it("drops a received Refund from the forked Cost", () => {
  const refunded = { ...source.costs[0], refundMinor: 1000, refundedAt: new Date("2026-06-20T00:00:00Z") };
  const plan = buildForkPlan({ ...source, costs: [refunded] });
  expect(plan.costs[0].data.refundMinor).toBeNull();
  expect(plan.costs[0].data.refundedAt).toBeNull();
});

it("preserves source ids for FK remapping", () => {
  const plan = buildForkPlan(source);
  expect(plan.stops[0].sourceId).toBe("s1");
  expect(plan.stops[0].sourceChapterId).toBe("c1");
  expect(plan.transports[0].sourceFromStopId).toBe("s1");
  expect(plan.accommodations[0].sourceStopId).toBe("s1");
  expect(plan.items[0].sourceStopId).toBe("s1");
  expect(plan.costs[0].sourceOwnerType).toBe("ACCOMMODATION");
  expect(plan.costs[0].sourceOwnerId).toBe("a1");
});

it("carries a cost's Settlement into the variant; a missing one copies as BEFORE", () => {
  const onTrip = buildForkPlan({ ...source, costs: [{ ...source.costs[0], settlement: "ON_TRIP" }] });
  expect(onTrip.costs[0].data.settlement).toBe("ON_TRIP");
  expect(buildForkPlan(source).costs[0].data.settlement).toBe("BEFORE");
});

// Review fix (Task 9): a hidden Item stays hidden when copied into a Fork.
it("carries hiddenFromShares into the variant; a missing one copies as false", () => {
  const hidden = buildForkPlan({ ...source, items: [{ ...source.items[0], hiddenFromShares: true }] });
  expect(hidden.items[0].data.hiddenFromShares).toBe(true);
  expect(buildForkPlan(source).items[0].data.hiddenFromShares).toBe(false);
});

// Task 8 (CONTEXT.md "Item photo"): the source's photoAttachmentId is
// surfaced as sourcePhotoAttachmentId — NEVER inside `data` (the server
// action must mint a new Attachment via copyItemPhoto, not reuse the id).
it("surfaces an Item's photoAttachmentId as sourcePhotoAttachmentId, kept out of data", () => {
  const withPhoto = buildForkPlan({ ...source, items: [{ ...source.items[0], photoAttachmentId: "att-1" }] });
  expect(withPhoto.items[0].sourcePhotoAttachmentId).toBe("att-1");
  expect(withPhoto.items[0].data).not.toHaveProperty("photoAttachmentId");
  expect(buildForkPlan(source).items[0].sourcePhotoAttachmentId).toBeNull();
});

// CONTEXT.md "Surprise" (spec 2026-10-12-tc-12): a Surprise on the source
// Stop/Item carries into the variant with the same three values.
it("carries a Surprise's three columns into the variant", () => {
  const revealedAt = new Date("2026-07-03T00:00:00Z");
  const plan = buildForkPlan({
    ...source,
    stops: [{ ...source.stops[0], surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt }],
    items: [{ ...source.items[0], surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt }],
  });
  expect(plan.stops[0].data).toMatchObject({ surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt });
  expect(plan.items[0].data).toMatchObject({ surprisePlannerId: "cam", surpriseForIds: '["sam"]', surpriseRevealedAt: revealedAt });
});

it("defaults a Surprise's three columns to null when the source lacks them", () => {
  const plan = buildForkPlan(source);
  expect(plan.stops[0].data).toMatchObject({ surprisePlannerId: null, surpriseForIds: null, surpriseRevealedAt: null });
  expect(plan.items[0].data).toMatchObject({ surprisePlannerId: null, surpriseForIds: null, surpriseRevealedAt: null });
});

// Spec 2026-10-04 §D: each copied leg carries the slot it renders in.
it("gives each leg the slot it resolves to in the source's plan order (dates first)", () => {
  const venice = { ...source.stops[0], id: "s2", name: "Venice", arriveDate: "2026-06-25", departDate: "2026-06-28", sortOrder: 1 };
  const t = source.transports[0];
  const plan = buildForkPlan({
    ...source,
    stops: [source.stops[0], venice], // Rome sortOrder 0 but dated after Venice → Venice, Rome
    transports: [
      t,                                                            // leaves Rome → s1
      { ...t, id: "t2", fromStopId: null, toStopId: "s1" },         // arrives at Rome → after Venice
      { ...t, id: "t3", fromStopId: null, toStopId: "s2" },         // arrives at the first Stop → head
      { ...t, id: "t4", fromStopId: "s1", anchorStopId: "s2" },     // explicit anchor kept
    ],
  });
  expect(plan.transports.map((x) => x.sourceAnchorStopId)).toEqual(["s1", "s2", null, "s2"]);
});

// Spec 2026-10-17 R2–R4: a Fork is a faithful copy, so Booking state, book-by,
// Slot time and Opening hours carry into the variant.
it("carries Booking state, book-by, Slot time and Opening hours into the variant", () => {
  const hours = '{"week":{"mon":[]},"seasons":[],"closed":[]}';
  const plan = buildForkPlan({
    ...source,
    transports: [{ ...source.transports[0], bookingState: "TO_BOOK", bookingStateSet: true, bookBy: "2026-06-20" }],
    accommodations: [{ ...source.accommodations[0], bookingState: "NONE", bookingStateSet: true, bookBy: null }],
    items: [{ ...source.items[0], bookingState: "BOOKED", bookingStateSet: false, bookBy: null,
              slotTime: "12:00", arriveByMinutes: 15, refundable: false, openingHours: hours }],
  });
  expect(plan.transports[0].data).toMatchObject({ bookingState: "TO_BOOK", bookingStateSet: true, bookBy: "2026-06-20" });
  expect(plan.accommodations[0].data).toMatchObject({ bookingState: "NONE", bookingStateSet: true, bookBy: null });
  expect(plan.items[0].data).toMatchObject({
    bookingState: "BOOKED", bookingStateSet: false, bookBy: null,
    slotTime: "12:00", arriveByMinutes: 15, refundable: false, openingHours: hours,
  });
});

it("copies the Travel details on a transport", () => {
  const plan = buildForkPlan({ ...source, transports: [{ ...source.transports[0], carrier: "DB", platform: "12" }] });
  expect(plan.transports[0].data).toMatchObject({ carrier: "DB", platform: "12", seat: null, serviceNumber: null });
});

it("copies nothingToAttach on transports, accommodations and items", () => {
  const plan = buildForkPlan({
    ...source,
    transports: [{ ...source.transports[0], nothingToAttach: true }],
    accommodations: [{ ...source.accommodations[0], nothingToAttach: true }],
    items: [{ ...source.items[0], nothingToAttach: true }],
  });
  expect(plan.transports[0].data.nothingToAttach).toBe(true);
  expect(plan.accommodations[0].data.nothingToAttach).toBe(true);
  expect(plan.items[0].data.nothingToAttach).toBe(true);
  const bare = buildForkPlan(source);
  expect(bare.transports[0].data.nothingToAttach).toBe(false);
});

it("a source row without the new columns copies the derived state and nulls", () => {
  const plan = buildForkPlan(source); // every fixture row has a reference
  expect(plan.transports[0].data).toMatchObject({ bookingState: "BOOKED", bookingStateSet: false, bookBy: null });
  expect(plan.accommodations[0].data).toMatchObject({ bookingState: "BOOKED", bookingStateSet: false, bookBy: null });
  expect(plan.items[0].data).toMatchObject({
    bookingState: "BOOKED", bookingStateSet: false, bookBy: null,
    slotTime: null, arriveByMinutes: null, refundable: null, openingHours: null,
  });
  const bare = buildForkPlan({ ...source, transports: [{ ...source.transports[0], reference: null }], items: [{ ...source.items[0], booking: null }] });
  expect(bare.transports[0].data.bookingState).toBe("TO_BOOK");
  expect(bare.items[0].data.bookingState).toBe("NONE");
  // I4: an unchosen drive (a CAR leg) with no reference copies as No booking needed.
  const drive = buildForkPlan({ ...source, transports: [{ ...source.transports[0], mode: "CAR", reference: null, bookingState: "TO_BOOK", bookingStateSet: false }] });
  expect(drive.transports[0].data).toMatchObject({ bookingState: "NONE", bookingStateSet: false });
});

// Spec 2026-10-17 R6: a Fork is a faithful copy, so the Try list carries into
// the variant as it stands — ticks included.
it("carries the Try list, ticks and all, into the variant; none copies as null", () => {
  const list = JSON.stringify([{ id: "aaaa1111", text: "Drei im Weggla", tried: true }, { id: "bbbb2222", text: "Lebkuchen", tried: false }]);
  expect(buildForkPlan({ ...source, items: [{ ...source.items[0], tryList: list }] }).items[0].data.tryList).toBe(list);
  expect(buildForkPlan(source).items[0].data.tryList).toBeNull();
});

it("carries every row's place ID into the variant; a missing one copies as null", () => {
  const plan = buildForkPlan({
    ...source,
    stops: [{ ...source.stops[0], placeId: "rome-id" }],
    transports: [{ ...source.transports[0], depPlaceId: "termini-id", arrPlaceId: "smn-id" }],
    accommodations: [{ ...source.accommodations[0], placeId: "hotel-id" }],
    items: [{ ...source.items[0], placeId: "colosseum-id", businessStatus: "OPERATIONAL", statusCheckedAt: CHECKED }],
  });
  expect(plan.stops[0].data.placeId).toBe("rome-id");
  expect(plan.transports[0].data).toMatchObject({ depPlaceId: "termini-id", arrPlaceId: "smn-id" });
  expect(plan.accommodations[0].data.placeId).toBe("hotel-id");
  expect(plan.items[0].data).toMatchObject({ placeId: "colosseum-id", businessStatus: "OPERATIONAL", statusCheckedAt: CHECKED });
  const bare = buildForkPlan(source);
  expect(bare.stops[0].data.placeId).toBeNull();
  expect(bare.items[0].data).toMatchObject({ placeId: null, businessStatus: null, statusCheckedAt: null });
});

it("carries a Stop's countryCode and region into the variant; none copies as null", () => {
  const plan = buildForkPlan({ ...source, stops: [{ ...source.stops[0], countryCode: "de", region: "Bavaria" }] });
  expect(plan.stops[0].data).toMatchObject({ countryCode: "de", region: "Bavaria" });
  expect(buildForkPlan(source).stops[0].data).toMatchObject({ countryCode: null, region: null });
});

it("carries each Transport end's country and region into the variant; none copies as null", () => {
  const plan = buildForkPlan({ ...source, transports: [{ ...source.transports[0], depCountryCode: "de", depRegion: "Bavaria", arrCountryCode: "it", arrRegion: "Tuscany" }] });
  expect(plan.transports[0].data).toMatchObject({ depCountryCode: "de", depRegion: "Bavaria", arrCountryCode: "it", arrRegion: "Tuscany" });
  expect(buildForkPlan(source).transports[0].data).toMatchObject({ depCountryCode: null, depRegion: null, arrCountryCode: null, arrRegion: null });
});

it("carries a place end's own zone into the variant; none copies as null", () => {
  const plan = buildForkPlan({ ...source, transports: [{ ...source.transports[0], arrTimezone: "Asia/Bangkok" }] });
  expect(plan.transports[0].data).toMatchObject({ depTimezone: null, arrTimezone: "Asia/Bangkok" });
  expect(buildForkPlan(source).transports[0].data).toMatchObject({ depTimezone: null, arrTimezone: null });
});

it("carries a Stop's Local travel mode into the variant; none copies as null", () => {
  const plan = buildForkPlan({ ...source, stops: [{ ...source.stops[0], localTravelMode: "DRIVE" }] });
  expect(plan.stops[0].data.localTravelMode).toBe("DRIVE");
  expect(buildForkPlan(source).stops[0].data.localTravelMode).toBeNull();
});

it("a What-if plan's Cost carries no paid currency", () => {
  const paidInAud = { ...source, costs: [{ ...source.costs[0], currency: "EUR", paidMinor: 90512, paidCurrency: "AUD" }] };
  const plan = buildForkPlan(paidInAud);
  expect(plan.costs[0].data.paidCurrency).toBeNull();
  expect(plan.costs[0].data.paidMinor).toBeNull();
});

it("carries Skipped into the variant; a missing one copies as false", () => {
  const skipped = buildForkPlan({ ...source, items: [{ ...source.items[0], skipped: true }] });
  expect(skipped.items[0].data.skipped).toBe(true);
  expect(buildForkPlan(source).items[0].data.skipped).toBe(false);
});
