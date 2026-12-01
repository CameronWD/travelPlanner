"use server";

import type { Route } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { validateUpload } from "@/lib/storage";
import { requireUser, requireTripAccess, isTripOwnerOrAdmin } from "@/lib/guards";
import { checkQuota } from "@/lib/storage-quota";
import { acceptSmallCover, saveCoverFiles, coverAspectOf } from "@/lib/cover-save";
import { buildDuplicatePlan } from "@/lib/duplicate-trip";
import { geocodePlaceDetailed } from "@/lib/geocode";
import { foundPlace, pickedPlace, placeForSave } from "@/lib/place-save";
import { resolveHomeTimezone } from "@/lib/tz-point";
import { assignTripSlug } from "@/lib/trip-slug-store";
import { tripPath } from "@/lib/trip-path";
import { INVITE_EXPIRY_MS } from "@/lib/invite-expiry";
import { todayISO } from "@/lib/dates";
import { roughStopRows, type RoughStopSeed } from "@/lib/new-trip/rough-stops";
import { routeStopsFromShare } from "@/server/actions/copy-route-from-share";
import { recordActivity } from "@/lib/activity-record";
import { homeTimezoneSummary } from "@/lib/activity";
import { refileHomeEndsTx } from "@/lib/home-timezone-refile";
import { growTripEndTx } from "@/server/actions/trip-window";
import { revealSurprisesPlannedBy } from "@/lib/surprise-sweep";
import { recomputeChapterSpans, scheduleLoneStopTx } from "@/server/actions/stop-flow";
import {
  createTripSchema,
  tripSchema,
  MAX_NEW_TRIP_STOPS,
  type CreateTripInput,
  type TripInput,
} from "@/lib/validations/trip";
import { type ActionResult, fail, formFail, validationResult } from "@/lib/action-result";
import { applyPatch, type Patch } from "@/lib/patch";
import { REAL_PLAN, WHAT_IF_PLANS_HIDDEN } from "@/lib/plan-scope";
import { revalidateTrip, revalidateTripsList } from "@/lib/revalidate";

export type CreateTripResult = ActionResult<{ tripId: string; href: Route }>;

/**
 * Server action: validate input, create a Trip, an owner TripMember and any
 * rough Stops for the current user in a transaction, and return the trip id
 * plus where the caller should navigate. Never calls redirect() itself — the
 * New trip flow navigates once its promise resolves, so it can play its
 * create motion first.
 *
 * Returns a typed error result on validation failure so the form can show
 * errors inline.
 */
