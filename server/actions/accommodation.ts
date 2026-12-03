"use server";

import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePlanAccess, requireRowAccess } from "@/lib/guards";
import {
  accommodationSchema,
  type AccommodationInput,
} from "@/lib/validations/accommodation";
import { geocodePlaceDetailed } from "@/lib/geocode";
import { pickedPlace, placeForSave } from "@/lib/place-save";
import { recordPlanActivity, recordUpdate } from "@/lib/activity-guard";
import { requireOutsideSurprise } from "@/lib/surprise-guard";
import { stampForMoveInto, withSurpriseStamp } from "@/lib/surprise-stamp";
import { entityLabel } from "@/lib/activity";
import { type PlanId } from "@/lib/plan-scope";
import { resolveRateForTrip, persistRate } from "@/lib/money/fx";
import { type ActionResult, validationResult, formFail } from "@/lib/action-result";
import { applyPatch, type Patch } from "@/lib/patch";
import { completeInlineCost, OWNED_COST_SELECT } from "@/lib/money/cost-patch";
import { paidCurrencyProblem, storedPaidCurrency } from "@/lib/money/paid-currency";
import { cleanupTargetSideDataTx } from "@/server/actions/target-cleanup";
import { deleteOwnedCostsTx, deleteRefundsProblemTx } from "@/server/actions/owned-costs";
import type { DeleteRefundAnswer } from "@/lib/money/delete-refund";
import { revalidateTrip } from "@/lib/revalidate";
import { resolveBookingWrite } from "@/lib/booking-state-patch";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type AccommodationActionResult = ActionResult;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Thin adapter over `requireRowAccess("accommodation", id)` (lib/guards.ts):
 * loads the Accommodation (id, tripId, forkId, stopId — `ROW_SELECT.accommodation`),
 * checks trip access and the live Surprise it is inside, and throws
 * notFound() otherwise.
 */
