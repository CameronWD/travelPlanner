"use server";

import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTripAccess, requirePlanAccess, requireRowAccess, isTripOwnerOrAdmin } from "@/lib/guards";
import { localTravelModeSchema, stopSchema, type StopInput } from "@/lib/validations/stop";
import { geocodePlaceDetailed } from "@/lib/geocode";
import { resolveStopTimezone } from "@/lib/tz-point";
import { mergeStopPatch, type StopPatch } from "@/lib/stop-patch";
import { flowDates, planTripFirmUp, type FlowConflict } from "@/lib/firm-up";
import { nightsBetween, formatLongDate, addDays } from "@/lib/dates";
import { type PayloadShiftResult } from "@/lib/payload-shift";
import { auditedUpdate, recordPlanActivity, recordUpdate } from "@/lib/activity-guard";
import { requireOutsideSurprise } from "@/lib/surprise-guard";
import { entityLabel } from "@/lib/activity";
import { insertionOrder, collisionPush } from "@/lib/reorder";
import { compareScheduled, orderPlanStops } from "@/lib/plan-order";
import { type ActionResult, fail, validationResult } from "@/lib/action-result";
import { cleanupTargetSideDataTx } from "@/server/actions/target-cleanup";
import { deleteOwnedCostsTx } from "@/server/actions/owned-costs";
import { shiftStopPayloadTx, reflowSpanTx, lockPlanStopsTx, scheduleLoneStopTx } from "@/server/actions/stop-flow";
import { growTripEndTx, tripWindowScopes } from "@/server/actions/trip-window";
import { revalidateTrip } from "@/lib/revalidate";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export type StopActionResult = ActionResult<{
  id?: string;
  conflicts?: FlowConflict[];
  changed?: { id: string; arriveDate: string; departDate: string }[];
  payload?: PayloadShiftResult;
}>;

/** ADR 0073: a dated Trip's only Stop keeps the Trip's dates, so making it rough is refused. */
const LONE_STOP_ROUGH_REFUSED = "A dated Trip's only Stop keeps the Trip's dates.";
/** Thrown inside the transaction to roll back a rough write the lone-Stop rule would undo. */
class LoneStopRoughRefused extends Error {}

/** Richer result returned by reorderStops — includes
 *  the reflow payload so Task 10 can build the "X stops shifted" undo toast. */
export type ReorderResult =
  | {
      success: true;
      /** Stops whose arrive/departDate changed as a result of the reflow. */
      changed: { id: string; arriveDate: string; departDate: string }[];
      /** Pin-infeasibility conflicts (the pin stays fixed; caller may show a warning). */
      conflicts: FlowConflict[];
      /** ADR 0038: payload (Item/Accommodation) shifts riding along the re-dated stops, for Undo. */
      payload?: PayloadShiftResult;
    }
  | { success: false; errors: Record<string, string[]> };

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Thin adapter over `requireRowAccess("stop", id)` (lib/guards.ts): loads the
 * Stop (id, tripId, name, sortOrder, arriveDate, departDate, nights,
 * pinned, chapterId — `ROW_SELECT.stop`), checks trip access and the live
 * Surprise it is inside, and throws notFound() otherwise.
 */
async function requireStopAccess(stopId: string) {
  const { row, surpriseOf } = await requireRowAccess("stop", stopId);
  return { ...row, surpriseOf };
}