export async function createTrip(
  input: CreateTripInput,
  coverFile?: File | null,
  coverSmallFile?: File | null,
): Promise<CreateTripResult> {
  const user = await requireUser();

  const parsed = createTripSchema.safeParse(input);
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  const {
    name,
    startDate,
    endDate,
    homeCurrency,
    homeName: rawHomeName,
    homeTimezone,
    roundTrip,
    roughMonth,
    homeLat,
    homeLng,
    homeCountryCode,
    homeRegion,
    homePlaceId,
    fromShareToken,
  } = parsed.data;

  let sharedRoute: Awaited<ReturnType<typeof routeStopsFromShare>> = null;
  if (fromShareToken) {
    sharedRoute = await routeStopsFromShare(fromShareToken);
    if (!sharedRoute) {
      return fail({ form: ["That share link isn't available any more. Start from scratch instead."] });
    }
  }
  // Never trust client-sent stops for a Route copy: rebuild them from the
  // public projection (spec §E.3), capped like typed places are.
  const stops: RoughStopSeed[] | undefined = sharedRoute
    ? sharedRoute.stops.slice(0, MAX_NEW_TRIP_STOPS).map((s) => ({
        name: s.name,
        country: s.country,
        lat: s.lat ?? undefined,
        lng: s.lng ?? undefined,
        placeId: s.placeId ?? undefined,
        nights: s.nights,
      }))
    : parsed.data.stops;

  let homeFields: {
    homeName: string;
    homeLat: number | null;
    homeLng: number | null;
    homeCountryCode: string | null;
    homeRegion: string | null;
    homePlaceId: string | null;
    homeTimezone: string | null;
  } | null = null;
  const trimmedHome = rawHomeName?.trim();
  const homePick = pickedPlace({ placeId: homePlaceId, lat: homeLat, lng: homeLng, countryCode: homeCountryCode, region: homeRegion });
  if (trimmedHome && homePick) {
    homeFields = {
      homeName: trimmedHome,
      homeLat: homePick.lat,
      homeLng: homePick.lng,
      homeCountryCode: homePick.countryCode,
      homeRegion: homePick.region,
      homePlaceId: homePick.placeId,
      homeTimezone: resolveHomeTimezone({ timezone: homeTimezone, lat: homePick.lat, lng: homePick.lng, countryCode: homePick.countryCode }),
    };
  } else if (trimmedHome) {
    const geo = await geocodePlaceDetailed(trimmedHome);
    const resolvedCountryCode = geo?.countryCode ?? null;
    homeFields = {
      homeName: trimmedHome,
      homeLat: geo?.lat ?? null,
      homeLng: geo?.lng ?? null,
      homeCountryCode: resolvedCountryCode,
      homeRegion: geo?.region ?? null,
      homePlaceId: geo?.placeId ?? null,
      homeTimezone: resolveHomeTimezone({ timezone: homeTimezone, lat: geo?.lat, lng: geo?.lng, countryCode: resolvedCountryCode }),
    };
  }

  // Never geocode while holding a transaction (ADR 0007) — locate every rough
  // Stop up front, before the trip is created.
  const located = stops?.length ? await locateRoughStops(stops) : [];
  const stopRows = roughStopRows(located, { startDate, endDate });

  const { trip, slug } = await db.$transaction(async (tx) => {
    const newTrip = await tx.trip.create({
      data: {
        name,
        startDate: startDate ?? null,
        endDate: endDate ?? null,
        homeCurrency,
        createdById: user.id,
        roughMonth: startDate ? null : (roughMonth ?? null),
        ...(homeFields ?? {}),
        ...(roundTrip !== undefined ? { roundTrip } : {}),
        ...(sharedRoute ? { sourceShareLinkId: sharedRoute.linkId } : {}),
      },
    });

    await tx.tripMember.create({
      data: {
        tripId: newTrip.id,
        userId: user.id,
        role: "owner",
      },
    });

    for (const row of stopRows) {
      await tx.stop.create({ data: { tripId: newTrip.id, ...row } });
    }
    // ADR 0073: a dated Trip's only Stop takes the Trip's dates.
    await scheduleLoneStopTx(tx, newTrip.id, null, "fill");

    const slug = await assignTripSlug(tx, newTrip.id, name);
    return { trip: newTrip, slug };
  });

  // Optional cover uploaded at creation time. A bad/oversized cover must never
  // fail trip creation — validate and skip silently on any problem.
  if (coverFile instanceof File && coverFile.size > 0) {
    const v = validateUpload({ mime: coverFile.type, size: coverFile.size });
    if (v.ok && coverFile.type.startsWith("image/")) {
      try {
        const small = await acceptSmallCover(coverSmallFile);

        // Quota (spec 2026-10-02 §B): a Trip cover creates no Attachment row,
        // so it counts only toward the global cap. Over quota: skip the
        // cover silently, same as any other cover problem here.
        const quota = await checkQuota({ tripId: null, size: coverFile.size + (small?.length ?? 0) });
        if (quota.ok) {
          const bytes = Buffer.from(await coverFile.arrayBuffer());
          const { key, smallKey } = await saveCoverFiles({
            tripId: trip.id,
            bytes,
            mime: coverFile.type,
            small,
            route: "server/actions/trips.ts#createTrip",
          });
          await db.trip.update({
            where: { id: trip.id },
            data: { coverImageKey: key, coverSmallKey: smallKey, coverAspect: coverAspectOf(bytes) },
          });
        }
      } catch {
        // Swallow — trip is already created; a missing cover is acceptable.
      }
    }
  }

  // A Route copy lands on the Plan to shape the copied Stops. Otherwise a
  // past trip with Stops goes to the Globe to see them land (Task 15).
  const isPast = !!endDate && endDate < todayISO();
  const href: Route = sharedRoute
    ? tripPath(slug, "/plan")
    : stopRows.length > 0 && isPast
      ? `/globe?added=${trip.id}`
      : tripPath(slug);
  revalidateTripsList();
  return { success: true, tripId: trip.id, href };
}

async function locateRoughStops(stops: RoughStopSeed[]) {
  const out: RoughStopSeed[] = [];
  for (const s of stops) {
    if (s.lat !== undefined && s.lng !== undefined) {
      out.push(s);
      continue;
    }
    // A Route copy carries the country; a bare name ("Paris") can land anywhere.
    const geo = await geocodePlaceDetailed([s.name, s.country].filter(Boolean).join(", "));
    out.push({ ...s, lat: geo?.lat, lng: geo?.lng, countryCode: s.countryCode ?? geo?.countryCode ?? undefined, region: geo?.region ?? undefined, placeId: geo?.placeId ?? undefined });
  }
  return out;
}

// ---------------------------------------------------------------------------
// updateTrip
// ---------------------------------------------------------------------------

/**
 * `homeTimezone` (updateTrip only): the Home zone the Trip now has, so a
 * form can show a zone the save re-derived (a rename re-locates the Home
 * base, F3) rather than the one it sent.
 */
export type UpdateTripResult = ActionResult<{ slug?: string; homeTimezone?: string | null }>;

type HomeCoordFields = { homeLat: number | null; homeLng: number | null; homeCountryCode: string | null; homeRegion: string | null; homePlaceId: string | null };

/**
 * Update a Trip (PATCH, ADR 0075): name, dates, Hard end date and home
 * currency merge onto the row; `homeName`, `homeTimezone` and `roundTrip`
 * already mean "absent = unchanged" below. A date sent as `null` or `""`
 * (the settings form's empty date input) is cleared.
 *
 * A save that changes `homeTimezone` keeps every Home-end Transport time at
 * the local time it showed, in the real plan and every Fork, in the same
 * transaction (ADR 0030 amendment 2026-10-16).
 *
 * Note: changing homeCurrency doesn't retro-convert already-snapshotted cost
 * rates (rateToHome on Cost rows). That's intentional — the budget page can
 * refresh rates explicitly when needed.
 */