async function requireAccommodationAccess(accommodationId: string) {
  const { row, user, surpriseOf } = await requireRowAccess("accommodation", accommodationId);
  return { ...row, viewerId: user.id, surpriseOf };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Create a new accommodation.
 *
 * Derives tripId from the stop's trip; access-checks via that trip.
 */
export async function createAccommodation(
  input: AccommodationInput,
  forkId?: PlanId,
): Promise<ActionResult<{ id: string }>> {
  const parsed = accommodationSchema.safeParse(input);
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  const data = parsed.data;
  // CONTEXT.md "Booking state": stored as the effective state (a confirmation implies Booked).
  const booking = resolveBookingWrite("ACCOMMODATION", null, { bookingState: data.bookingState, bookBy: data.bookBy }, data.confirmation);
  if ("success" in booking) return booking;

  // Look up the stop to get the tripId (must belong to the same plan)
  const stop = await db.stop.findUnique({
    where: { id: data.stopId },
    select: { id: true, tripId: true, forkId: true },
  });
  if (!stop) {
    return {
      success: false,
      errors: { stopId: ["Stop not found"] },
    };
  }

  // Access check via the trip — and, ADR 0074 rule 1, a client forkId must be
  // one of this Trip's Forks — then the Surprise the Stop may be (CONTEXT.md Surprise).
  const { user, plan } = await requirePlanAccess(stop.tripId, forkId);
  if (stop.forkId !== plan) {
    return {
      success: false,
      errors: { stopId: ["Stop not found"] },
    };
  }
  await requireOutsideSurprise(user.id, { stopId: stop.id });

  const hasInlineCost = data.costMinor !== undefined && Boolean(data.currency);
  const trip = hasInlineCost ? await db.trip.findUnique({ where: { id: stop.tripId }, select: { homeCurrency: true } }) : null;
  const paidCurrency = hasInlineCost && data.paidMinor != null ? storedPaidCurrency(data.paidCurrency, data.currency!) : null;
  const paidCurrencyBreak = trip && paidCurrencyProblem(paidCurrency, { currency: data.currency!, storedPaidCurrency: null }, trip.homeCurrency);
  if (paidCurrencyBreak) return { success: false, errors: { paidCurrency: [paidCurrencyBreak] } };

  const { place } = await placeForSave({ text: data.address ?? null, pick: pickedPlace(data), lookUp: geocodePlaceDetailed });

  const created = await db.accommodation.create({
    data: {
      tripId: stop.tripId,
      forkId: plan,
      stopId: data.stopId,
      name: data.name,
      address: data.address ?? null,
      checkIn: data.checkIn,
      checkOut: data.checkOut,
      checkInTime: data.checkInTime ?? null,
      checkOutTime: data.checkOutTime ?? null,
      confirmation: data.confirmation ?? null,
      notes: data.notes ?? null,
      lat: place.lat,
      lng: place.lng,
      placeId: place.placeId,
      ...booking,
    },
  });

  // If an inline cost was supplied, create a single accommodation-owned Cost.
  // Resolve the FX rate BEFORE opening a transaction (network must not hold a
  // DB transaction open — ADR 0007).
  if (data.costMinor !== undefined && data.currency) {
    if (trip) {
      const resolved = await resolveRateForTrip(stop.tripId, data.currency, trip.homeCurrency, { db });
      await db.$transaction(async (tx) => {
        if (resolved.persist) {
          await persistRate(tx, stop.tripId, resolved.persist);
        }
        await (tx as typeof db).cost.create({
          data: {
            tripId: stop.tripId,
            forkId: plan,
            ownerType: "ACCOMMODATION",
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

  await recordPlanActivity(plan, { tripId: stop.tripId, verb: "CREATED", entityType: "ACCOMMODATION", entityId: created.id, entityLabel: entityLabel("ACCOMMODATION", created) });
  revalidateTrip(stop.tripId, "plan", "money");
  return { success: true, id: created.id };
}

/**
 * Update an Accommodation (PATCH, ADR 0075): merges onto the held row; an
 * inline Cost is completed from its single owned Cost (`completeInlineCost`).
 *
 * Looks up the accommodation → requireTripAccess(acc.tripId).
 */
export async function updateAccommodation(
  accommodationId: string,
  patch: Patch<AccommodationInput>,
): Promise<AccommodationActionResult> {
  const acc = await requireAccommodationAccess(accommodationId);
  const before = await db.accommodation.findUnique({ where: { id: accommodationId } });
  if (!before) notFound();

  const touchesCost = patch.costMinor != null || patch.currency != null;
  const owned = touchesCost
    ? await db.cost.findMany({ where: { ownerType: "ACCOMMODATION", ownerId: accommodationId }, select: OWNED_COST_SELECT })
    : [];
  const trip = touchesCost ? await db.trip.findUnique({ where: { id: acc.tripId }, select: { homeCurrency: true } }) : null;
  const inlineCost = completeInlineCost(patch, owned, trip?.homeCurrency ?? null);
  if (inlineCost && "success" in inlineCost) return inlineCost;

  // The current values omit the place (placeId, lat/lng): only a pick in the
  // patch carries one; else the row's is kept or the address is looked up below.
  const parsed = accommodationSchema.safeParse({
    ...applyPatch<AccommodationInput>(
      {
        stopId: before.stopId, name: before.name, address: before.address, checkIn: before.checkIn, checkOut: before.checkOut,
        checkInTime: before.checkInTime, checkOutTime: before.checkOutTime, confirmation: before.confirmation, notes: before.notes,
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
    "ACCOMMODATION",
    before,
    { bookingState: patch.bookingState, bookBy: patch.bookBy },
    data.confirmation,
  );
  if ("success" in booking) return booking;

  // Ensure the new stopId still belongs to the same trip and plan
  const stop = await db.stop.findUnique({
    where: { id: data.stopId },
    select: { id: true, tripId: true, forkId: true },
  });
  if (!stop || stop.tripId !== acc.tripId || stop.forkId !== acc.forkId) {
    return {
      success: false,
      errors: { stopId: ["Stop does not belong to this trip"] },
    };
  }
  const stopSurprise = await requireOutsideSurprise(acc.viewerId, { stopId: stop.id });
  // Lines written while it sat outside the Surprise (about it, its files, Notes, Costs) would still name it.
  const moveStamp = data.stopId !== before.stopId ? await stampForMoveInto("ACCOMMODATION", acc, stopSurprise) : null;

  const { place } = await placeForSave({
    text: data.address ?? null,
    pick: pickedPlace(data),
    before: { text: before.address, place: { lat: before.lat, lng: before.lng, countryCode: null, region: null, placeId: before.placeId } },
    lookUp: geocodePlaceDetailed,
  });

  const accData = {
    stopId: data.stopId,
    name: data.name,
    address: data.address ?? null,
    checkIn: data.checkIn,
    checkOut: data.checkOut,
    checkInTime: data.checkInTime ?? null,
    checkOutTime: data.checkOutTime ?? null,
    confirmation: data.confirmation ?? null,
    notes: data.notes ?? null,
    lat: place.lat,
    lng: place.lng,
    placeId: place.placeId,
    ...booking,
  };
  const after = await withSurpriseStamp(moveStamp, (c) => c.accommodation.update({ where: { id: accommodationId }, data: accData }));
  await recordUpdate("ACCOMMODATION", { tripId: acc.tripId, plan: acc.forkId ?? null, entityId: accommodationId, before, after });

  // Inline cost management:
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
        const resolved = await resolveRateForTrip(acc.tripId, data.currency, trip.homeCurrency, { db });
        await db.$transaction(async (tx) => {
          if (resolved.persist) {
            await persistRate(tx, acc.tripId, resolved.persist);
          }
          if (existingCosts.length === 0) {
            await (tx as typeof db).cost.create({
              data: {
                tripId: acc.tripId,
                forkId: acc.forkId ?? null,
                ownerType: "ACCOMMODATION",
                ownerId: accommodationId,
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

  revalidateTrip(acc.tripId, "plan", "money");
  return { success: true };
}

/**
 * Delete an accommodation.
 */
export async function deleteAccommodation(
  accommodationId: string,
  refunds?: readonly DeleteRefundAnswer[],
): Promise<AccommodationActionResult> {
  const acc = await requireAccommodationAccess(accommodationId);

  const doomed = await db.accommodation.findUnique({ where: { id: accommodationId }, select: { name: true } });

  // cleanupTargetSideDataTx schedules attachment blobs for retention inside
  // this same transaction (ARCH-DAT-3) — no post-commit blob call needed.
  const owner = { type: "ACCOMMODATION", id: accommodationId, label: doomed?.name ?? "Accommodation" } as const;
  const refused = await db.$transaction(async (tx) => {
    const problem = await deleteRefundsProblemTx(tx, acc.tripId, owner, refunds);
    if (problem) return problem;
    await tx.accommodation.delete({ where: { id: accommodationId } });
    await deleteOwnedCostsTx(tx, acc.tripId, [owner], refunds);
    await cleanupTargetSideDataTx(tx, acc.tripId, "ACCOMMODATION", accommodationId);
    return null;
  });
  if (refused) return formFail(refused);

  await recordPlanActivity(acc.forkId, { tripId: acc.tripId, verb: "DELETED", entityType: "ACCOMMODATION", entityId: accommodationId, entityLabel: doomed?.name ?? "", surpriseOf: acc.surpriseOf });

  revalidateTrip(acc.tripId, "plan");
  return { success: true };
}