// A scheduled Stop takes a sent point as picked (spec 2026-10-06 §L). A rough one
// always looked itself up (that is where its countryCode came from), so it skips
// the lookup only for a full pick with its place ID.
async function stopPlace(input: { mode: "rough" | "scheduled"; name: string; country?: string; lat?: number; lng?: number; placeId?: string }) {
  if (input.lat !== undefined && input.lng !== undefined && (input.mode === "scheduled" || input.placeId !== undefined)) {
    return { lat: input.lat, lng: input.lng, countryCode: null, region: null, placeId: input.placeId ?? null };
  }
  const found = await geocodePlaceDetailed([input.name, input.country].filter(Boolean).join(", "));
  return found && { lat: found.lat, lng: found.lng, countryCode: found.countryCode ?? null, region: found.region ?? null, placeId: found.placeId };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Create a new stop in the given trip.
 *
 * Handles both rough and scheduled modes.
 * With no picked lat/lng, best-effort looks up the name+country.
 * sortOrder is set to (max existing + 1) by default, or inserted after `afterStopId` when provided.
 *
 * @param afterStopId  Optional anchor: insert the new stop immediately after this stop.
 *                     Pass null or omit to append at the end (unchanged default behaviour).
 */
export async function createStop(
  tripId: string,
  input: StopInput,
  afterStopId?: string | null,
): Promise<StopActionResult> {
  await requirePlanAccess(tripId);

  const parsed = stopSchema.safeParse(input);
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  if (afterStopId) {
    // -----------------------------------------------------------------------
    // INSERT PATH — locked transaction (ADR 0007)
    //
    // Two concurrent inserts after the same anchor would read the same snapshot
    // and produce duplicate sortOrder values unless serialised. We lock the
    // trip's stops FOR UPDATE before computing the insertion position, then
    // renumber siblings and create the new stop inside the same transaction —
    // mirroring the pattern used by moveStop and reorderStops.
    // -----------------------------------------------------------------------

    // For both scheduled and rough stops, look up outside the transaction (network
    // call; must not hold a DB lock while waiting for an external service — ADR 0007).
    const located = await stopPlace(parsed.data);
    const lat = located?.lat;
    const lng = located?.lng;
    const placeId = located?.placeId ?? null;
    const derivedCountryCode = parsed.data.countryCode ?? located?.countryCode ?? null;
    const derivedRegion = parsed.data.region ?? located?.region ?? null;

    let grownTo: string | null = null;
    const created = await db.$transaction(async (tx) => {
      // Lock the trip's stops FOR UPDATE to serialise concurrent inserts (ADR 0007:
      // canonical full-plan lock, acquired in id order via lockPlanStopsTx).
      const siblings = await lockPlanStopsTx(tx, tripId);

      const result = insertionOrder(siblings, afterStopId);
      const { sortOrder, renumber } = result;

      // Bump later siblings to open the slot.
      for (const s of renumber) {
        await tx.stop.update({ where: { id: s.id }, data: { sortOrder: s.sortOrder } });
      }

      if (parsed.data.mode === "rough") {
        const { name, country, nights, notes } = parsed.data;

        // lat/lng/placeId/derivedCountryCode were looked up before this transaction opened (ADR 0007).
        const createdRough = await tx.stop.create({
          data: {
            tripId,
            name,
            country: country ?? null,
            countryCode: derivedCountryCode,
            region: derivedRegion,
            nights,
            arriveDate: null,
            departDate: null,
            timezone: null,
            lat: lat ?? null,
            lng: lng ?? null,
            placeId,
            notes: notes ?? null,
            localTravelMode: parsed.data.localTravelMode ?? null,
            pinned: false,
            sortOrder,
          },
        });
        // ADR 0073: a dated Trip's only Stop takes the Trip's dates.
        await scheduleLoneStopTx(tx, tripId, "fill");
        return createdRough;
      }

      // scheduled
      const { name, country, arriveDate, departDate, notes } = parsed.data;
      const timezone = resolveStopTimezone({ timezone: parsed.data.timezone, lat, lng, countryCode: derivedCountryCode, country });
      const createdScheduled = await tx.stop.create({
        data: {
          tripId,
          name,
          country: country ?? null,
          timezone,
          arriveDate,
          departDate,
          lat: lat ?? null,
          lng: lng ?? null,
          placeId,
          countryCode: derivedCountryCode,
          region: derivedRegion,
          notes: notes ?? null,
          localTravelMode: parsed.data.localTravelMode ?? null,
          pinned: false,
          sortOrder,
        },
      });
      // ADR 0073: a dated Trip's only Stop takes the Trip's dates.
      await scheduleLoneStopTx(tx, tripId, "fill");
      // F4: the soft end covers the new Stop (never shrinks).
      grownTo = await growTripEndTx(tx, tripId);
      return createdScheduled;
    });

    await recordPlanActivity({ tripId, verb: "CREATED", entityType: "STOP", entityId: created.id, entityLabel: entityLabel("STOP", created) });
    revalidateTrip(tripId, "plan", ...tripWindowScopes(grownTo));
    return { success: true, id: created.id };
  }

  // -------------------------------------------------------------------------
  // APPEND PATH — unlocked. Two racing appends can read the same max and
  // write the same sortOrder — a tie this path accepts rather than locks
  // against. Callers that need a guaranteed slot pass afterStopId, which
  // takes the locked insert path above.
  // -------------------------------------------------------------------------

  const maxStop = await db.stop.findFirst({
    where: { tripId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const sortOrder = (maxStop?.sortOrder ?? -1) + 1;

  if (parsed.data.mode === "rough") {
    const { name, country, nights, notes } = parsed.data;

    // ROUGH APPEND PATH: the lookup ran before this write; no FOR UPDATE lock is held here
    // (racing appends can tie on sortOrder — see the APPEND PATH note above; cf. ADR 0007).
    const appendRough = await stopPlace(parsed.data);

    // ADR 0073: the lone-Stop rule runs in the same transaction as the create.
    const created = await db.$transaction(async (tx) => {
      const createdRough = await tx.stop.create({
        data: {
          tripId,
          name,
          country: country ?? null,
          countryCode: parsed.data.countryCode ?? appendRough?.countryCode ?? null,
          region: parsed.data.region ?? appendRough?.region ?? null,
          nights,
          arriveDate: null,
          departDate: null,
          timezone: null,
          lat: appendRough?.lat ?? null,
          lng: appendRough?.lng ?? null,
          placeId: appendRough?.placeId ?? null,
          notes: notes ?? null,
          localTravelMode: parsed.data.localTravelMode ?? null,
          pinned: false,
          sortOrder,
        },
      });
      await scheduleLoneStopTx(tx, tripId, "fill");
      return createdRough;
    });
    await recordPlanActivity({ tripId, verb: "CREATED", entityType: "STOP", entityId: created.id, entityLabel: entityLabel("STOP", created) });
    revalidateTrip(tripId, "plan");
    return { success: true, id: created.id };
  }

  // scheduled (append)
  const { name, country, arriveDate, departDate, notes } = parsed.data;
  const appendPlace = await stopPlace(parsed.data);
  const lat = appendPlace?.lat;
  const lng = appendPlace?.lng;
  const appendCountryCode = parsed.data.countryCode ?? appendPlace?.countryCode ?? null;
  const appendRegion = parsed.data.region ?? appendPlace?.region ?? null;

  const appendTimezone = resolveStopTimezone({ timezone: parsed.data.timezone, lat, lng, countryCode: appendCountryCode, country });

  // ADR 0073: the lone-Stop rule runs in the same transaction as the create.
  let grownTo: string | null = null;
  const created = await db.$transaction(async (tx) => {
    const createdScheduled = await tx.stop.create({
      data: {
        tripId,
        name,
        country: country ?? null,
        timezone: appendTimezone,
        arriveDate,
        departDate,
        lat: lat ?? null,
        lng: lng ?? null,
        placeId: appendPlace?.placeId ?? null,
        countryCode: appendCountryCode,
        region: appendRegion,
        notes: notes ?? null,
        localTravelMode: parsed.data.localTravelMode ?? null,
        pinned: false,
        sortOrder,
      },
    });
    await scheduleLoneStopTx(tx, tripId, "fill");
    // F4: the soft end covers the new Stop (never shrinks).
    grownTo = await growTripEndTx(tx, tripId);
    return createdScheduled;
  });

  await recordPlanActivity({ tripId, verb: "CREATED", entityType: "STOP", entityId: created.id, entityLabel: entityLabel("STOP", created) });
  revalidateTrip(tripId, "plan", ...tripWindowScopes(grownTo));
  return { success: true, id: created.id };
}

/**
 * Update a Stop (PATCH, ADR 0075): merges onto the held row
 * (`lib/stop-patch.ts` — mode, dates and place rules), then the
 * rough or scheduled write as before. A scheduled save resolves its
 * timezone by `resolveStopTimezone` with the final point and country (F3), as `createStop` does.
 * Verifies the stop belongs to a trip the user can access.
 */
export async function updateStop(
  stopId: string,
  patch: StopPatch,
): Promise<StopActionResult> {
  const stop = await requireStopAccess(stopId);
  const before = await db.stop.findUnique({ where: { id: stopId } });
  if (!before) notFound();

  const merged = mergeStopPatch(before, patch);
  if ("success" in merged) return merged;
  const parsed = stopSchema.safeParse(merged);
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  if (parsed.data.mode === "rough") {
    const { name, country, nights, notes, lat: pickedLat, lng: pickedLng, countryCode: pickedCountryCode, region: pickedRegion, placeId: pickedPlaceId } = parsed.data;

    // A picked place (spec 2026-10-06 §L) brings its own point and country;
    // typed text is geocoded best-effort as before (failure leaves coords as they were).
    let updateRoughLat: number | null | undefined;
    let updateRoughLng: number | null | undefined;
    let updateRoughPlaceId: string | null = null;
    // A sent countryCode wins over the geocoder's, as in createStop and the scheduled branch.
    let updateRoughCountryCode: string | null = pickedCountryCode ?? null;
    let updateRoughRegion: string | null = pickedRegion ?? null;
    if (pickedLat !== undefined && pickedLng !== undefined) {
      updateRoughLat = pickedLat;
      updateRoughLng = pickedLng;
      updateRoughPlaceId = pickedPlaceId ?? null;
    } else {
      const updateRoughCoords = await geocodePlaceDetailed([name, country].filter(Boolean).join(", "));
      if (updateRoughCoords) {
        updateRoughLat = updateRoughCoords.lat;
        updateRoughLng = updateRoughCoords.lng;
        updateRoughPlaceId = updateRoughCoords.placeId;
        updateRoughCountryCode = pickedCountryCode ?? updateRoughCoords.countryCode ?? null;
        updateRoughRegion = pickedRegion ?? updateRoughCoords.region ?? null;
      }
    }

    // On a geocode miss, omit lat/lng from the update so we don't clobber previously-good
    // coordinates — unlike create paths which write explicit null. The place ID still
    // goes: the kept point is no longer known to be that place.
    // ADR 0073: the lone-Stop rule runs in the same transaction as the update.
    let updated;
    try {
      updated = await db.$transaction(async (tx) => {
        const result = await tx.stop.update({
          where: { id: stopId },
          data: {
            name,
            country: country ?? null,
            countryCode: updateRoughCountryCode,
            region: updateRoughRegion,
            ...(updateRoughLat !== undefined ? { lat: updateRoughLat, lng: updateRoughLng } : {}),
            placeId: updateRoughPlaceId,
            nights,
            notes: notes ?? null,
            localTravelMode: parsed.data.localTravelMode ?? null,
            arriveDate: null,
            departDate: null,
            timezone: null,
          },
        });
        // ADR 0073: the rule undoing the rough write means it is refused.
        if (await scheduleLoneStopTx(tx, stop.tripId, "fill")) throw new LoneStopRoughRefused();
        return result;
      });
    } catch (e) {
      if (e instanceof LoneStopRoughRefused) return fail({ _: [LONE_STOP_ROUGH_REFUSED] });
      throw e;
    }
    await recordUpdate("STOP", { tripId: stop.tripId, entityId: stopId, before, after: updated });
    revalidateTrip(stop.tripId, "plan");
    return { success: true };
  }

  // scheduled
  const { name, country, timezone, arriveDate, departDate, notes } = parsed.data;
  let { lat, lng } = parsed.data;
  let placeId: string | null = lat !== undefined && lng !== undefined ? (parsed.data.placeId ?? null) : null;

  // Best-effort geocode if coords are missing on update too
  let updateCountryCode: string | null = null;
  let updateRegion: string | null = null;
  if (lat === undefined || lng === undefined) {
    const query = [name, country].filter(Boolean).join(", ");
    const coords = await geocodePlaceDetailed(query);
    if (coords) {
      lat = coords.lat;
      lng = coords.lng;
      placeId = coords.placeId;
      updateCountryCode = coords.countryCode ?? null;
      updateRegion = coords.region ?? null;
    }
  }

  let grownTo: string | null = null;
  const updated = await db.$transaction(async (tx) => {
    const result = await tx.stop.update({
      where: { id: stopId },
      data: {
        name,
        country: country ?? null,
        timezone: resolveStopTimezone({ timezone, lat, lng, countryCode: parsed.data.countryCode ?? updateCountryCode, country }),
        arriveDate,
        departDate,
        lat: lat ?? null,
        lng: lng ?? null,
        placeId,
        countryCode: parsed.data.countryCode ?? updateCountryCode,
        region: parsed.data.region ?? updateRegion,
        notes: notes ?? null,
        localTravelMode: parsed.data.localTravelMode ?? null,
      },
    });
    // ADR 0038: the form edit shifts this stop's own payload only (no
    // collision-push through followers — that ripple is setStopDates' job,
    // exercised via the reorder dialog). Renames rarely touch dates, so this
    // covers the common "renamed while dates unchanged" case with no writes.
    if (before.arriveDate && (before.arriveDate !== arriveDate || before.departDate !== departDate)) {
      await shiftStopPayloadTx(tx, { id: stopId, arriveDate: before.arriveDate }, arriveDate, departDate);
    }
    // F4: the soft end covers the re-dated Stop (never shrinks).
    grownTo = await growTripEndTx(tx, stop.tripId);
    return result;
  });

  await recordUpdate("STOP", { tripId: stop.tripId, entityId: stopId, before, after: updated });
  revalidateTrip(stop.tripId, "plan", ...tripWindowScopes(grownTo));
  return { success: true };
}

/**
 * Delete a stop.
 *
 * Verifies the stop belongs to a trip the user can access, then that they
 * own the trip (ARCH-DAT-1b): deleting a Stop is whole-branch destruction —
 * irreversible, cascading to its Accommodation, Items and Costs — so it is
 * owner-only even though everyday Stop editing stays open to every
 * Traveller. requireStopAccess above only checked membership; the role check
 * needs a second `requireTripAccess` call, which is free — it's `cache()`-
 * memoised per `tripId` (see lib/guards.ts) — rather than a second uncached
 * query, since requireStopAccess's return shape doesn't carry the role.
 */
export async function deleteStop(stopId: string): Promise<StopActionResult> {
  const stop = await requireStopAccess(stopId);

  const { user, membership } = await requireTripAccess(stop.tripId);
  if (!isTripOwnerOrAdmin(membership, user.email)) {
    return { success: false, errors: { _: ["Only the trip owner can delete a stop."] } };
  }

  // Read names BEFORE the delete: the DB cascades Accommodation rows with the
  // Stop, and converted costs need the accommodation's name for their label.
  const cascadedAccommodations = await db.accommodation.findMany({
    where: { stopId },
    select: { id: true, name: true },
  });
  const doomed = await db.stop.findUnique({ where: { id: stopId }, select: { name: true, surprisePlannerId: true, surpriseForIds: true } });

  // cleanupTargetSideDataTx schedules attachment blobs for retention inside
  // this same transaction (ARCH-DAT-3) — no post-commit blob call needed.
  await db.$transaction(async (tx) => {
    if (stop.surpriseOf) {
      // Unlinked (onDelete SetNull) a Reminder on the Stop would turn into a Trip-wide one, visible to the Traveller the Surprise is kept from.
      await tx.reminder.deleteMany({ where: { stopId } });
      // Its Items survive with no Stop, so each carries the Surprise itself and stays hidden from the same Travellers, Reminders and all.
      await tx.item.updateMany({
        where: { stopId, surprisePlannerId: null },
        data: { surprisePlannerId: doomed!.surprisePlannerId, surpriseForIds: doomed!.surpriseForIds, surpriseRevealedAt: null },
      });
    }
    await tx.stop.delete({ where: { id: stopId } });
    await deleteOwnedCostsTx(
      tx,
      stop.tripId,
      cascadedAccommodations.map((a) => ({
        type: "ACCOMMODATION" as const,
        id: a.id,
        label: a.name ?? "Accommodation",
      })),
    );
    await cleanupTargetSideDataTx(tx, stop.tripId, "STOP", stopId);
    for (const acc of cascadedAccommodations) {
      await cleanupTargetSideDataTx(tx, stop.tripId, "ACCOMMODATION", acc.id);
    }
    // ADR 0073: the plan's remaining Stop, if it is now the only one, takes the Trip's dates.
    await scheduleLoneStopTx(tx, stop.tripId, "fill");
  });

  // A Surprise Stop deleted by its planner takes its Surprise with it, so its own line is unstamped.
  const surpriseOf = stop.surpriseOf?.id === stopId ? null : stop.surpriseOf;
  await recordPlanActivity({ tripId: stop.tripId, verb: "DELETED", entityType: "STOP", entityId: stopId, entityLabel: doomed?.name ?? "", surpriseOf });

  revalidateTrip(stop.tripId, "plan");
  return { success: true };
}

// ---------------------------------------------------------------------------
// previewStopDeletion
// ---------------------------------------------------------------------------

interface StopDeletionPreviewAccommodation {
  id: string;
  name: string;
  /** Whether this Accommodation holds a confirmation number — never the
   *  value itself (ARCH-DAT-4 / ARCH-TEN-7: confirmation numbers leak too
   *  easily; "holds a confirmation number" is exactly as motivating and
   *  strictly safer than showing it). */
  hasConfirmation: boolean;
}

interface StopDeletionPreviewCost {
  id: string;
  label: string | null;
  costMinor: number;
  currency: string;
}

export interface StopDeletionPreview {
  /** Accommodations that cascade-delete with the Stop. */
  accommodations: StopDeletionPreviewAccommodation[];
  /** Costs owned by those Accommodations that have never been paid — these
   *  are destroyed outright (deleteOwnedCostsTx converts ever-paid costs to
   *  a standalone OTHER cost instead, so they are not a loss and are not
   *  reported here). */
  unpaidCosts: StopDeletionPreviewCost[];
  /** Attachments on the Stop itself plus its cascaded Accommodations. */
  attachmentCount: number;
  /** Notes on the Stop itself plus its cascaded Accommodations. */
  noteCount: number;
}

export type StopDeletionPreviewResult = ActionResult<{ preview: StopDeletionPreview }>;

/**
 * Preview what deleting a Stop will destroy, so the confirm dialog can say
 * so (ARCH-DAT-4) instead of just "This can't be undone." Read-only —
 * mirrors deleteStop's own cascade (cascaded Accommodations, their unpaid
 * Costs, and the Stop's + those Accommodations' Attachments/Notes) without
 * performing it.
 *
 * Access-checked identically to deleteStop (ARCH-DAT-1b): owner-only, so a
 * Traveller who cannot delete the Stop also cannot see what deleting it
 * would destroy — the query below never runs for them.
 */
export async function previewStopDeletion(stopId: string): Promise<StopDeletionPreviewResult> {
  const stop = await requireStopAccess(stopId);

  const { user, membership } = await requireTripAccess(stop.tripId);
  if (!isTripOwnerOrAdmin(membership, user.email)) {
    return { success: false, errors: { _: ["Only the trip owner can preview a stop deletion."] } };
  }

  const accommodations = await db.accommodation.findMany({
    where: { stopId },
    select: { id: true, name: true, confirmation: true },
  });
  const accIds = accommodations.map((a) => a.id);

  // Mirrors deleteOwnedCostsTx's own everPaid predicate: a cost that has ever
  // been paid converts to an OTHER cost on delete rather than being
  // destroyed, so only the never-paid ones are a loss.
  const costs = accIds.length > 0
    ? await db.cost.findMany({
        where: { ownerType: "ACCOMMODATION", ownerId: { in: accIds } },
        select: { id: true, label: true, costMinor: true, currency: true, paidMinor: true, paidAt: true },
      })
    : [];
  const unpaidCosts: StopDeletionPreviewCost[] = costs
    .filter((c) => c.paidMinor === null && c.paidAt === null)
    .map((c) => ({ id: c.id, label: c.label, costMinor: c.costMinor, currency: c.currency }));

  // Attachment/Note counts: the Stop's own side-data plus each cascaded
  // Accommodation's — the same two target scopes cleanupTargetSideDataTx
  // wipes inside deleteStop's transaction (Items merely lose their stopId,
  // via schema onDelete: SetNull, so they and their side-data survive).
  const [stopAttachments, accAttachments, stopNotes, accNotes] = await Promise.all([
    db.attachment.count({ where: { targetType: "STOP", targetId: stopId } }),
    accIds.length > 0
      ? db.attachment.count({ where: { targetType: "ACCOMMODATION", targetId: { in: accIds } } })
      : Promise.resolve(0),
    db.note.count({ where: { targetType: "STOP", targetId: stopId } }),
    accIds.length > 0
      ? db.note.count({ where: { targetType: "ACCOMMODATION", targetId: { in: accIds } } })
      : Promise.resolve(0),
  ]);

  return {
    success: true,
    preview: {
      accommodations: accommodations.map((a) => ({
        id: a.id,
        name: a.name,
        hasConfirmation: a.confirmation !== null,
      })),
      unpaidCosts,
      attachmentCount: stopAttachments + accAttachments,
      noteCount: stopNotes + accNotes,
    },
  };
}

/**
 * Move a stop up or down in sortOrder by swapping with its adjacent neighbour.
 *
 * 'up' means decreasing sortOrder (towards the first stop in the list).
 * 'down' means increasing sortOrder (towards the last stop).
 *
 * If there is no adjacent stop in the given direction the action is a no-op.
 */
export async function moveStop(
  stopId: string,
  direction: "up" | "down",
): Promise<StopActionResult> {
  const stop = await requireStopAccess(stopId);

  // READ COMMITTED is sufficient here — the FOR UPDATE row lock is what serializes concurrent reorders.
  const moved = await db.$transaction(async (tx) => {
    // Lock the trip's stops. A concurrent reorder blocks here until we commit,
    // then re-reads the corrected order — closing the read-then-swap race
    // (ADR 0007: canonical full-plan lock, acquired in id order via lockPlanStopsTx).
    const siblings = await lockPlanStopsTx(tx, stop.tripId);

    const idx = siblings.findIndex((s) => s.id === stopId);
    if (idx === -1) return false; // stop vanished mid-flight — nothing to do

    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return false; // no neighbour — no-op

    const current = siblings[idx];
    const neighbour = siblings[swapIdx];

    await tx.stop.update({
      where: { id: current.id },
      data: { sortOrder: neighbour.sortOrder },
    });
    await tx.stop.update({
      where: { id: neighbour.id },
      data: { sortOrder: current.sortOrder },
    });
    return true;
  });

  if (moved) {
    const named = await db.stop.findUnique({ where: { id: stopId }, select: { name: true } });
    await recordPlanActivity({
      tripId: stop.tripId,
      verb: "UPDATED",
      entityType: "STOP",
      entityId: stopId,
      entityLabel: named?.name ?? "",
      changes: { summary: `Moved ${named?.name ?? "a stop"} ${direction === "up" ? "earlier" : "later"} in the route` },
    });
  }

  revalidateTrip(stop.tripId, "plan");
  return { success: true };
}

/**
 * Internal helper: apply new dates to an already-resolved stop.
 *
 * ADR 0038 collision-push: a date edit ripples ONLY on collision. Scheduled
 * stops after the edited one (in date order, not sortOrder) are pushed just
 * far enough to clear an overlap with the edited stop's new stay — a gap
 * absorbs the push and stops anything further downstream from moving. If the
 * edit instead creates an overlap with the PRECEDING stop, that stop is never
 * moved; the conflict is flagged on the edited stop itself. The edited stop's
 * own slotted Items/Accommodation (and every pushed follower's) ride along via
 * shiftStopPayloadTx, whose pre-images come back on `payload` for Undo.
 *
 * Callers are responsible for auth (requireStopAccess) and depart>=arrive
 * validation before calling this function.
 */
async function applyStopDates(
  stop: { id: string; tripId: string; sortOrder: number },
  dates: { arriveDate: string; departDate: string },
): Promise<StopActionResult> {
  const before = await db.stop.findUnique({
    where: { id: stop.id },
    select: { name: true, country: true, arriveDate: true, departDate: true, nights: true },
  });

  let changed: { id: string; arriveDate: string; departDate: string }[] = [];
  let conflicts: FlowConflict[] = [];
  const payload: PayloadShiftResult = { items: [], accommodations: [] };
  let grownTo: string | null = null;

  await db.$transaction(async (tx) => {
    // Lock the WHOLE plan's stops FOR UPDATE, in canonical id order, before
    // writing any dates (ADR 0007: every tx that writes a plan's Stop
    // ordering or dates takes this same lock — closes an ABBA deadlock
    // against the id-ordered canonical paths and the lost-update window on
    // the unlocked `others` read below).
    await lockPlanStopsTx(tx, stop.tripId);

    await tx.stop.update({
      where: { id: stop.id },
      data: { arriveDate: dates.arriveDate, departDate: dates.departDate },
    });
    if (before?.arriveDate) {
      const shifted = await shiftStopPayloadTx(
        tx, { id: stop.id, arriveDate: before.arriveDate }, dates.arriveDate, dates.departDate,
      );
      payload.items.push(...shifted.items);
      payload.accommodations.push(...shifted.accommodations);
    }

    // ADR 0038 collision-push: followers = scheduled stops after the edited
    // stop in date order; each moves only as far as needed (gaps absorb).
    const others = (await tx.stop.findMany({
      where: { tripId: stop.tripId, id: { not: stop.id }, arriveDate: { not: null } },
      select: { id: true, name: true, arriveDate: true, departDate: true, sortOrder: true, pinned: true },
    })) as Array<{ id: string; name: string; arriveDate: string; departDate: string; sortOrder: number; pinned: boolean }>;
    others.sort(compareScheduled);

    const preceding = others.filter((s) => s.arriveDate < dates.arriveDate).pop();
    if (preceding && preceding.departDate > dates.arriveDate) {
      conflicts.push({
        stopId: stop.id,
        message: `These dates overlap ${preceding.name}'s stay (until ${preceding.departDate}).`,
      });
    }

    const followers = others.filter((s) => s.arriveDate >= dates.arriveDate);
    const pushed = collisionPush(followers, dates.departDate);
    conflicts = conflicts.concat(pushed.conflicts);
    const preById = new Map(others.map((s) => [s.id, s]));
    for (const r of pushed.results) {
      const pre = preById.get(r.id)!;
      await tx.stop.update({ where: { id: r.id }, data: { arriveDate: r.arriveDate, departDate: r.departDate } });
      const shifted = await shiftStopPayloadTx(tx, { id: r.id, arriveDate: pre.arriveDate }, r.arriveDate, r.departDate);
      payload.items.push(...shifted.items);
      payload.accommodations.push(...shifted.accommodations);
    }
    changed = pushed.results.map((r) => ({ id: r.id, arriveDate: r.arriveDate, departDate: r.departDate }));

    // F4: the soft end grows to cover the plan home (never shrinks).
    grownTo = await growTripEndTx(tx, stop.tripId);
  });

  await recordUpdate("STOP", {
    tripId: stop.tripId,
    entityId: stop.id,
    before,
    after: { ...before, arriveDate: dates.arriveDate, departDate: dates.departDate },
  });

  revalidateTrip(stop.tripId, "plan", ...tripWindowScopes(grownTo));
  return { success: true, conflicts, changed, payload };
}

/**
 * Set the arrive/depart dates on a stop and ripple forward through
 * contiguous following dated non-pinned stops.
 */
export async function setStopDates(
  stopId: string,
  dates: { arriveDate: string; departDate: string },
): Promise<StopActionResult> {
  if (dates.departDate < dates.arriveDate) {
    return { success: false, errors: { departDate: ["Depart date must be on or after arrive date"] } };
  }
  const stop = await requireStopAccess(stopId);
  return applyStopDates(stop, dates);
}

// ---------------------------------------------------------------------------
// firmUpSegment
// ---------------------------------------------------------------------------

export interface FirmUpSegmentArgs {
  tripId: string;
  anchorDate?: string;
}

/**
 * Date all rough stops in the trip.
 * Anchor = depart of nearest preceding scheduled stop, else trip.startDate, else args.anchorDate.
 * Geocodes each newly-dated stop (best-effort, for coords) and sets timezone.
 */
export async function firmUpSegment(args: FirmUpSegmentArgs): Promise<StopActionResult> {
  const { tripId } = args;
  await requirePlanAccess(tripId);

  const [trip, rawStops] = await Promise.all([
    db.trip.findUnique({ where: { id: tripId }, select: { startDate: true, endDate: true } }),
    db.stop.findMany({
      where: { tripId },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        sortOrder: true,
        nights: true,
        pinned: true,
        arriveDate: true,
        departDate: true,
        timezone: true,
        name: true,
        country: true,
        lat: true,
        lng: true,
      },
    }),
  ]);
  // ADR 0038: flow follows canonical plan order (dates rule for scheduled
  // stops), not raw sortOrder — matters for both the anchor walk-back below
  // and the order rough segment members flow in.
  const stops = orderPlanStops(rawStops);

  const segment = stops.filter((s) => !s.arriveDate);
  if (segment.length === 0) {
    revalidateTrip(tripId, "plan");
    return { success: true };
  }

  const firstIdx = stops.findIndex((s) => s.id === segment[0].id);
  let anchor: string | null = null;
  for (let i = firstIdx - 1; i >= 0; i--) {
    if (stops[i].departDate) { anchor = stops[i].departDate; break; }
  }
  anchor = anchor ?? trip?.startDate ?? args.anchorDate ?? null;
  if (!anchor) {
    return { success: false, errors: { anchorDate: ["Pick a start date for this leg. The trip has no dates yet."] } };
  }

  const { results, conflicts } = flowDates(
    segment.map((s) => ({ id: s.id, nights: s.nights, pinned: false, arriveDate: null, departDate: null })),
    anchor,
  );

  const tripTz = stops.find((s) => s.timezone)?.timezone ?? "UTC";
  const segById = Object.fromEntries(segment.map((s) => [s.id, s]));
  for (const r of results) {
    const s = segById[r.id];
    // ADR 0069: a Stop that already has coordinates keeps them (only its
    // dates/timezone are written); only an unlocated one is looked up.
    const located = s.lat != null && s.lng != null;
    const coords = located ? null : await geocodePlaceDetailed([s.name, s.country].filter(Boolean).join(", "));
    const timezone = s.timezone ?? tripTz;
    const previousArrive = s.arriveDate;
    await db.stop.update({
      where: { id: r.id },
      data: {
        arriveDate: r.arriveDate,
        departDate: r.departDate,
        timezone,
        ...(coords ? { lat: coords.lat, lng: coords.lng, countryCode: coords.countryCode ?? null, region: coords.region ?? null, placeId: coords.placeId } : {}),
      },
    });
    // ADR 0038: if this stop had a prior arrive date and the flowed dates
    // actually moved it, its slotted Items/Accommodation ride along. A
    // previously-rough stop (no prior arrive) has nothing to offset from.
    if (previousArrive && (previousArrive !== r.arriveDate || s.departDate !== r.departDate)) {
      await shiftStopPayloadTx(db, { id: r.id, arriveDate: previousArrive }, r.arriveDate, r.departDate);
    }
  }

  // Grow the trip's window to cover the freshly-dated segment. Without this any
  // stop dated past the current endDate silently drops out of every dated view
  // (calendar/day/today/print/share) and the budget. Only set startDate when it
  // was null (a date-less trip firmed up for the first time) — never move an
  // existing start; the end grows by the one soft-end rule (F4), never shrinks.
  let grownTo: string | null = null;
  if (!trip?.startDate) {
    // A Rough month falls away once the Trip has a start date (CONTEXT.md).
    await db.trip.update({ where: { id: tripId }, data: { startDate: results[0].arriveDate, roughMonth: null } });
  }
  grownTo = await growTripEndTx(db, tripId);

  const firstArrive = results[0].arriveDate;
  const lastDepart = results[results.length - 1].departDate;
  const n = results.length;
  await recordPlanActivity({
    tripId,
    verb: "UPDATED",
    entityType: "STOP",
    entityId: segment[0].id,
    entityLabel: segment[0].name ?? "",
    changes: { summary: `Firmed up ${n} ${n === 1 ? "stop" : "stops"} · ${formatLongDate(firstArrive)} – ${formatLongDate(lastDepart)}` },
  });


  revalidateTrip(tripId, "plan", ...tripWindowScopes(grownTo));
  return { success: true, conflicts };
}

// ---------------------------------------------------------------------------
// firmUpTrip — date EVERY rough stop across the whole trip in one action
// ---------------------------------------------------------------------------

/**
 * Date every rough stop across the whole trip, flowing from the trip start date
 * (or a caller anchor, or the earliest scheduled arrival) in stop order.
 * Scheduled and Pinned stops are fixed boundaries it flows around; conflicts are
 * surfaced (pins are never overwritten). Grows the trip window. Best-effort geocode per dated stop.
 */
export async function firmUpTrip(tripId: string, anchorDate?: string): Promise<StopActionResult> {
  await requirePlanAccess(tripId);

  const [trip, stops] = await Promise.all([
    db.trip.findUnique({ where: { id: tripId }, select: { startDate: true, endDate: true } }),
    db.stop.findMany({
      where: { tripId },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, sortOrder: true, nights: true, pinned: true,
        arriveDate: true, departDate: true, timezone: true, name: true, country: true, lat: true, lng: true,
      },
    }),
  ]);
  // ADR 0038: no orderPlanStops wrap needed here — planTripFirmUp orders its
  // input canonically (dates rule) internally, so the invariant lives in one
  // place (lib/firm-up.ts) rather than being duplicated at each call site.

  const rough = stops.filter((s) => !s.arriveDate);
  if (rough.length === 0) {
    revalidateTrip(tripId, "plan");
    return { success: true };
  }

  const earliestScheduled = stops.reduce<string | null>(
    (min, s) => (s.arriveDate && (min === null || s.arriveDate < min) ? s.arriveDate : min),
    null,
  );
  const anchor = trip?.startDate ?? anchorDate ?? earliestScheduled ?? null;
  if (!anchor) {
    return { success: false, errors: { anchorDate: ["Set a start date for the trip first."] } };
  }

  const { results, conflicts } = planTripFirmUp(stops, anchor);

  const tripTz = stops.find((s) => s.timezone)?.timezone ?? "UTC";
  const stopById = Object.fromEntries(stops.map((s) => [s.id, s]));
  for (const r of results) {
    const s = stopById[r.id];
    // ADR 0069: skip located Stops; only an unlocated one is looked up.
    const located = s.lat != null && s.lng != null;
    const coords = located ? null : await geocodePlaceDetailed([s.name, s.country].filter(Boolean).join(", "));
    const previousArrive = s.arriveDate;
    await db.stop.update({
      where: { id: r.id },
      data: {
        arriveDate: r.arriveDate,
        departDate: r.departDate,
        timezone: s.timezone ?? tripTz,
        ...(coords ? { lat: coords.lat, lng: coords.lng, countryCode: coords.countryCode ?? null, region: coords.region ?? null, placeId: coords.placeId } : {}),
      },
    });
    // ADR 0038: if this stop had a prior arrive date and the flowed dates
    // actually moved it, its slotted Items/Accommodation ride along. A
    // previously-rough stop (no prior arrive) has nothing to offset from.
    if (previousArrive && (previousArrive !== r.arriveDate || s.departDate !== r.departDate)) {
      await shiftStopPayloadTx(db, { id: r.id, arriveDate: previousArrive }, r.arriveDate, r.departDate);
    }
  }

  // Grow the trip window: only set startDate when it was null; the end grows
  // by the one soft-end rule (F4), never shrinks.
  let grownTo: string | null = null;
  if (!trip?.startDate) {
    // A Rough month falls away once the Trip has a start date (CONTEXT.md).
    await db.trip.update({ where: { id: tripId }, data: { startDate: anchor, roughMonth: null } });
  }
  grownTo = await growTripEndTx(db, tripId);

  await recordPlanActivity({
    tripId,
    verb: "UPDATED",
    entityType: "STOP",
    entityId: rough[0].id,
    entityLabel: rough[0].name ?? "",
    changes: { summary: `Dated ${rough.length} ${rough.length === 1 ? "stop" : "stops"} from ${formatLongDate(anchor)}` },
  });

  revalidateTrip(tripId, "plan", ...tripWindowScopes(grownTo));
  return { success: true, conflicts };
}

// ---------------------------------------------------------------------------
// toggleStopPin, makeStopRough
// ---------------------------------------------------------------------------

/**
 * Toggle the pinned state of a stop.
 * Only stops with dates can be pinned.
 */
export async function toggleStopPin(stopId: string): Promise<StopActionResult> {
  const stop = await requireStopAccess(stopId);
  if (!stop.arriveDate) {
    return { success: false, errors: { pinned: ["Only a stop with dates can be pinned."] } };
  }
  await auditedUpdate("STOP", db.stop, stopId, { pinned: !stop.pinned });
  revalidateTrip(stop.tripId, "plan");
  return { success: true };
}

/**
 * Convert a scheduled stop back to rough, preserving the nights duration.
 */
export async function makeStopRough(stopId: string): Promise<StopActionResult> {
  const stop = await requireStopAccess(stopId);
  const nights =
    stop.arriveDate && stop.departDate
      ? nightsBetween(stop.arriveDate, stop.departDate)
      : (stop.nights ?? 1);

  const before = await db.stop.findUnique({
    where: { id: stopId },
    select: { name: true, arriveDate: true, departDate: true, pinned: true, nights: true },
  });

  try {
    await db.$transaction(async (tx) => {
      await tx.stop.update({
        where: { id: stopId },
        data: { arriveDate: null, departDate: null, timezone: null, pinned: false, nights },
      });
      // ADR 0073: a dated Trip's only Stop cannot be rough — the rule undoing
      // the write means it is refused, and the transaction rolls back.
      if (await scheduleLoneStopTx(tx, stop.tripId, "fill")) throw new LoneStopRoughRefused();
    });
  } catch (e) {
    if (e instanceof LoneStopRoughRefused) return fail({ _: [LONE_STOP_ROUGH_REFUSED] });
    throw e;
  }

  await recordUpdate("STOP", {
    tripId: stop.tripId,
    entityId: stopId,
    before,
    after: { ...before, arriveDate: null, departDate: null, pinned: false, nights },
  });

  revalidateTrip(stop.tripId, "plan");
  return { success: true };
}

/**
 * Update the free-text notes on a stop.
 * Trims whitespace; stores null when the trimmed string is empty.
 */
export async function setStopNotes(stopId: string, notes: string): Promise<StopActionResult> {
  const stop = await requireStopAccess(stopId);
  const trimmed = notes.trim();
  await auditedUpdate("STOP", db.stop, stopId, { notes: trimmed === "" ? null : trimmed });
  revalidateTrip(stop.tripId, "plan");
  return { success: true };
}

export async function setStopLocalTravelMode(stopId: string, mode: "DRIVE" | "TRANSIT" | "WALK" | null): Promise<StopActionResult> {
  const stop = await requireStopAccess(stopId);
  const parsed = localTravelModeSchema.safeParse({ localTravelMode: mode });
  if (!parsed.success) return validationResult(parsed.error);
  await auditedUpdate("STOP", db.stop, stopId, parsed.data);
  revalidateTrip(stop.tripId, "plan");
  return { success: true };
}

/**
 * Set the number of nights for a stop.
 *
 * - Rough stops: writes the `nights` field directly.
 * - Scheduled stops: recomputes `departDate` from `arriveDate + nights` and
 *   delegates to `setStopDates` (inheriting its ripple + conflict logic).
 */
export async function setStopNights(stopId: string, nights: number): Promise<StopActionResult> {
  if (!Number.isInteger(nights) || nights < 0 || nights > 366) {
    return { success: false, errors: { nights: ["Nights must be between 0 and 366"] } };
  }
  const stop = await requireStopAccess(stopId);
  if (stop.arriveDate) {
    const departDate = addDays(stop.arriveDate, nights);
    return applyStopDates(stop, { arriveDate: stop.arriveDate, departDate });
  }
  await auditedUpdate("STOP", db.stop, stopId, { nights });
  revalidateTrip(stop.tripId, "plan");
  return { success: true };
}

/**
 * Reorder stops to an explicit new order (drag-and-drop). Rewrites global
 * sortOrder = index for every stop (rough or scheduled).
 * After the positional writes, reflows ONLY the span between the moved
 * stop(s)' old and new chronological positions via reflowSpanTx, preserving
 * gaps elsewhere (ADR 0038). Returns the reflow payload so Task 10 can build
 * the "X stops shifted" undo toast.
 * Locked FOR UPDATE to serialise with moveStop/other reorders (cf. ADR 0007).
 *
 * @param movedStopIds  The actively dragged stop(s), used by spanReflow to
 *                       decide lead-in gaps within the affected span.
 */
export async function reorderStops(
  tripId: string,
  items: { id: string }[],
  movedStopIds?: string[],
): Promise<ReorderResult> {
  // Access first, before any row is read — an empty reorder is no shortcut past it.
  await requireTripAccess(tripId);
  if (items.length === 0) return { success: true, changed: [], conflicts: [] };

  const ids = items.map((i) => i.id);

  let changed: { id: string; arriveDate: string; departDate: string }[] = [];
  let conflicts: FlowConflict[] = [];
  let payload: PayloadShiftResult = { items: [], accommodations: [] };
  let grownTo: string | null = null;

  try {
    await db.$transaction(async (tx) => {
      // Lock the WHOLE plan's stops FOR UPDATE, in canonical id order, to
      // serialise concurrent reorders (ADR 0007 — never just the dragged ids).
      const lockedRows = await lockPlanStopsTx(tx, tripId);
      const byId = new Map(lockedRows.map((r) => [r.id, r]));

      // Every id must exist in the locked (plan-scoped) set. The query is
      // already tripId-scoped, so a passed-in id that isn't in this plan
      // simply won't appear here — no separate tripId check needed.
      for (const id of ids) {
        const r = byId.get(id);
        if (!r) throw new Error("STOP_NOT_IN_TRIP");
      }

      // Write sortOrder for ALL stops (both rough and scheduled — ADR 0021).
      for (let idx = 0; idx < items.length; idx++) {
        const it = items[idx];
        await tx.stop.update({
          where: { id: it.id },
          data: { sortOrder: idx },
        });
      }

      // ADR 0038: reflow only the span between the moved stop(s)' old and new
      // chronological positions and shift its payload, via reflowSpanTx.
      const reflow = await reflowSpanTx(tx, tripId, new Set(movedStopIds ?? []));
      changed = reflow.changed;
      conflicts = reflow.conflicts;
      payload = reflow.payload;
      grownTo = reflow.grownTo;
    });
  } catch (e) {
    if (e instanceof Error && e.message === "STOP_NOT_IN_TRIP") {
      return { success: false, errors: { id: ["One or more stops aren't part of this trip."] } };
    }
    throw e;
  }

  revalidateTrip(tripId, "plan", ...tripWindowScopes(grownTo));
  return { success: true, changed, conflicts, payload };
}

/**
 * Restore stops to an explicit pre-drag snapshot (the Undo of a scheduled
 * reorder — ADR 0021). Unlike reorderStops this performs NO reflow: it writes
 * each entry's sortOrder, arriveDate and departDate VERBATIM so a
 * drag is reverted exactly — order AND dates. Runs inside a
 * FOR UPDATE-locked transaction (ADR 0007).
 *
 * @param entries  Snapshot captured before the drag: every affected stop's
 *                 id + sortOrder + arrive/departDate.
 * @param payload  ADR 0038: pre-image Item dates / Accommodation check-in-out
 *                 to restore verbatim alongside the stops (the Undo of a
 *                 payload shift caused by the drag being reverted). An Item
 *                 entry may also carry the `stopId` it was owned by, which an
 *                 ADR 0055 re-file supplies so Undo puts its Cost back on the
 *                 Budget line it came from; without one only the date is
 *                 written, exactly as before.
 */
export async function restoreStops(
  entries: { id: string; sortOrder: number; arriveDate: string | null; departDate: string | null }[],
  payload?: { items: { id: string; date: string | null; stopId?: string | null }[]; accommodations: { id: string; checkIn: string; checkOut: string }[] },
): Promise<StopActionResult> {
  if (entries.length === 0) return { success: true };

  const ids = entries.map((e) => e.id);

  // Resolve the trip from the stops being restored (mirrors reorderStops).
  const rows = await db.stop.findMany({
    where: { id: { in: ids } },
    select: { id: true, tripId: true },
  });
  if (rows.length === 0) {
    return { success: false, errors: { id: ["No matching stops to restore."] } };
  }
  const tripIds = new Set(rows.map((r) => r.tripId));
  if (tripIds.size > 1) {
    return { success: false, errors: { id: ["Stops in a restore must all belong to the same trip."] } };
  }
  const tripId = rows[0].tripId;

  const { user } = await requirePlanAccess(tripId);

  // ARCH-TEN-1: the guard above authorised the Stops' Trip only — the payload
  // names Items and Accommodations by id alone, so without this every
  // authenticated Traveller could rewrite another tenancy's rows via Undo.
  // Verify ownership BEFORE the transaction so a rejected call writes nothing.
  // Id lists are de-duplicated via Set before counting: Prisma's `in` filter
  // returns one row per DISTINCT id, so a payload that (harmlessly) names the
  // same id twice must not fail the length check meant to catch a missing row.
  const payloadItemIds = [...new Set((payload?.items ?? []).map((i) => i.id))];
  if (payloadItemIds.length > 0) {
    const owned = await db.item.findMany({
      where: { id: { in: payloadItemIds } },
      select: { id: true, tripId: true },
    });
    if (owned.length !== payloadItemIds.length || owned.some((i) => i.tripId !== tripId)) {
      return { success: false, errors: { id: ["Restore payload names items from another trip."] } };
    }
  }

  // ARCH-TEN-1 follow-up: an Item entry may also carry the Stop it is being
  // re-filed onto (ADR 0055's re-file Undo). That `stopId` is caller-supplied
  // too — validating only the Item's own tripId above would still let a
  // Traveller re-file their own (validated) Item onto another tenancy's Stop.
  const payloadStopIds = [
    ...new Set((payload?.items ?? []).map((i) => i.stopId).filter((id): id is string => !!id)),
  ];
  if (payloadStopIds.length > 0) {
    const owned = await db.stop.findMany({
      where: { id: { in: payloadStopIds } },
      select: { id: true, tripId: true },
    });
    if (owned.length !== payloadStopIds.length || owned.some((s) => s.tripId !== tripId)) {
      return { success: false, errors: { id: ["Restore payload re-files an item onto a stop from another trip."] } };
    }
    // CONTEXT.md Surprise: re-filing an Item onto a Stop the caller is
    // surprised by is refused like any other write into it.
    for (const stopId of payloadStopIds) {
      await requireOutsideSurprise(user.id, { stopId });
    }
  }

  const payloadAccIds = [...new Set((payload?.accommodations ?? []).map((a) => a.id))];
  if (payloadAccIds.length > 0) {
    // Accommodation carries tripId directly (prisma/schema.prisma) — no need
    // to join through Stop.
    const owned = await db.accommodation.findMany({
      where: { id: { in: payloadAccIds } },
      select: { id: true, tripId: true },
    });
    if (owned.length !== payloadAccIds.length || owned.some((a) => a.tripId !== tripId)) {
      return { success: false, errors: { id: ["Restore payload names accommodations from another trip."] } };
    }
  }

  // CONTEXT.md Surprise: a date is also the reveal key (the day after a
  // Surprise is over it reveals itself), so a Traveller surprised by a Stop
  // or Item could re-date it into the past through Undo and see inside. Every
  // restored Stop and payload Item is checked before any write, like any
  // other write into a Surprise. This reverses an earlier exemption for
  // ripple Undo: an Undo whose snapshot re-dates a Surprise the caller is
  // surprised by is now refused, though the planner and anyone not
  // surprised by it can still undo the same drag.
  for (const r of rows) {
    await requireOutsideSurprise(user.id, { stopId: r.id });
  }
  for (const itemId of payloadItemIds) {
    await requireOutsideSurprise(user.id, { itemId });
  }

  let grownTo: string | null = null;
  await db.$transaction(async (tx) => {
    // Lock the WHOLE plan's stops FOR UPDATE, in canonical id order, to
    // serialise with concurrent reorders (ADR 0007 — never a subset).
    await lockPlanStopsTx(tx, tripId);

    // Write every snapshotted field verbatim — no reflow, no derivation.
    // ARCH-TEN-5: scoped to this Trip and plan — a foreign id is simply not
    // found by this where, never written by bare id.
    for (const e of entries) {
      await tx.stop.update({
        where: { id: e.id, tripId },
        data: {
          sortOrder: e.sortOrder,
          arriveDate: e.arriveDate,
          departDate: e.departDate,
        },
      });
    }

    // ADR 0038: restore the payload's pre-image dates verbatim, same as stops.
    for (const item of payload?.items ?? []) {
      await tx.item.update({
        where: { id: item.id },
        // ADR 0055: an entry that names its owning Stop is the Undo of a
        // re-file, so put the Item back on it. A plain date restore emits the
        // same `{ date }` write it always did.
        data: { date: item.date, ...(item.stopId ? { stopId: item.stopId } : {}) },
      });
    }
    for (const acc of payload?.accommodations ?? []) {
      await tx.accommodation.update({ where: { id: acc.id }, data: { checkIn: acc.checkIn, checkOut: acc.checkOut } });
    }

    // F4: restored dates can reach past the end (never shrinks).
    grownTo = await growTripEndTx(tx, tripId);
  });

  revalidateTrip(tripId, "plan", ...tripWindowScopes(grownTo));
  return { success: true };
}