export async function updateTrip(
  tripId: string,
  patch: Patch<TripInput>,
  opts: { renameHomeOnly?: boolean } = {},
): Promise<UpdateTripResult> {
  await requireTripAccess(tripId);

  // One read serves the merge, the home base diff and the date diff (ADR 0073).
  const before = await db.trip.findUnique({
    where: { id: tripId },
    select: {
      name: true, startDate: true, endDate: true, hardEndDate: true, homeCurrency: true,
      homeName: true, homeCountryCode: true, homeTimezone: true,
      homeAddress: true, homeAddressLat: true, homeAddressLng: true,
    },
  });
  if (!before) notFound();

  const parsed = tripSchema.safeParse(applyPatch<TripInput>(
    {
      name: before.name,
      startDate: before.startDate,
      endDate: before.endDate,
      hardEndDate: before.hardEndDate,
      homeCurrency: before.homeCurrency as TripInput["homeCurrency"],
    },
    patch,
  ));
  if (!parsed.success) {
    return validationResult(parsed.error);
  }

  const {
    name,
    startDate,
    endDate,
    hardEndDate,
    homeCurrency,
    homeName: rawHomeName,
    homeTimezone: rawHomeTimezone,
    roundTrip,
  } = parsed.data;
  const homePick = pickedPlace({
    placeId: parsed.data.homePlaceId,
    lat: parsed.data.homeLat,
    lng: parsed.data.homeLng,
    countryCode: parsed.data.homeCountryCode,
    region: parsed.data.homeRegion,
  });

  const datesChanged =
    (startDate ?? null) !== (before.startDate ?? null) ||
    (endDate ?? null) !== (before.endDate ?? null);

  const sentAddress = patch.homeAddress;
  let addressUpdate: { homeAddress: string | null; homeAddressLat: number | null; homeAddressLng: number | null } | null = null;
  if (sentAddress !== undefined) {
    const text = sentAddress?.trim() || null;
    if (text === null) {
      addressUpdate = { homeAddress: null, homeAddressLat: null, homeAddressLng: null };
    } else {
      const { place } = await placeForSave({
        text,
        pick: pickedPlace({ placeId: parsed.data.homeAddressPlaceId, lat: parsed.data.homeAddressLat, lng: parsed.data.homeAddressLng }),
        before: { text: before.homeAddress, place: { lat: before.homeAddressLat, lng: before.homeAddressLng, countryCode: null, region: null, placeId: null } },
        lookUp: geocodePlaceDetailed,
      });
      if (place.lat == null || place.lng == null) {
        return { success: false, errors: { homeAddress: ["We couldn’t find that address. Check it and try again."] } };
      }
      addressUpdate = { homeAddress: text, homeAddressLat: place.lat, homeAddressLng: place.lng };
    }
  }

  // Home base update logic:
  //   - key absent (undefined)  → leave homeName + coords completely unchanged
  //   - explicit ""             → clear homeName + coords to null
  //   - non-empty, same as before → only update homeName, leave coords untouched
  //   - non-empty, changed      → geocode + set coords
  //   - non-empty with a pick   → the pick's coords, no geocode (renamed or not)

  // homeNameUpdate is the value we'll write to the DB, or the sentinel
  // SKIP_HOME_UPDATE when the key was absent.
  const SKIP_HOME_UPDATE = Symbol("SKIP_HOME_UPDATE");
  // KEEP_TIMEZONE: leave Trip.homeTimezone alone — the key is omitted from
  // the update payload entirely (spec A3's "unchanged (omit the key)" rows).
  const KEEP_TIMEZONE = Symbol("KEEP_TIMEZONE");

  let homeUpdate: typeof SKIP_HOME_UPDATE | {
    homeName: string | null;
    coordFields: HomeCoordFields | null;
  };

  // The zone to write, or KEEP_TIMEZONE to omit the key. Sent non-empty
  // always wins once a Home base exists before or after this save.
  let timezoneUpdate: string | null | typeof KEEP_TIMEZONE = KEEP_TIMEZONE;
  const sentTimezone = rawHomeTimezone && rawHomeTimezone.trim() !== "" ? rawHomeTimezone.trim() : undefined;

  if (rawHomeName === undefined) {
    // Key absent — do not touch the home base name/coords at all.
    homeUpdate = SKIP_HOME_UPDATE;
    // A Home base that already exists can still have its zone changed
    // directly (no rename). No Home base before (or after, since the key is
    // absent) means a sent zone has nothing to attach to — ignored.
    if (sentTimezone !== undefined && before.homeName) {
      timezoneUpdate = sentTimezone;
    }
  } else {
    const nextHomeName = rawHomeName.trim() !== "" ? rawHomeName.trim() : null;

    const nameChanged = nextHomeName !== null && nextHomeName !== before.homeName;
    const nameCleared = nextHomeName === null;

    let coordFields: HomeCoordFields | null = null;

    if (nameCleared) {
      // Explicitly clear the coords and the zone — a cleared Home base has
      // no timezone, regardless of anything sent alongside it.
      coordFields = { homeLat: null, homeLng: null, homeCountryCode: null, homeRegion: null, homePlaceId: null };
      timezoneUpdate = null;
    } else if (!opts.renameHomeOnly && (nameChanged || homePick)) {
      const geo = homePick ?? foundPlace(await geocodePlaceDetailed(nextHomeName!));
      coordFields = geo
        ? { homeLat: geo.lat, homeLng: geo.lng, homeCountryCode: geo.countryCode, homeRegion: geo.region, homePlaceId: geo.placeId }
        : { homeLat: null, homeLng: null, homeCountryCode: null, homeRegion: null, homePlaceId: null };

      if (sentTimezone !== undefined) {
        timezoneUpdate = sentTimezone;
      } else if (geo === null) {
        // Geocode failed — keep whatever zone the Trip already had rather
        // than forcing it to null.
        timezoneUpdate = KEEP_TIMEZONE;
      } else {
        // A rename re-locates the Home base: the zone at the new point,
        // else its country's (F3, ADR 0030 amended 2026-10-16). Neither
        // known: an unchanged country keeps the zone, a changed one clears it.
        const derived = resolveHomeTimezone({ lat: geo.lat, lng: geo.lng, countryCode: geo.countryCode });
        const countryChanged = (geo.countryCode ?? null) !== (before.homeCountryCode ?? null);
        timezoneUpdate = derived ?? (countryChanged ? null : KEEP_TIMEZONE);
      }
    } else if (sentTimezone !== undefined) {
      // Name unchanged, but a new zone was explicitly sent.
      timezoneUpdate = sentTimezone;
    }
    // Else: name unchanged, nothing sent → timezoneUpdate stays KEEP_TIMEZONE.

    homeUpdate = { homeName: nextHomeName, coordFields };
  }

  // Writing the zone the Trip already has is no change: omit it, so a
  // written homeTimezone always means the zone moved. A rename can move it
  // without one being sent (F3), so "did the Home zone change?" is
  // `timezoneUpdate !== KEEP_TIMEZONE`, not "was homeTimezone sent?".
  if (timezoneUpdate === (before.homeTimezone ?? null)) timezoneUpdate = KEEP_TIMEZONE;

  const update = {
    where: { id: tripId },
    data: {
      name,
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      hardEndDate: hardEndDate ?? null,
      // A Rough month falls away once the Trip has a start date (CONTEXT.md).
      ...(startDate ? { roughMonth: null } : {}),
      homeCurrency,
      ...(homeUpdate !== SKIP_HOME_UPDATE
        ? {
            homeName: homeUpdate.homeName,
            ...(homeUpdate.coordFields !== null ? homeUpdate.coordFields : {}),
          }
        : {}),
      ...(timezoneUpdate !== KEEP_TIMEZONE ? { homeTimezone: timezoneUpdate } : {}),
      ...(addressUpdate ?? {}),
      ...(roundTrip !== undefined ? { roundTrip } : {}),
    },
  };

  // F5 (ADR 0030 amendment 2026-10-16): the zone this save actually moves to,
  // whichever rule above picked it. Same-zone writes were already folded into
  // KEEP_TIMEZONE, so a written zone is always a move.
  const zoneMove =
    timezoneUpdate !== KEEP_TIMEZONE ? { from: before.homeTimezone ?? null, to: timezoneUpdate } : null;
  let homeEndsKept = 0;

  if (datesChanged || zoneMove) {
    await db.$transaction(async (tx) => {
      await tx.trip.update(update);
      // Home-end times keep their local time in the new zone — every Plan
      // (the Home base is trip-wide). After the zone write, in the same tx.
      if (zoneMove) homeEndsKept = await refileHomeEndsTx(tx, tripId, zoneMove.from, zoneMove.to);
      if (datesChanged) {
        // ADR 0073: new Trip dates pull the only Stop along, in the real plan and
        // every Fork (the lone-Stop count is per plan; Trip dates are trip-wide).
        const forks = await tx.fork.findMany({ where: { tripId }, select: { id: true } });
        for (const forkId of [null, ...forks.map((f) => f.id)]) {
          await scheduleLoneStopTx(tx, tripId, forkId, "follow");
        }
      }
      // F4: the return leg's landing, read in the new Home zone, may grow the
      // soft end — unless this save set the end date itself (CF-04). The
      // Settings form re-sends endDate on every save, so the test is
      // "unchanged", not "not sent": an end the Traveller just pulled in stays.
      if (zoneMove && (endDate ?? null) === (before.endDate ?? null)) await growTripEndTx(tx, tripId, null);
    });
  } else {
    await db.trip.update(update);
  }

  // Renaming re-derives the slug (ADR 0064). Re-deriving on every save is safe
  // and needs no extra read: an unchanged name maps to the slug this Trip
  // already owns (the store reuses own slugs), and a Trip created without one
  // during a deploy window gets one on its next save.
  const slug = await db.$transaction((tx) => assignTripSlug(tx, tripId, name));

  // One trip-level line for a Home timezone change (ADR 0030 amendment
  // 2026-10-16). "TRIP" isn't an ActivityEntityType; TRANSPORT is the closest
  // fit, as CHAPTER/FORK are for the toggles below. It names no Surprise thing.
  if (zoneMove) {
    await recordActivity({
      tripId,
      verb: "UPDATED",
      entityType: "TRANSPORT",
      entityId: null,
      entityLabel: "Home timezone",
      changes: homeTimezoneSummary(zoneMove.to, homeEndsKept > 0),
      surpriseOf: null,
    });
  }

  revalidateTrip(tripId, "trip");

  const homeTimezone = timezoneUpdate !== KEEP_TIMEZONE ? timezoneUpdate : (before.homeTimezone ?? null);
  return { success: true, slug, homeTimezone };
}

