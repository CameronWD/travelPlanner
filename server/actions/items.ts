"use server";

import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTripAccess, requirePlanAccess, requireRowAccess } from "@/lib/guards";
import { itemSchema, type ItemInput } from "@/lib/validations/item";
import { resolveOwningStop, type ItineraryStop } from "@/lib/itinerary";
import { locateVenue } from "@/lib/geocode";
import { pickedPlace, placeForSave, pointOf } from "@/lib/place-save";
import type { LatLng } from "@/lib/geo";
import { recordPlanActivity, recordUpdate } from "@/lib/activity-guard";
import { requireOutsideSurprise, type SurpriseRoot } from "@/lib/surprise-guard";
import { stampForMoveInto, stampSurpriseActivity, withSurpriseStamp } from "@/lib/surprise-stamp";
import { entityLabel } from "@/lib/activity";
import { planScope, REAL_PLAN, type PlanId } from "@/lib/plan-scope";
import { todayISOInZone } from "@/lib/tz";
import { tripTodayISO } from "@/lib/trip-today";
import { resolveRateForTrip, persistRate } from "@/lib/money/fx";
import { getUserGlobe } from "@/lib/globe";
import { markerToWishlistItemData } from "@/lib/marker-to-item";
import { type ActionResult, validationResult, formFail } from "@/lib/action-result";
import { applyPatch, type Patch } from "@/lib/patch";
import { completeInlineCost, OWNED_COST_SELECT } from "@/lib/money/cost-patch";
import { paidCurrencyProblem, storedPaidCurrency } from "@/lib/money/paid-currency";
import { cleanupTargetSideDataTx } from "@/server/actions/target-cleanup";
import { deleteOwnedCostsTx, deleteRefundsProblemTx } from "@/server/actions/owned-costs";
import type { DeleteRefundAnswer } from "@/lib/money/delete-refund";
import { copyItemPhoto } from "@/lib/item-photo-copy";
import { setSurprise, revealSurprise } from "@/server/actions/surprise";
import { validateSurpriseFor } from "@/lib/surprise";
import { revalidateTrip } from "@/lib/revalidate";
import { isoDate, hhmm } from "@/lib/validations/primitives";
import { ARRIVE_BY_NEEDS_SLOT_MESSAGE, arriveByMinutesSchema, slotTimeSchema } from "@/lib/validations/planning";
import { resolveBookingWrite, defaultBookingFields, copiedBookingFields } from "@/lib/booking-state-patch";
import { startFromSlot } from "@/lib/slot-time";
import { openingHoursSchema, parseOpeningHours, serializeOpeningHours } from "@/lib/validations/opening-hours";
import type { OpeningHours } from "@/lib/opening-hours";
import { itemFamilyRecipients, itemFamilyRecipientsForSave, writeItemFamily, type ItemFamilyData } from "@/lib/item-family";
import { applyTryListInput, withEntryTried, type TryEntryInput } from "@/lib/try-list";
import { parseTryList, serializeTryList, tryListInputSchema } from "@/lib/validations/try-list";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type ItemActionResult = ActionResult;

/**
 * updateItem's "Surprise for…" (CONTEXT.md Surprise), applied after the Item is written
 * (createItem checks first and applies its own):
 * ticked names set (or change) the Surprise; clearing every box on a live one reveals it.
 * Only the planner may do either. setSurprise/revealSurprise refuse anyone else, and
 * that refusal is reported on the field.
 */