// ---------------------------------------------------------------------------
// setTripHardEndDate — focused write for the Plan overview's inline control
// ---------------------------------------------------------------------------

export type SetHardEndDateResult = ActionResult;

/**
 * Set or clear a trip's hard end date. Pass null/"" to clear. Validates the
 * date is on or after the start date. Advisory only — never changes scheduling.
 */
export async function setTripHardEndDate(
  tripId: string,
  hardEndDate: string | null,
): Promise<SetHardEndDateResult> {
  await requireTripAccess(tripId);

  const value = hardEndDate && hardEndDate.trim() !== "" ? hardEndDate.trim() : null;
  if (value !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return formFail("Date must be in YYYY-MM-DD format.");
    }
    const trip = await db.trip.findUnique({ where: { id: tripId }, select: { startDate: true } });
    if (!trip) {
      return formFail("Trip not found.");
    }
    if (trip.startDate && value < trip.startDate) {
      return formFail("Hard end date must be on or after the start date.");
    }
  }

  await db.trip.update({ where: { id: tripId }, data: { hardEndDate: value } });

  revalidateTrip(tripId, "trip");

  return { success: true };
}

// ---------------------------------------------------------------------------
// deleteTrip
// ---------------------------------------------------------------------------

export type DeleteTripResult = ActionResult;

/**
 * Soft-delete a trip (ADR 0067). Owner-only, plus any operator listed in
 * ADMIN_EMAILS who is already a member of the trip (ADR 0045) — membership
 * is still required.
 *
 * Stamps `Trip.deletedAt` rather than deleting the row: every list and
 * token-gated read already filters `deletedAt: null`, so the Trip
 * disappears everywhere except the owner's Recently deleted section, where
 * it can be restored for 30 days. Blob retention is NOT scheduled here —
 * scheduling it now would let the 35-day sweep destroy a restorable Trip's
 * files; the daily `/api/cron/purge-trips` workflow (lib/trip-purge.ts)
 * schedules blobs only when the row is actually hard-deleted, 30 days after
 * `deletedAt`. After stamping, redirects to /trips.
 */
export async function deleteTrip(tripId: string): Promise<DeleteTripResult> {
  const { user, membership } = await requireTripAccess(tripId);

  // Owner, or an operator listed in ADMIN_EMAILS. Membership is still
  // required — requireTripAccess above already notFound()s for non-members,
  // and an admin gets no bypass of it (ADR 0045).
  if (!isTripOwnerOrAdmin(membership, user.email)) {
    return formFail("Only the trip owner can delete the trip.");
  }

  await db.trip.update({ where: { id: tripId }, data: { deletedAt: new Date() } });

  revalidateTripsList();
  redirect("/trips");

  // Unreachable — redirect() throws, return satisfies the type.
  return { success: true };
}

// ---------------------------------------------------------------------------
// restoreTrip
// ---------------------------------------------------------------------------

export type RestoreTripResult = ActionResult<{ slug: string }>;

/**
 * Restore a Trip out of Recently deleted (ADR 0067). Clears `deletedAt` and
 * nothing else — Share links, Calendar feeds, membership and files come back
 * exactly as they were.
 *
 * Deliberately does NOT call `requireTripAccess`: that helper notFound()s for
 * a deleted Trip, which would make a deleted Trip impossible to restore.
 * Instead it looks up the caller's membership directly.
 */
export async function restoreTrip(tripId: string): Promise<RestoreTripResult> {
  const user = await requireUser();

  const membership = await db.tripMember.findFirst({
    where: { tripId, userId: user.id },
    select: { role: true },
  });

  if (!membership || !isTripOwnerOrAdmin(membership, user.email)) {
    return formFail("Only the trip owner can restore the trip.");
  }

  const trip = await db.trip.update({
    where: { id: tripId },
    data: { deletedAt: null },
    select: { slug: true },
  });

  revalidateTripsList();

  return { success: true, slug: trip.slug ?? tripId };
}

// ---------------------------------------------------------------------------
// duplicateTrip
// ---------------------------------------------------------------------------

export type DuplicateTripResult = ActionResult<{ tripId: string; slug: string }>;

/**
 * Duplicate a trip. Creates a new trip with the same structure but with all
 * dates reset to null (rough skeleton). The duplicator alone becomes the
 * owner; every other source member gets a pending Invite on the copy rather
 * than automatic membership (ARCH-ADR-1) — carrying the Traveller list over
 * as live membership bypassed the consent ADR 0017 requires. A source member
 * whose email can't be resolved is skipped outright: neither Invite nor
 * membership. (ADR 0018's "co-traveller memberships are copied as-is" claim
 * was superseded by its 2026-09-23 amendment on this branch.)
 *
 * Accommodations, costs, FX rates and all history are dropped per ADR-0018.
 */