async function applySurpriseFor(
  itemId: string,
  forIds: string[] | undefined,
  existing: { surprisePlannerId?: string | null; surpriseRevealedAt?: Date | null } | null,
): Promise<ItemActionResult> {
  if (forIds === undefined) return { success: true };
  let result: ActionResult;
  if (forIds.length > 0) result = await setSurprise({ kind: "ITEM", id: itemId, forIds });
  else if (existing?.surprisePlannerId && !existing.surpriseRevealedAt) result = await revealSurprise({ kind: "ITEM", id: itemId });
  else return { success: true };
  if (result.success) return { success: true };
  const message = Object.values(result.errors).flat()[0] ?? "Couldn't change who this is a surprise for.";
  return { success: false, errors: { surpriseForIds: [message] } };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Thin adapter over `requireRowAccess("item", id)` (lib/guards.ts): loads the
 * Item (id, tripId, forkId, stopId, date, photoAttachmentId — `ROW_SELECT.item`),
 * checks trip access and the live Surprise it is inside, and throws
 * notFound() otherwise.
 */
async function requireItemAccess(itemId: string) {
  const { row, user, surpriseOf } = await requireRowAccess("item", itemId);
  return { ...row, viewerId: user.id, surpriseOf };
}

/**
 * Load the scheduled Stops of one plan, shaped for `resolveOwningStop`
 * (ADR 0049 rule 4). Every call site that moves or places an Item onto a
 * date needs this: `stopForDate` alone resolves a Changeover day — one two
 * consecutive Stops both claim — to the arriving Stop, which would silently
 * move an Item's Cost from one Stop's Budget line to the next every time
 * something landed on that shared day. `resolveOwningStop` avoids that by
 * preferring an existing owner that still covers the date, but it needs the
 * full plan-scoped Stop list to check coverage against.
 *
 * `forkId` is a parameter rather than closed over so each call site scopes
 * to its own plan — a Fork placement validates against Fork Stops, a
 * real-plan move against real-plan Stops (`lib/plan-scope.ts`).
 */
async function loadPlanStopsForOwnership(
  tripId: string,
  forkId: string | null,
): Promise<ItineraryStop[]> {
  const rows = await db.stop.findMany({
    // Only scheduled stops can cover a calendar day.
    where: { tripId, ...planScope(forkId), arriveDate: { not: null } },
    select: { id: true, name: true, timezone: true, arriveDate: true, departDate: true, sortOrder: true },
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name ?? "",
    timezone: s.timezone ?? "UTC",
    arriveDate: s.arriveDate!,
    departDate: s.departDate!,
    sortOrder: s.sortOrder,
  }));
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Create a new item.
 *
 * - Validates input via itemSchema.
 * - If stopId is provided, verifies it belongs to the trip.
 * - sortOrder = max existing sortOrder in the trip + 1.
 */
export async function createItem(
  tripId: string,
  input: ItemInput,
  forkId?: PlanId,
): Promise<ActionResult<{ id: string }>> {
  const { user, plan } = await requirePlanAccess(tripId, forkId);

  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  const data = parsed.data;
  // CONTEXT.md "Booking state": stored as the effective state (a reference implies Booked).
  const booking = resolveBookingWrite("ITEM", null, { bookingState: data.bookingState, bookBy: data.bookBy }, data.booking);
  if ("success" in booking) return booking;

  // Validate stopId belongs to this trip and the same plan
  let stopTimezone: string | null = null;
  let near: LatLng | undefined;
  if (data.stopId) {
    const stop = await db.stop.findUnique({
      where: { id: data.stopId },
      select: { id: true, tripId: true, forkId: true, timezone: true, lat: true, lng: true },
    });
    if (!stop || stop.tripId !== tripId || stop.forkId !== plan) {
      return {
        success: false,
        errors: { stopId: ["Stop does not belong to this trip"] },
      };
    }
    await requireOutsideSurprise(user.id, { stopId: data.stopId });
    stopTimezone = stop.timezone ?? null;
    near = pointOf(stop);
  }

  // "Surprise for…" (CONTEXT.md Surprise) is checked before the write, so a
  // refusal creates nothing and saving again cannot make a duplicate.
  const surpriseForIds = data.surpriseForIds?.length ? [...new Set(data.surpriseForIds)] : null;
  if (surpriseForIds) {
    const memberIds = (await db.tripMember.findMany({ where: { tripId }, select: { userId: true } })).map((m) => m.userId);
    const refused = validateSurpriseFor({
      forIds: surpriseForIds,
      plannerId: user.id,
      memberIds,
      over: { endDate: data.date ?? null, timezone: stopTimezone },
      now: new Date(),
      wishlistIdea: !data.stopId && !data.date,
    });
    if (refused) return { success: false, errors: { surpriseForIds: [Object.values(refused).flat()[0]!] } };
  }

  const hasInlineCost = data.costMinor !== undefined && Boolean(data.currency);
  const trip = hasInlineCost ? await db.trip.findUnique({ where: { id: tripId }, select: { homeCurrency: true } }) : null;
  const paidCurrency = hasInlineCost && data.paidMinor != null ? storedPaidCurrency(data.paidCurrency, data.currency!) : null;
  const paidCurrencyBreak = trip && paidCurrencyProblem(paidCurrency, { currency: data.currency!, storedPaidCurrency: null }, trip.homeCurrency);
  if (paidCurrencyBreak) return { success: false, errors: { paidCurrency: [paidCurrencyBreak] } };

  // Sort order: max + 1 within the target plan
  const maxItem = await db.item.findFirst({
    where: { tripId, ...planScope(plan) },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const sortOrder = (maxItem?.sortOrder ?? -1) + 1;

  const { place, source } = await placeForSave({
    text: data.address ?? null,
    pick: pickedPlace(data),
    lookUp: (address) => locateVenue(data.title, address, { near }),
  });

  const end = await placeForSave({
    text: data.endAddress ?? null,
    pick: pickedPlace({ placeId: data.endPlaceId, lat: data.endLat, lng: data.endLng }),
    lookUp: (address) => locateVenue("", address, { near }),
  });

  const created = await db.item.create({
    data: {
      tripId,
      forkId: plan,
      stopId: data.stopId ?? null,
      title: data.title,
      category: data.category,
      date: data.date ?? null,
      startTime: data.startTime ?? null, // itemSchema already defaulted it from the slot (R3)
      endTime: data.endTime ?? null,
      address: data.address ?? null,
      endAddress: data.endAddress || null,
      endLat: end.place.lat,
      endLng: end.place.lng,
      endPlaceId: end.place.placeId,
      link: data.link ?? null,
      booking: data.booking ?? null,
      notes: data.notes ?? null,
      lat: place.lat,
      lng: place.lng,
      countryCode: place.countryCode,
      placeId: place.placeId,
      businessStatus: source === "pick" ? (data.businessStatus ?? null) : null,
      statusCheckedAt: source === "pick" && data.businessStatus ? new Date() : null,
      sortOrder,
      hiddenFromShares: data.hiddenFromShares ?? false,
      // CONTEXT.md "Slot time" (R3): the ticket's fact; start (above) defaults from it in itemSchema.
      slotTime: data.slotTime ?? null,
      arriveByMinutes: data.arriveByMinutes ?? null,
      refundable: data.refundable ?? null,
      // CONTEXT.md "Opening hours" (R4): a create has no family yet, so nothing is shared.
      openingHours: serializeOpeningHours(data.openingHours),
      // CONTEXT.md "Try list" (R6): a create has no family yet; every entry gets a fresh id.
      tryList: serializeTryList(applyTryListInput(null, data.tryList ?? [])),
      ...booking,
    },
  });

  // If an inline cost was supplied, create a single item-owned Cost.
  // Resolve the FX rate BEFORE opening a transaction (network must not hold a
  // DB transaction open — ADR 0007).
  if (data.costMinor !== undefined && data.currency) {
    if (trip) {
      const resolved = await resolveRateForTrip(tripId, data.currency, trip.homeCurrency, { db });
      await db.$transaction(async (tx) => {
        if (resolved.persist) {
          await persistRate(tx, tripId, resolved.persist);
        }
        await (tx as typeof db).cost.create({
          data: {
            tripId,
            forkId: plan,
            ownerType: "ITEM",
            ownerId: created.id,
            costMinor: data.costMinor!,
            paidMinor: data.paidMinor ?? null,
            ...(paidCurrency != null && { paidCurrency }),
            currency: data.currency!,
            rateToHome: resolved.rate,
            paidAt: data.paidAt ? new Date(data.paidAt) : null,
            label: null,
            category: null,
            settlement: data.settlement ?? "BEFORE",
          },
        });
      });
    }
  }

  await recordPlanActivity(plan, { tripId, verb: "CREATED", entityType: "ITEM", entityId: created.id, entityLabel: entityLabel("ITEM", created) });
  revalidateTrip(tripId, "plan", "money");
  if (surpriseForIds) {
    // Checked above, so a refusal here is a race (say, a Traveller left meanwhile).
    // The Item is saved, so the form must close: report it to the log, not the Traveller.
    const surprised = await setSurprise({ kind: "ITEM", id: created.id, forIds: surpriseForIds });
    if (!surprised.success) console.error("createItem: setSurprise refused after the Item was created", created.id, surprised.errors);
  }
  return { success: true, id: created.id };
}

/**
 * Seed a Trip's Wishlist from a Globe Marker (ADR 0025).
 *
 * - Verifies the caller has access to the trip AND that the Marker lives on the
 *   caller's own Globe (a user is in at most one).
 * - Idempotent: if an unscheduled wishlist Item in this trip already points at
 *   this Marker, returns success without creating a duplicate.
 * - Otherwise copies the Marker into a new wishlist idea (forkId/stopId/date all
 *   null), records provenance via sourceMarkerId, and logs the same activity as
 *   a manual wishlist add.
 */
export async function addMarkerToWishlist(
  markerId: string,
  tripId: string,
): Promise<ActionResult<{ id: string }>> {
  const { user } = await requireTripAccess(tripId);

  const globe = await getUserGlobe(user.id);
  if (!globe) {
    return { success: false, errors: { marker: ["You are not part of a Globe."] } };
  }

  const marker = await db.marker.findUnique({
    where: { id: markerId },
    select: {
      id: true, globeId: true, title: true, category: true, note: true, link: true,
      timing: true, lat: true, lng: true, city: true, country: true, countryCode: true, placeId: true,
    },
  });
  if (!marker || marker.globeId !== globe.id) {
    return { success: false, errors: { marker: ["Marker not found on your Globe."] } };
  }

  // Idempotency: already pulled into this trip's wishlist?
  const existing = await db.item.findFirst({
    where: { tripId, ...REAL_PLAN, stopId: null, date: null, sourceMarkerId: markerId },
    select: { id: true },
  });
  if (existing) return { success: true, id: existing.id };

  const maxItem = await db.item.findFirst({
    where: { tripId, ...planScope(null) },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const sortOrder = (maxItem?.sortOrder ?? -1) + 1;

  const seed = markerToWishlistItemData(marker);
  const created = await db.item.create({
    data: {
      tripId,
      forkId: null,
      stopId: null,
      date: null,
      sourceMarkerId: markerId,
      title: seed.title,
      category: seed.category,
      lat: seed.lat,
      lng: seed.lng,
      countryCode: seed.countryCode,
      placeId: seed.placeId,
      address: seed.address,
      link: seed.link,
      notes: seed.notes,
      sortOrder,
      ...defaultBookingFields("ITEM"),
    },
  });

  await recordPlanActivity(null, {
    tripId,
    verb: "CREATED",
    entityType: "ITEM",
    entityId: created.id,
    entityLabel: entityLabel("ITEM", created),
  });
  revalidateTrip(tripId, "plan");
  return { success: true, id: created.id };
}

/**
 * Update an Item (PATCH, ADR 0075): merges onto the held row —
 * `hiddenFromShares` included, so a patch that only touches `notes` no
 * longer un-hides it. `surpriseForIds` keeps "omitted = leave the Surprise
 * alone". An inline Cost completes from its single owned Cost.
 *
 * - Access-checked via requireItemAccess → requireTripAccess.
 * - If stopId changed, validates it still belongs to the same trip.
 * - Slot time (R3): an empty start on a dated Item with a slot defaults to
 *   slot − arrive-by (startFromSlot, in itemSchema's transform); an existing
 *   start is never moved.
 */
export async function updateItem(
  itemId: string,
  patch: Patch<ItemInput>,
): Promise<ItemActionResult> {
  const item = await requireItemAccess(itemId);
  const before = await db.item.findUnique({ where: { id: itemId } });
  if (!before) notFound();

  const touchesCost = patch.costMinor != null || patch.currency != null;
  const owned = touchesCost
    ? await db.cost.findMany({ where: { ownerType: "ITEM", ownerId: itemId }, select: OWNED_COST_SELECT })
    : [];
  const trip = touchesCost ? await db.trip.findUnique({ where: { id: item.tripId }, select: { homeCurrency: true } }) : null;
  const inlineCost = completeInlineCost(patch, owned, trip?.homeCurrency ?? null);
  if (inlineCost && "success" in inlineCost) return inlineCost;

  // The current values omit the place (placeId, lat/lng, countryCode,
  // businessStatus): only a pick in the patch carries one; else the row's is
  // kept or the address is looked up below.
  const parsed = itemSchema.safeParse({
    ...applyPatch<ItemInput>(
      {
        title: before.title, category: before.category as ItemInput["category"], stopId: before.stopId, date: before.date,
        startTime: before.startTime, endTime: before.endTime, address: before.address, endAddress: before.endAddress, link: before.link,
        booking: before.booking, notes: before.notes, hiddenFromShares: before.hiddenFromShares,
        slotTime: before.slotTime, arriveByMinutes: before.arriveByMinutes, refundable: before.refundable,
        openingHours: parseOpeningHours(before.openingHours),
      },
      patch,
    ),
    // Only the completed inline Cost says what paid currency to store; the raw patch value is not normalised.
    paidCurrency: undefined,
    ...inlineCost,
  });
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  const data = parsed.data;
  const paidCurrencyBreak = trip && paidCurrencyProblem(
    data.paidCurrency ?? null,
    { currency: data.currency!, storedPaidCurrency: owned[0]?.paidCurrency ?? null },
    trip.homeCurrency,
  );
  if (paidCurrencyBreak) return { success: false, errors: { paidCurrency: [paidCurrencyBreak] } };
  // The current values above carry no booking fields, so the patch's own
  // reach the schema (validated) and are merged here (lib/booking-state-patch.ts).
  const booking = resolveBookingWrite(
    "ITEM",
    before,
    { bookingState: patch.bookingState, bookBy: patch.bookBy },
    data.booking,
  );
  if ("success" in booking) return booking;

  // Validate stopId belongs to this trip and to the item's own plan.
  let near: LatLng | undefined;
  let stopSurprise: SurpriseRoot | null = null;
  if (data.stopId) {
    const stop = await db.stop.findUnique({
      where: { id: data.stopId },
      select: { id: true, tripId: true, forkId: true, lat: true, lng: true },
    });
    if (!stop || stop.tripId !== item.tripId || stop.forkId !== item.forkId) {
      return {
        success: false,
        errors: { stopId: ["Stop does not belong to this trip"] },
      };
    }
    stopSurprise = await requireOutsideSurprise(item.viewerId, { stopId: data.stopId });
    near = pointOf(stop);
  }

  const { place, source } = await placeForSave({
    text: data.address ?? null,
    pick: pickedPlace(data),
    before: {
      text: before.address,
      place: { lat: before.lat, lng: before.lng, countryCode: before.countryCode, region: null, placeId: before.placeId },
    },
    lookUp: (address) => locateVenue(data.title, address, { near }),
  });
  const end = await placeForSave({
    text: data.endAddress ?? null,
    pick: pickedPlace({ placeId: data.endPlaceId, lat: data.endLat, lng: data.endLng }),
    before: {
      text: before.endAddress,
      place: { lat: before.endLat, lng: before.endLng, countryCode: null, region: null, placeId: before.endPlaceId },
    },
    lookUp: (address) => locateVenue("", address, { near }),
  });
  const businessStatus =
    source === "pick" ? (data.businessStatus ?? null) : source === "kept" ? before.businessStatus : null;
  const statusCheckedAt =
    source === "pick" ? (data.businessStatus ? new Date() : null) : source === "kept" ? before.statusCheckedAt : null;

  // The Item family's shared columns (lib/item-family.ts: CONTEXT.md "Opening
  // hours", "Try list"), only for the columns the patch actually names, so a
  // patch that doesn't touch them never re-serialises `before`'s value (which
  // may not even parse — fix round 1) back onto the row, and never re-touches
  // the family. The hours are known now; the Try list is merged inside the
  // transaction below, onto the list as it is under the family's row lock.
  // itemFamilyRecipientsForSave never crosses a Surprise (ADR 0072), not
  // even one this same save sets.
  const familyData: ItemFamilyData = {};
  if (patch.openingHours !== undefined) familyData.openingHours = serializeOpeningHours(data.openingHours);
  const sharesWithFamily = Object.keys(familyData).length > 0 || patch.tryList !== undefined;
  // Lines written while it sat outside the Surprise (about it, its files, Notes, Costs, Reminders) would still name it.
  const moveStamp = (data.stopId ?? null) !== before.stopId ? await stampForMoveInto("ITEM", item, stopSurprise) : null;

  const itemData = {
    stopId: data.stopId ?? null,
    title: data.title,
    category: data.category,
    date: data.date ?? null,
    startTime: data.startTime ?? null, // itemSchema already defaulted it from the slot (R3)
    endTime: data.endTime ?? null,
    address: data.address ?? null,
    endAddress: data.endAddress || null,
    endLat: end.place.lat,
    endLng: end.place.lng,
    endPlaceId: end.place.placeId,
    link: data.link ?? null,
    booking: data.booking ?? null,
    notes: data.notes ?? null,
    lat: place.lat,
    lng: place.lng,
    countryCode: place.countryCode,
    placeId: place.placeId,
    businessStatus,
    statusCheckedAt,
    hiddenFromShares: data.hiddenFromShares ?? false,
    // CONTEXT.md "Slot time" (R3): the ticket's fact; start (above) defaults from it in itemSchema.
    slotTime: data.slotTime ?? null,
    arriveByMinutes: data.arriveByMinutes ?? null,
    refundable: data.refundable ?? null,
    ...booking,
    ...((data.date ?? null) !== before.date && { skipped: false }),
  };

  // The Item row's update is recorded as soon as it lands; the inline Cost
  // write below is a separate row and records nothing of its own here.
  //
  // Fix round 2: `recordActivity` writes through the global `db`, not `tx`
  // (lib/activity-record.ts), so it must never run from inside a
  // transaction whose other write could still roll back — that would leave
  // a phantom UPDATED entry for a family write that never actually landed
  // (lib/activity-guard.ts: "Activity is recorded only after the update
  // succeeds"). So only the path that names a family column opens a
  // transaction (for its own row write plus the family's, atomically, per
  // fix round 1), and records the Activity itself, with `recordUpdate`,
  // only once that transaction has committed — exactly as `setOpeningHours`
  // already does. The plain path (patch names no family column) opens one
  // only to stamp a move into a Surprise (withSurpriseStamp) and records the
  // same way after it: Fork silence and the before/after comparison are
  // `recordUpdate`'s, shared by both.
  //
  // The family path reads the family on `tx` and locks every row of it in id
  // order first (lockItemFamily), so it never interleaves with a tick or
  // another family write. A Try list in the patch is merged onto the list
  // read under that lock, so a tick made since the dialog opened is kept (the
  // dialog never sends `tried`), and the Activity compares against that list.
  if (sharesWithFamily) {
    const { after, lockedTryList } = await db.$transaction(async (tx) => {
      // A save that also makes the Item a Surprise, or moves it into a live
      // Surprise's Stop, reaches only this row (I1): its Surprise lands after.
      const recipients = await itemFamilyRecipientsForSave(before, { surpriseForIds: data.surpriseForIds, stopId: data.stopId }, tx);
      const locked = (await lockItemFamily(tx, itemId, recipients)).get(itemId) ?? null;
      // Only the family columns the patch named (fix round 1): `tryList` is
      // set only when the patch names it, so writeItemFamily's key count
      // never sees an undefined-valued key.
      const shared: ItemFamilyData = { ...familyData };
      if (patch.tryList !== undefined) {
        shared.tryList = serializeTryList(applyTryListInput(parseTryList(locked), data.tryList ?? []));
      }
      const updated = await tx.item.update({ where: { id: itemId }, data: { ...itemData, ...shared } });
      await writeItemFamily(tx, recipients, shared);
      if (moveStamp) await stampSurpriseActivity(moveStamp, tx);
      return { after: updated, lockedTryList: locked };
    });
    const beforeForActivity = patch.tryList !== undefined ? { ...before, tryList: lockedTryList } : before;
    await recordUpdate("ITEM", { tripId: item.tripId, plan: item.forkId ?? null, entityId: itemId, before: beforeForActivity, after });
  } else {
    const after = await withSurpriseStamp(moveStamp, (c) => c.item.update({ where: { id: itemId }, data: itemData }));
    await recordUpdate("ITEM", { tripId: item.tripId, plan: item.forkId ?? null, entityId: itemId, before, after });
  }

  // Inline cost management (mirrors transport cost logic):
  // 0 existing costs + amount provided → create
  // 1 existing cost + amount provided → update it
  // >1 existing costs → refused above (completeInlineCost); CostEditor is authoritative
  // No amount provided → skip
  if (data.costMinor !== undefined && data.currency) {
    // Loaded above whenever the patch touches the Cost — the only way
    // costMinor/currency reach `data`.
    const existingCosts = owned;

    if (existingCosts.length <= 1) {
      if (trip) {
        const resolved = await resolveRateForTrip(item.tripId, data.currency, trip.homeCurrency, { db });
        await db.$transaction(async (tx) => {
          if (resolved.persist) {
            await persistRate(tx, item.tripId, resolved.persist);
          }
          if (existingCosts.length === 0) {
            await (tx as typeof db).cost.create({
              data: {
                tripId: item.tripId,
                forkId: item.forkId ?? null,
                ownerType: "ITEM",
                ownerId: itemId,
                costMinor: data.costMinor!,
                paidMinor: data.paidMinor ?? null,
                ...(data.paidCurrency != null && { paidCurrency: data.paidCurrency }),
                currency: data.currency!,
                rateToHome: resolved.rate,
                paidAt: data.paidAt ? new Date(data.paidAt) : null,
                label: null,
                category: null,
                settlement: data.settlement ?? "BEFORE",
              },
            });
          } else {
            // exactly 1 existing cost. paidMinor is included only when the
            // caller actually provided a value — un-ticking Paid sends
            // paidMinor: undefined (never null) so the paid amount survives
            // as history (CONTEXT.md "Paid"); omitting the key here leaves
            // Prisma's existing value untouched instead of nulling it out.
            await (tx as typeof db).cost.update({
              where: { id: existingCosts[0].id },
              data: {
                costMinor: data.costMinor!,
                currency: data.currency!,
                rateToHome: resolved.rate,
                paidAt: data.paidAt ? new Date(data.paidAt) : null,
                ...(data.paidMinor !== undefined && { paidMinor: data.paidMinor }),
                ...(data.paidCurrency !== undefined && { paidCurrency: data.paidCurrency }),
                ...(data.settlement !== undefined && { settlement: data.settlement }),
              },
            });
          }
        });
      }
    }
    // >1 costs: do nothing — CostEditor is authoritative
  }

  revalidateTrip(item.tripId, "plan", "money");
  return applySurpriseFor(itemId, data.surpriseForIds, before);
}

/**
 * Set (or, with null, clear) a thing's opening hours (CONTEXT.md "Opening
 * hours"), for it and every Item sharing its place: the Wishlist idea and
 * each copy placed from it, in any Plan — except across a Surprise boundary
 * (lib/item-family.ts). Writes only the hours. Unlike a full `updateItem`, it
 * never re-geocodes the address. The MCP tool `set_opening_hours` calls this.
 *
 * The edited row's own write is audited (it gets the Activity entry); the
 * updateMany that shares the value with the rest of the family is silent.
 * Both writes happen in one transaction, so the family can never be left
 * half-updated.
 */
export async function setOpeningHours(itemId: string, hours: OpeningHours | null): Promise<ItemActionResult> {
  const item = await requireItemAccess(itemId);
  const parsed = z.object({ openingHours: openingHoursSchema.nullable() }).safeParse({ openingHours: hours });
  if (!parsed.success) return validationResult(parsed.error);
  const before = await db.item.findUnique({ where: { id: itemId } });
  if (!before) notFound();
  const next = parsed.data.openingHours;
  const stored = serializeOpeningHours(next);

  const after = await db.$transaction(async (tx) => {
    // Locked like every family write, so it never deadlocks with a Try list tick.
    const recipients = await itemFamilyRecipients(before, tx);
    await lockItemFamily(tx, itemId, recipients);
    const updated = await tx.item.update({ where: { id: itemId }, data: { openingHours: stored } });
    await writeItemFamily(tx, recipients, { openingHours: stored });
    return updated;
  });
  await recordUpdate("ITEM", { tripId: item.tripId, plan: item.forkId ?? null, entityId: itemId, before, after });

  revalidateTrip(item.tripId, "plan");
  return { success: true };
}

/**
 * Replace a thing's Try list (CONTEXT.md "Try list"); null or [] clears it.
 * An entry's id keeps it and its tick unless `tried` is given
 * (applyTryListInput). Writes only the list, for the thing and every Item
 * sharing its place (never across a Surprise), under the family's row lock.
 * It never re-geocodes, unlike a full updateItem. One UPDATED line on the
 * edited Item, recorded after commit; a change that only moves ticks reads as
 * no change (lib/activity.ts). The MCP tool `set_try_list` calls this.
 */
export async function setTryList(itemId: string, entries: TryEntryInput[] | null): Promise<ItemActionResult> {
  const item = await requireItemAccess(itemId);
  const parsed = z.object({ tryList: tryListInputSchema.nullable() }).safeParse({ tryList: entries });
  if (!parsed.success) return validationResult(parsed.error);
  const held = await db.item.findUnique({ where: { id: itemId } });
  if (!held) notFound();

  const { before, after } = await db.$transaction(async (tx) => {
    const recipients = await itemFamilyRecipients(held, tx);
    const locked = (await lockItemFamily(tx, itemId, recipients)).get(itemId) ?? null;
    const stored = serializeTryList(applyTryListInput(parseTryList(locked), parsed.data.tryList ?? []));
    const updated = await tx.item.update({ where: { id: itemId }, data: { tryList: stored } });
    await writeItemFamily(tx, recipients, { tryList: stored });
    return { before: { ...held, tryList: locked }, after: updated };
  });
  await recordUpdate("ITEM", { tripId: item.tripId, plan: item.forkId ?? null, entityId: itemId, before, after });

  revalidateTrip(item.tripId, "plan");
  return { success: true };
}

/**
 * Tick (or untick) one entry of a thing's Try list (CONTEXT.md "Try list"),
 * by its id: anyone on the Trip who can see the Item may. A read-modify-write
 * under the family's row lock (lockItemFamily), so two Travellers ticking at
 * once never lose a tick, and it reaches the Wishlist idea and every copy
 * placed from it (never across a Surprise). Not Activity: like Packing ticks
 * (ADR 0012 amendment 2026-10-11) it is bookkeeping done as you go, and the
 * tick itself is what the partner sees. A tick to the state the entry already
 * has (a double tap) succeeds with no write. The MCP tool `tick_try_entry`
 * and the Day/Today checkboxes call this.
 */
export async function tickTryEntry(itemId: string, entryId: string, tried: boolean): Promise<ItemActionResult> {
  const item = await requireItemAccess(itemId);
  const held = await db.item.findUnique({ where: { id: itemId }, select: { id: true, tripId: true, sourceItemId: true } });
  if (!held) notFound();

  const outcome = await db.$transaction(async (tx) => {
    const recipients = await itemFamilyRecipients(held, tx);
    const locked = await lockItemFamily(tx, itemId, recipients);
    const entry = parseTryList(locked.get(itemId) ?? null)?.find((e) => e.id === entryId);
    if (!entry) return "gone" as const;
    if (entry.tried === tried) return "unchanged" as const;
    // Each row is ticked on its own list (I2): a revealed copy whose list has
    // diverged keeps its other entries, and a row without this entry is left
    // alone. Rows that land on the same list share one write.
    const writes = new Map<string, string[]>();
    for (const id of [itemId, ...recipients]) {
      const list = parseTryList(locked.get(id) ?? null);
      if (!list?.some((e) => e.id === entryId && e.tried !== tried)) continue;
      const stored = serializeTryList(withEntryTried(list, entryId, tried));
      if (id === itemId) await tx.item.update({ where: { id }, data: { tryList: stored } });
      else if (stored !== null) writes.set(stored, [...(writes.get(stored) ?? []), id]);
    }
    for (const [stored, ids] of writes) await writeItemFamily(tx, ids, { tryList: stored });
    return "ticked" as const;
  });

  // Every outcome refreshes the plan (I3): a tick that bounced back ("unchanged"
  // after a partner's tick, or "gone") reconciles a stale page.
  revalidateTrip(item.tripId, "plan");
  if (outcome === "gone") return { success: false, errors: { tryList: ["That one is no longer on the list."] } };
  return { success: true };
}

/**
 * CONTEXT.md "Opening hours", "Try list": lock every row of the Item family
 * (the edited row and its recipients) in id order, as stop-flow.ts locks a
 * plan's Stops (ADR 0007), and return every locked row's stored Try list, by id. Every family write takes
 * it first, so two writers on any rows of one family run one after the other
 * (neither loses the other's tick) and, taking the rows in one order, never
 * deadlock. Raw SQL because Prisma can't express SELECT … FOR UPDATE.
 */
async function lockItemFamily(tx: Prisma.TransactionClient, itemId: string, recipients: readonly string[]): Promise<Map<string, string | null>> {
  const rows = await tx.$queryRaw<{ id: string; tryList: string | null }[]>`
    SELECT "id", "tryList" FROM "Item"
    WHERE "id" IN (${Prisma.join([itemId, ...recipients])})
    ORDER BY "id"
    FOR UPDATE
  `;
  return new Map(rows.map((r) => [r.id, r.tryList]));
}

/**
 * Delete an item.
 */
export async function deleteItem(
  itemId: string,
  refunds?: readonly DeleteRefundAnswer[],
): Promise<ItemActionResult> {
  const item = await requireItemAccess(itemId);

  const doomed = await db.item.findUnique({ where: { id: itemId }, select: { title: true } });

  // cleanupTargetSideDataTx schedules attachment blobs for retention inside
  // this same transaction (ARCH-DAT-3) — no post-commit blob call needed.
  const owner = { type: "ITEM", id: itemId, label: doomed?.title ?? "Item" } as const;
  const refused = await db.$transaction(async (tx) => {
    const problem = await deleteRefundsProblemTx(tx, item.tripId, owner, refunds);
    if (problem) return problem;
    // Unlinked (onDelete SetNull) a Reminder would turn into a Trip-wide one, visible to the Traveller the Surprise is kept from.
    if (item.surpriseOf) await tx.reminder.deleteMany({ where: { itemId } });
    await tx.item.delete({ where: { id: itemId } });
    await deleteOwnedCostsTx(tx, item.tripId, [owner], refunds);
    await cleanupTargetSideDataTx(tx, item.tripId, "ITEM", itemId);
    return null;
  });
  if (refused) return formFail(refused);

  // A Surprise Item deleted by its planner takes its Surprise with it, so its own line is unstamped.
  const surpriseOf = item.surpriseOf?.type === "ITEM" && item.surpriseOf.id === itemId ? null : item.surpriseOf;
  await recordPlanActivity(item.forkId, { tripId: item.tripId, verb: "DELETED", entityType: "ITEM", entityId: itemId, entityLabel: doomed?.title ?? "", surpriseOf });

  revalidateTrip(item.tripId, "plan");
  return { success: true };
}

// ---------------------------------------------------------------------------
// Scheduling actions
// ---------------------------------------------------------------------------

const scheduleDateSchema = z
  .object({
    date: isoDate,
    startTime: hhmm.optional(),
    endTime: hhmm.optional(),
    // CONTEXT.md "Slot time" (R3): scheduling a ticket may name its slot.
    slotTime: slotTimeSchema.optional(),
    arriveByMinutes: arriveByMinutesSchema.optional(),
  });
// The end-needs-start and end ≥ start checks run in scheduleItem, after the
// slot merge, against the start the slot may default (R3).

export type ScheduleItemInput = z.infer<typeof scheduleDateSchema>;

/**
 * Finish a copy-in placement once the placed row has been created: copy the
 * source idea's photo onto it (best-effort), record the CREATED activity,
 * revalidate, and return the standard success result. Shared by
 * `scheduleItem`'s copy-in branch and `placeIdeaAtStop` so photo-copy and
 * activity semantics can't drift between the two placements (fix round 1,
 * Task 15 review).
 */
async function finishPlacedCopy({
  tripId,
  forkId,
  source,
  placed,
}: {
  tripId: string;
  forkId: PlanId | undefined;
  source: { photoAttachmentId: string | null };
  placed: { id: string } & Record<string, unknown>;
}): Promise<ActionResult<{ placedItemId?: string }>> {
  // CONTEXT.md "Item photo" (spec §I): the placed copy gets its OWN photo —
  // its own Attachment row and its own copy of the storage object — never
  // the idea's attachment id. Best-effort: copyItemPhoto reports and
  // returns null on any failure (missing source, storage.copy throwing,
  // …), and the placement must still succeed with no photo rather than
  // fail here (Task 8 brief) — never a dangling photoAttachmentId.
  if (source.photoAttachmentId) {
    const copiedPhotoId = await copyItemPhoto({
      tripId,
      sourcePhotoAttachmentId: source.photoAttachmentId,
      targetItemId: placed.id,
    });
    if (copiedPhotoId) {
      await db.item.update({
        where: { id: placed.id },
        data: { photoAttachmentId: copiedPhotoId },
      });
    }
  }

  await recordPlanActivity(forkId, {
    tripId,
    verb: "CREATED",
    entityType: "ITEM",
    entityId: placed.id,
    entityLabel: entityLabel("ITEM", placed),
  });

  revalidateTrip(tripId, "plan");
  return { success: true, placedItemId: placed.id };
}

/**
 * The fields a copy-in placement always inherits from its source Wishlist
 * idea — source link, title/category, coordinates, address, link, notes, the
 * share-hidden flag, the place's Opening hours and the Try list with its
 * ticks (spec 2026-10-17 R4, R6: shared by the family — each row holds a copy
 * and writes go to all of them, lib/item-family.ts). The idea's CHOSEN Booking
 * state carries over, with its book-by date while To book; an un-chosen
 * idea's copy re-derives without the reference (never copied), so it needs
 * no booking (lib/booking-state-patch.ts copiedBookingFields). The ticket's
 * Slot time, arrive-by and refundability carry over too (spec 2026-10-17 R3,
 * Section C decision 5). Shared by `scheduleItem`'s copy-in branch (which
 * also sets a date/time and resolves an owning Stop from the date) and
 * `placeIdeaAtStop` (which sets a Stop directly and no date), so the two
 * copies can't drift apart (Task 15 brief).
 */
function ideaCopyData(fullItem: {
  id: string;
  title: string;
  category: string;
  lat: number | null;
  lng: number | null;
  countryCode: string | null;
  placeId?: string | null;
  businessStatus?: string | null;
  statusCheckedAt?: Date | null;
  address: string | null;
  endAddress?: string | null;
  endLat?: number | null;
  endLng?: number | null;
  endPlaceId?: string | null;
  link: string | null;
  notes: string | null;
  hiddenFromShares: boolean | null;
  openingHours?: string | null;
  slotTime?: string | null;
  arriveByMinutes?: number | null;
  refundable?: boolean | null;
  bookingState: string;
  bookingStateSet: boolean;
  bookBy: string | null;
  tryList?: string | null;
}) {
  return {
    sourceItemId: fullItem.id,
    title: fullItem.title,
    category: fullItem.category,
    lat: fullItem.lat ?? null,
    lng: fullItem.lng ?? null,
    countryCode: fullItem.countryCode ?? null,
    placeId: fullItem.placeId ?? null,
    businessStatus: fullItem.businessStatus ?? null,
    statusCheckedAt: fullItem.statusCheckedAt ?? null,
    address: fullItem.address ?? null,
    endAddress: fullItem.endAddress ?? null,
    endLat: fullItem.endLat ?? null,
    endLng: fullItem.endLng ?? null,
    endPlaceId: fullItem.endPlaceId ?? null,
    link: fullItem.link ?? null,
    notes: fullItem.notes ?? null,
    // A Wishlist idea marked "Hide from shared links" must stay hidden once
    // placed — the placed copy is what the share page actually reads
    // (review fix, Task 9).
    hiddenFromShares: fullItem.hiddenFromShares ?? false,
    openingHours: fullItem.openingHours ?? null,
    // CONTEXT.md "Try list" (R6): shared by the family, ticks and all — the
    // copy starts with the idea's list as it stands (lib/item-family.ts).
    tryList: fullItem.tryList ?? null,
    // A ticket's facts follow the idea onto its placed copy (R3); scheduleItem
    // may override the slot and margin.
    slotTime: fullItem.slotTime ?? null,
    arriveByMinutes: fullItem.arriveByMinutes ?? null,
    refundable: fullItem.refundable ?? null,
    ...copiedBookingFields(fullItem),
  };
}

/**
 * Schedule an item onto the timeline (ADR 0019 copy-in semantics).
 *
 * - If the target is a Wishlist idea (date===null && forkId===null): CREATE a
 *   placed copy in the target plan (forkId param), setting sourceItemId to the
 *   idea's id. The idea row is left untouched.
 * - If the target already has a date (it's a placed/scheduled item): keep the
 *   existing in-place reschedule behaviour (update date/startTime/endTime).
 *
 * The date is allowed to be outside the trip date range — this is a soft rule;
 * we store it as-is and the UI can warn.
 *
 * With no start, a slot (the call's, else the row's) sets it: slot − arrive-by
 * (R3, startFromSlot). The in-place branch writes slot fields only when sent.
 */
export async function scheduleItem(
  itemId: string,
  input: ScheduleItemInput,
  forkId?: PlanId,
): Promise<ActionResult<{ placedItemId?: string }>> {
  const accessItem = await requireItemAccess(itemId);
  const { plan } = await requirePlanAccess(accessItem.tripId, forkId);

  const parsed = scheduleDateSchema.safeParse(input);
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  const { date, startTime, endTime, slotTime, arriveByMinutes } = parsed.data;

  // Fetch the full item row to determine which branch to take.
  const fullItem = await db.item.findUnique({ where: { id: itemId } });
  if (!fullItem) notFound();

  // The call's slot wins over the row's (R3); a margin still needs a slot.
  const slot = { slotTime: slotTime ?? fullItem.slotTime, arriveByMinutes: arriveByMinutes ?? fullItem.arriveByMinutes };
  if (slot.arriveByMinutes != null && !slot.slotTime) {
    return { success: false, errors: { arriveByMinutes: [ARRIVE_BY_NEEDS_SLOT_MESSAGE] } };
  }
  // With no start, a slot sets it; the end checks see that start.
  const start = startFromSlot({ date, startTime, ...slot });
  if (endTime && !start) {
    return { success: false, errors: { startTime: ["Start time is required when an end time is set"] } };
  }
  if (start && endTime && endTime < start) {
    return { success: false, errors: { endTime: ["End time must be on or after start time"] } };
  }

  const isWishlistIdea =
    fullItem.date === null && fullItem.stopId === null && fullItem.forkId === null;

  if (isWishlistIdea) {
    // --- Copy-in placement branch ---
    // Compute sortOrder scoped to the target plan (highest existing placed sortOrder + 1).
    const maxPlaced = await db.item.findFirst({
      where: {
        tripId: accessItem.tripId,
        ...planScope(plan),
        date: { not: null },
      },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const sortOrder = (maxPlaced?.sortOrder ?? -1) + 1;

    // A placed copy is dated, so it sits inside some Stop's stay and must be
    // filed there — otherwise it is invisible in the plan editor's day rows
    // and its Cost rolls up as "Trip-wide / Other" rather than against the
    // Stop it happens in (ADR 0049 rule 5). A Wishlist idea by definition
    // carries no Stop, so there is no prior owner to preserve and a
    // Changeover day simply yields the arriving Stop.
    const planStops = await loadPlanStopsForOwnership(accessItem.tripId, plan);
    const placedStopId = resolveOwningStop(null, date, planStops);
    await requireOutsideSurprise(accessItem.viewerId, { stopId: placedStopId });

    const placed = await db.item.create({
      data: {
        tripId: accessItem.tripId,
        forkId: plan,
        ...ideaCopyData(fullItem),
        stopId: placedStopId,
        date,
        startTime: start,
        slotTime: slot.slotTime ?? null,
        arriveByMinutes: slot.arriveByMinutes ?? null,
        endTime: endTime ?? null,
        sortOrder,
      },
    });

    return finishPlacedCopy({
      tripId: accessItem.tripId,
      forkId: plan,
      source: fullItem,
      placed,
    });
  }

  // --- In-place reschedule branch (item already has a date) ---

  // Writing `stopId` here (ADR 0049 rule 4) is what lets the plan editor hand
  // a move straight to this action instead of hand-guarding against
  // `stopForDate`'s later-Stop tiebreak on a Changeover day.
  const planStops = await loadPlanStopsForOwnership(accessItem.tripId, fullItem.forkId);
  const owningStopId = resolveOwningStop(fullItem.stopId ?? null, date, planStops);
  const stopSurprise = await requireOutsideSurprise(accessItem.viewerId, { stopId: owningStopId });
  const moveStamp = owningStopId !== (fullItem.stopId ?? null) ? await stampForMoveInto("ITEM", accessItem, stopSurprise) : null;

  const updated = await withSurpriseStamp(moveStamp, (c) => c.item.update({
    where: { id: itemId },
    data: {
      date,
      stopId: owningStopId,
      startTime: start,
      endTime: endTime ?? null,
      ...(slotTime !== undefined && { slotTime }),
      ...(arriveByMinutes !== undefined && { arriveByMinutes }),
      ...(date !== fullItem.date && { skipped: false }),
    },
  }));

  // fullItem, read above, is the before snapshot — no second read.
  await recordUpdate("ITEM", {
    tripId: accessItem.tripId,
    plan: accessItem.forkId ?? null,
    entityId: itemId,
    before: fullItem,
    after: updated,
  });

  revalidateTrip(accessItem.tripId, "plan");
  return { success: true };
}

/**
 * Copy a Wishlist idea into a Stop's "things to do" (ADR 0022), with no date.
 *
 * Same copy-in semantics as `scheduleItem`'s copy-in branch — source link,
 * title/category, coordinates, address, link, notes, photo and the
 * share-hidden flag, via the shared `ideaCopyData` helper — but the idea is
 * filed straight onto the given Stop instead of a date-resolved one, and no
 * date/time is set. The idea row itself is left untouched (ADR 0019).
 */
export async function placeIdeaAtStop(
  itemId: string,
  stopId: string,
  forkId?: PlanId,
): Promise<ActionResult<{ placedItemId?: string }>> {
  const accessItem = await requireItemAccess(itemId);
  const { plan } = await requirePlanAccess(accessItem.tripId, forkId);

  const fullItem = await db.item.findUnique({ where: { id: itemId } });
  if (!fullItem) notFound();

  const isWishlistIdea =
    fullItem.date === null && fullItem.stopId === null && fullItem.forkId === null;
  if (!isWishlistIdea) {
    return { success: false, errors: { _: ["Only a Wishlist idea can be added to a Stop."] } };
  }

  const stop = await db.stop.findFirst({
    where: { id: stopId, tripId: accessItem.tripId, ...planScope(plan) },
    select: { id: true },
  });
  if (!stop) {
    return { success: false, errors: { stopId: ["Stop does not belong to this trip"] } };
  }
  await requireOutsideSurprise(accessItem.viewerId, { stopId });

  // Sort order scoped to this Stop's things-to-do pool (ADR 0022
  // THINGS_TO_DO_WHERE: stopId set, date null) — distinct from a placed
  // copy's sortOrder, which is scoped to the whole plan's dated items.
  const maxThing = await db.item.findFirst({
    where: { tripId: accessItem.tripId, ...planScope(plan), stopId, date: null },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const sortOrder = (maxThing?.sortOrder ?? -1) + 1;

  const placed = await db.item.create({
    data: {
      tripId: accessItem.tripId,
      forkId: plan,
      ...ideaCopyData(fullItem),
      stopId,
      date: null,
      startTime: null,
      endTime: null,
      sortOrder,
    },
  });

  return finishPlacedCopy({
    tripId: accessItem.tripId,
    forkId: plan,
    source: fullItem,
    placed,
  });
}

export type UnscheduleResult = ActionResult<{
  /** "placement-removed": row was a placed copy and was deleted (idea survives).
   *  "unslotted": direct-created item; its date was cleared in place. */
  mode: "placement-removed" | "unslotted";
  sourceItemId: string | null;
}>;

/**
 * Unschedule a placed item (ADR 0019 / grilling 2026-09-07).
 *
 * - Placed copy (sourceItemId set): delete only the placement; the idea
 *   survives in the Wishlist.
 * - Direct-created (sourceItemId null): clear the date in place. With a
 *   stopId the item un-slots to that Stop's things-to-do (ADR 0038); with
 *   none it returns to the Wishlist pool. Times are kept — harmless while
 *   undated, and they make undo lossless.
 */
export async function unscheduleItem(itemId: string): Promise<UnscheduleResult> {
  const accessItem = await requireItemAccess(itemId);

  const fullItem = await db.item.findUnique({ where: { id: itemId } });
  if (!fullItem) notFound();

  let mode: "placement-removed" | "unslotted";
  if (fullItem.sourceItemId !== null) {
    // cleanupTargetSideDataTx schedules attachment blobs for retention inside
    // this same transaction (ARCH-DAT-3) — no post-commit blob call needed.
    await db.$transaction(async (tx) => {
      await tx.item.delete({ where: { id: itemId } });
      await deleteOwnedCostsTx(tx, accessItem.tripId, [
        { type: "ITEM", id: itemId, label: fullItem.title ?? "Item" },
      ]);
      await cleanupTargetSideDataTx(tx, accessItem.tripId, "ITEM", itemId);
    });
    mode = "placement-removed";
  } else {
    await db.item.update({ where: { id: itemId }, data: { date: null, skipped: false } });
    mode = "unslotted";
  }

  await recordPlanActivity(accessItem.forkId, {
    tripId: accessItem.tripId,
    verb: mode === "placement-removed" ? "DELETED" : "UPDATED",
    entityType: "ITEM",
    entityId: itemId,
    entityLabel: entityLabel("ITEM", fullItem),
  });

  revalidateTrip(accessItem.tripId, "plan");
  return { success: true, mode, sourceItemId: fullItem.sourceItemId ?? null };
}

// ---------------------------------------------------------------------------
// Rescheduling
// ---------------------------------------------------------------------------

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Move an item to `targetDateISO`, resolving its owning stop via
 * `resolveOwningStop` (ADR 0049 rule 4) — kept if it still covers the day,
 * otherwise re-filed to whichever stop does (null on a gap day). Keeps the
 * item's existing start/end time. Used by month-grid drag-to-reschedule.
 * Rejects dates outside the trip window.
 */
export async function rescheduleItem(
  itemId: string,
  targetDateISO: string,
): Promise<ItemActionResult> {
  const item = await requireItemAccess(itemId);

  if (!ISO_DATE_RE.test(targetDateISO)) {
    return { success: false, errors: { date: ["Date must be in YYYY-MM-DD format"] } };
  }

  const trip = await db.trip.findUnique({
    where: { id: item.tripId },
    select: { startDate: true, endDate: true },
  });
  if (!trip) notFound();

  // A date-less trip has no calendar window to reschedule onto.
  if (!trip.startDate || !trip.endDate) {
    return { success: false, errors: { date: ["This trip has no dates yet."] } };
  }

  if (targetDateISO < trip.startDate || targetDateISO > trip.endDate) {
    return { success: false, errors: { date: ["That day is outside the trip."] } };
  }

  const planStops = await loadPlanStopsForOwnership(item.tripId, item.forkId);

  // Ownership follows ADR 0049 rule 4: keep the owning Stop while it still
  // covers the date, re-filing only when the move leaves that Stop's stay.
  // The guard's row already carries the current stopId, so the only read of
  // the full row is the before-snapshot for recordUpdate.
  const owningStopId = resolveOwningStop(item.stopId ?? null, targetDateISO, planStops);
  const stopSurprise = await requireOutsideSurprise(item.viewerId, { stopId: owningStopId });
  const moveStamp = owningStopId !== (item.stopId ?? null) ? await stampForMoveInto("ITEM", item, stopSurprise) : null;

  const before = await db.item.findUnique({ where: { id: itemId } });
  const after = await withSurpriseStamp(moveStamp, (c) => c.item.update({ where: { id: itemId }, data: { date: targetDateISO, stopId: owningStopId, ...(targetDateISO !== item.date && { skipped: false }) } }));
  await recordUpdate("ITEM", { tripId: item.tripId, plan: item.forkId ?? null, entityId: itemId, before, after });

  revalidateTrip(item.tripId, "plan");
  return { success: true };
}

// ---------------------------------------------------------------------------
// Skipped (CONTEXT.md Skipped)
// ---------------------------------------------------------------------------

const NOT_YET_SKIPPABLE = "Only a day that has come can be skipped.";

async function itemTodayISO(item: { tripId: string; stopId: string | null }): Promise<string> {
  const stop = item.stopId ? await db.stop.findUnique({ where: { id: item.stopId }, select: { timezone: true } }) : null;
  if (stop?.timezone) return todayISOInZone(stop.timezone);
  const trip = await db.trip.findUnique({
    where: { id: item.tripId },
    select: {
      homeTimezone: true,
      stops: {
        where: { ...REAL_PLAN, arriveDate: { not: null } },
        orderBy: { sortOrder: "asc" },
        select: { id: true, sortOrder: true, timezone: true, arriveDate: true, departDate: true },
      },
    },
  });
  return tripTodayISO(trip?.stops ?? [], trip?.homeTimezone);
}

async function refusesSkip(item: { tripId: string; date: string | null; stopId: string | null }, skipped: boolean): Promise<boolean> {
  return !item.date || (skipped && item.date > (await itemTodayISO(item)));
}

export async function canSkipItem(itemId: string, at: { date?: string; stopId?: string } = {}): Promise<ActionResult> {
  const item = await requireItemAccess(itemId);
  const moved = { tripId: item.tripId, date: at.date ?? item.date, stopId: at.stopId ?? item.stopId };
  return (await refusesSkip(moved, true)) ? formFail(NOT_YET_SKIPPABLE) : { success: true };
}

export async function setItemSkipped(itemId: string, skipped: boolean): Promise<ActionResult> {
  const item = await requireItemAccess(itemId);
  if (await refusesSkip(item, skipped)) return formFail(NOT_YET_SKIPPABLE);

  const before = await db.item.findUnique({ where: { id: itemId } });
  const after = await db.item.update({ where: { id: itemId }, data: { skipped } });
  await recordUpdate("ITEM", { tripId: item.tripId, plan: item.forkId ?? null, entityId: itemId, before, after });

  revalidateTrip(item.tripId, "plan");
  return { success: true };
}