export async function duplicateTrip(
  sourceTripId: string,
  newName: string,
): Promise<DuplicateTripResult> {
  const { user, membership } = await requireTripAccess(sourceTripId);

  // Owner, or an operator listed in ADMIN_EMAILS. Same shape as deleteTrip
  // above, and for the same reason (ADR 0045): the Danger zone card carries
  // Duplicate as well as Delete, and a *rendering* gate on the settings page
  // is not an authorization check — the server action is directly callable by
  // any member. Without this, a Traveller could mint a fully-owned copy of
  // someone else's trip, members and all.
  if (!isTripOwnerOrAdmin(membership, user.email)) {
    return formFail("Only the trip owner can duplicate the trip.");
  }

  // Forks are frozen (open-follow-ups, settled 2026-10-14); the copy is the
  // real plan and has no Forks.
  const source = await db.trip.findUnique({
    where: { id: sourceTripId },
    include: {
      members: { select: { userId: true, role: true } },
      chapters: { where: REAL_PLAN },
      stops: { where: REAL_PLAN },
      items: { where: REAL_PLAN },
      transports: { where: REAL_PLAN },
      checklistItems: true,
    },
  });
  if (!source) return formFail("Trip not found");

  // Resolve emails for every OTHER source member up front — the source of
  // truth for who gets invited to the copy. A member id that doesn't resolve
  // to a User (e.g. a deleted account) is skipped below rather than silently
  // granted membership.
  const otherMemberIds = source.members.map((m) => m.userId).filter((id) => id !== user.id);
  const otherUsers =
    otherMemberIds.length > 0
      ? await db.user.findMany({
          where: { id: { in: otherMemberIds } },
          select: { id: true, email: true },
        })
      : [];
  const emailByUserId = new Map(otherUsers.map((u) => [u.id, u.email]));

  const name = newName.trim() || `Copy of ${source.name}`;
  const plan = buildDuplicatePlan(
    {
      name: source.name,
      homeCurrency: source.homeCurrency,
      drivingWindingFactor: source.drivingWindingFactor,
      drivingAvgSpeedKph: source.drivingAvgSpeedKph,
      chapters: source.chapters,
      stops: source.stops,
      items: source.items.map((i) => ({ ...i })),
      transports: source.transports,
      checklistItems: source.checklistItems,
    },
    name,
    user.id,
  );

  const { trip: newTrip, slug } = await db.$transaction(async (tx) => {
    const trip = await tx.trip.create({ data: { ...plan.trip, createdById: user.id } });
    const slug = await assignTripSlug(tx, trip.id, name);

    // Owner = duplicator. Every OTHER source member gets a pending Invite on
    // the copy instead of an automatic TripMember row (ARCH-ADR-1) — this is
    // what restores the consent ADR 0017 already requires for membership.
    await tx.tripMember.create({ data: { tripId: trip.id, userId: user.id, role: "owner" } });
    for (const m of source.members) {
      if (m.userId === user.id) continue;
      const email = emailByUserId.get(m.userId);
      // No resolvable email: skip entirely rather than silently falling back
      // to membership.
      if (!email) continue;
      try {
        await tx.invite.create({
          data: {
            tripId: trip.id,
            // User.email itself is never normalised (it's whatever the OAuth
            // provider reported), so lowercase here — matching inviteToTrip
            // (server/actions/invites.ts) and the deleteMany lookups in
            // removeTripMember/leaveTrip below, which key on
            // email.toLowerCase(). A mixed-case Invite.email would never
            // auto-accept (lib/invites.ts lowercases too) and would never get
            // cleaned up by those deleteMany calls.
            email: email.toLowerCase(),
            token: crypto.randomUUID(),
            role: m.role,
            expiresAt: new Date(Date.now() + INVITE_EXPIRY_MS),
          },
        });
      } catch (err) {
        // (tripId, email) is unique, and a freshly-minted trip.id makes a
        // collision impossible in practice — but treat a P2002 as idempotent
        // success anyway, matching how inviteToGlobe handles the same race.
        if (!isUniqueConstraintError(err)) throw err;
      }
    }

    const chapterIdMap = new Map<string, string>();
    for (const c of plan.chapters) {
      const created = await tx.chapter.create({ data: { tripId: trip.id, ...c.data } });
      chapterIdMap.set(c.sourceId, created.id);
    }

    const stopIdMap = new Map<string, string>();
    for (const s of plan.stops) {
      const created = await tx.stop.create({
        data: { tripId: trip.id, chapterId: s.sourceChapterId ? chapterIdMap.get(s.sourceChapterId) ?? null : null, ...s.data },
      });
      stopIdMap.set(s.sourceId, created.id);
    }

    for (const it of plan.items) {
      await tx.item.create({
        data: { tripId: trip.id, stopId: it.sourceStopId ? stopIdMap.get(it.sourceStopId) ?? null : null, ...it.data },
      });
    }

    for (const t of plan.transports) {
      await tx.transport.create({
        data: {
          tripId: trip.id,
          fromStopId: t.sourceFromStopId ? stopIdMap.get(t.sourceFromStopId) ?? null : null,
          toStopId: t.sourceToStopId ? stopIdMap.get(t.sourceToStopId) ?? null : null,
          // The leg's slot on the copy, on the copy's own Stop (spec 2026-10-04 §D).
          anchorStopId: t.sourceAnchorStopId ? stopIdMap.get(t.sourceAnchorStopId) ?? null : null,
          ...t.data,
        },
      });
    }

    for (const c of plan.checklistItems) {
      await tx.checklistItem.create({ data: { tripId: trip.id, ...c.data } });
    }

    return { trip, slug };
  });

  // Note: "TRIP" is not a valid ActivityEntityType (valid: STOP, ITEM, TRANSPORT,
  // ACCOMMODATION, CHAPTER, COST, NOTE), so recordActivity is omitted here.
  // This is a best-effort concern that must never break the mutation.
  revalidateTripsList();
  return { success: true, tripId: newTrip.id, slug };
}

// ---------------------------------------------------------------------------
// setChaptersEnabled
// ---------------------------------------------------------------------------

export type SetChaptersEnabledResult = UpdateTripResult;

/**
 * Turn chapters on/off for a trip. Chapters are opt-in (spec 2026-08-24): off
 * by default for new trips, backfilled true for trips that already had
 * chapters (see the 20260824000000_chapters_enabled migration).
 *
 * Turning chapters back ON self-heals stale date bands (ADR 0021 §4) by
 * recomputing chapter spans for the real plan and every fork — chapters may
 * have kept changing underneath a hidden band while the toggle was off.
 * Turning chapters OFF only flips the flag; no data is touched.
 */
export async function setChaptersEnabled(tripId: string, enabled: boolean): Promise<SetChaptersEnabledResult> {
  await requireTripAccess(tripId);

  await db.$transaction(async (tx) => {
    await tx.trip.update({ where: { id: tripId }, data: { chaptersEnabled: enabled } });

    if (enabled) {
      // Bands may have gone stale while hidden — self-heal every plan (ADR 0021 §4).
      await recomputeChapterSpans(tx, tripId, null);
      const forks = await tx.fork.findMany({ where: { tripId }, select: { id: true } });
      for (const fork of forks) {
        await recomputeChapterSpans(tx, tripId, fork.id);
      }
    }
  });

  // "TRIP" isn't a valid ActivityEntityType (see the note in duplicateTrip
  // above); CHAPTER is the closest fit for this chapter-domain trip setting,
  // mirroring the bulk-summary pattern chapters.ts uses for trip-wide changes.
  await recordActivity({
    tripId,
    verb: "UPDATED",
    entityType: "CHAPTER",
    entityId: null,
    entityLabel: "",
    changes: { summary: enabled ? "Turned chapters on" : "Turned chapters off" },
  });

  revalidateTrip(tripId, "trip");

  return { success: true };
}

// ---------------------------------------------------------------------------
// setWhatsAroundEnabled
// ---------------------------------------------------------------------------

export type SetWhatsAroundEnabledResult = UpdateTripResult;

export async function setWhatsAroundEnabled(tripId: string, enabled: boolean): Promise<SetWhatsAroundEnabledResult> {
  await requireTripAccess(tripId);

  await db.trip.update({ where: { id: tripId }, data: { whatsAroundEnabled: enabled } });

  revalidateTrip(tripId, "trip");

  return { success: true };
}

// ---------------------------------------------------------------------------
// setPackingListsOpen
// ---------------------------------------------------------------------------

export async function setPackingListsOpen(tripId: string, open: boolean): Promise<UpdateTripResult> {
  await requireTripAccess(tripId);

  await db.trip.update({ where: { id: tripId }, data: { packingListsOpen: open } });

  // "TRIP" isn't a valid ActivityEntityType; CHECKLIST_ITEM is the closest fit
  // for this packing-domain trip setting, as CHAPTER is for setChaptersEnabled.
  await recordActivity({
    tripId,
    verb: "UPDATED",
    entityType: "CHECKLIST_ITEM",
    entityId: null,
    entityLabel: "",
    changes: { summary: open ? "made packing lists open" : "made packing lists private" },
  });

  revalidateTrip(tripId, "trip");
  revalidateTrip(tripId, "lists");

  return { success: true };
}

// ---------------------------------------------------------------------------
// setForksEnabled
// ---------------------------------------------------------------------------

export type SetForksEnabledResult = UpdateTripResult;

/**
 * Turn plan variants (Forks) on/off for a trip. Opt-in (spec 2026-09-26 B3):
 * off by default for new trips, backfilled true for trips that already had a
 * Fork (see the 20260927000004_trip_forks_enabled migration).
 *
 * Only the flag flips — no data is touched. Turning it off leaves every Fork
 * dormant (hidden, and `?plan=` ignored); turning it back on brings them back.
 */
export async function setForksEnabled(tripId: string, enabled: boolean): Promise<SetForksEnabledResult> {
  await requireTripAccess(tripId);
  if (enabled && WHAT_IF_PLANS_HIDDEN) return formFail("What-if plans are switched off.");

  await db.trip.update({ where: { id: tripId }, data: { forksEnabled: enabled } });

  // "TRIP" isn't a valid ActivityEntityType (see duplicateTrip above); FORK is
  // the closest fit for this Fork-domain trip setting, as CHAPTER is for
  // setChaptersEnabled.
  await recordActivity({
    tripId,
    verb: "UPDATED",
    entityType: "FORK",
    entityId: null,
    entityLabel: "",
    changes: { summary: enabled ? "Turned what-if plans on" : "Turned what-if plans off" },
  });

  // The Fork switcher lives in the trip layout and every fork-aware page reads
  // the flag, so revalidate the whole trip subtree.
  revalidateTrip(tripId, "trip");

  return { success: true };
}

// ---------------------------------------------------------------------------
// removeTripMember / leaveTrip
// ---------------------------------------------------------------------------
//
// CAVEAT (ARCH-DAT-1a): these are the first two actions in the codebase that
// mutate Trip membership. `requireTripAccess` is `cache()`-memoised per
// `tripId` for the lifetime of the request (see its doc comment in
// lib/guards.ts) — calling it again after the membership row is gone would
// silently return yesterday's (still-a-member) answer. So each action calls
// requireTripAccess exactly once, before the mutation, and never again.
// Anything that needs a post-mutation membership answer must query
// db.tripMember directly rather than go back through the guard.

export type RemoveTripMemberResult = ActionResult;

/**
 * Remove a Traveller from a trip. Owner-only (plus an ADMIN_EMAILS operator
 * who is already a member, ADR 0045) — same predicate as deleteTrip/
 * duplicateTrip/inviteToTrip. The trip's owner can never be removed — not by
 * themselves, and not by an admin operator either (I1) — because there is no
 * ownership-transfer feature, so an ownerless trip is stranded for good.
 *
 * Drops only the TripMember row — authored Journal entries, notes and
 * attachments keep their authorId FKs, so nothing orphans (ADR: content
 * survives the author leaving).
 *
 * Also deletes any still-pending Invite for the removed Traveller's email on
 * this trip. Without this, a stale Invite would silently put them back on
 * the trip the next time they sign in with that email (an Invite no longer
 * admits anyone to the deployment, but it still grants Trip access).
 * An already-accepted Invite (the historical record of how they joined) is
 * left alone, same as cancelInvite's convention.
 */
export async function removeTripMember(
  tripId: string,
  userId: string,
): Promise<RemoveTripMemberResult> {
  const { user, membership } = await requireTripAccess(tripId);

  if (!isTripOwnerOrAdmin(membership, user.email)) {
    return formFail("Only the trip owner can remove a traveller.");
  }

  if (userId === user.id && membership.role === "owner") {
    return formFail(
      "You can't remove yourself as the owner. The owner role can't be transferred to another traveller yet.",
    );
  }

  // The TARGET's role, not the caller's (final fix wave, I1). The gate above
  // admits an ADMIN_EMAILS operator, and the self-check just above protects
  // only the caller — so an admin who is not the owner could remove the
  // Trip's owner and strand the Trip permanently: with members but no owner,
  // nothing can ever delete it, duplicate it, invite to it, delete a Stop or
  // promote a fork again, and there is no ownership transfer to recover with.
  // The settings UI hides the control, but this repo's own principle
  // (server/actions/access-requests.ts) is that hiding a control is not
  // access control. Uncached, direct lookup for the same reason as the
  // email lookup below — see the CAVEAT above.
  const targetMembership = await db.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { role: true },
  });

  if (targetMembership?.role === "owner") {
    return formFail(
      "You can't remove the trip's owner. A trip with no owner could never be deleted, duplicated or invited to again.",
    );
  }

  // Uncached, direct lookup — deliberately not routed back through
  // requireTripAccess (see the CAVEAT above).
  const target = await db.user.findUnique({ where: { id: userId }, select: { email: true } });

  // Surprise (CONTEXT.md): nobody else could reveal their Surprises.
  await revealSurprisesPlannedBy(tripId, userId);
  await db.tripMember.deleteMany({ where: { tripId, userId } });
  await dropLeaversPacking(tripId, userId);

  if (target?.email) {
    await db.invite.deleteMany({
      where: { tripId, email: target.email.toLowerCase(), acceptedAt: null },
    });
  }

  revalidateTrip(tripId, "travellers");

  return { success: true };
}

async function dropLeaversPacking(tripId: string, userId: string) {
  await db.checklistItem.deleteMany({ where: { tripId, kind: "PACKING", ownerId: userId } });
  await db.checklistItem.updateMany({ where: { tripId, packedById: userId }, data: { packedById: null } });
}

export type LeaveTripResult = ActionResult;

/**
 * Leave a trip the current user is a member of. The owner cannot leave at
 * all: the Owner role does not transfer (CONTEXT.md), so a trip they left
 * would have no owner and no way back. Any other Traveller can leave freely.
 *
 * Deletes only the caller's own TripMember row (their authored content stays,
 * same as removeTripMember) and any still-pending Invite for their own email
 * on this trip, for the same re-admission reason removeTripMember does.
 *
 * Does NOT redirect server-side — it returns a typed result like the rest of
 * this file's non-redirecting actions, so the caller (client UI) can navigate
 * after a successful leave.
 */
export async function leaveTrip(tripId: string): Promise<LeaveTripResult> {
  const { user, membership } = await requireTripAccess(tripId);

  if (membership.role === "owner") {
    return formFail(
      "As the owner, you can't leave this trip. The owner role can't be transferred to another traveller yet.",
    );
  }

  // Surprise (CONTEXT.md): nobody else could reveal their Surprises.
  await revealSurprisesPlannedBy(tripId, user.id);
  await db.tripMember.deleteMany({ where: { tripId, userId: user.id } });
  await dropLeaversPacking(tripId, user.id);

  if (user.email) {
    await db.invite.deleteMany({
      where: { tripId, email: user.email.toLowerCase(), acceptedAt: null },
    });
  }

  revalidateTrip(tripId, "travellers");
  revalidateTripsList();

  return { success: true };
}

/**
 * True for a Prisma unique-constraint violation (P2002). Checked structurally
 * (by `code`) rather than via `instanceof` so it stays driver-adapter-agnostic
 * and trivially mockable in tests.
 *
 * NOTE: this helper is intentionally inlined here (and in lib/invites.ts,
 * lib/globe-invites.ts, server/actions/globe.ts) — consolidation into a
 * shared util is tracked separately.
 */
function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}
