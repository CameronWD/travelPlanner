import { Fragment, Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import type { Metadata, Route, Viewport } from "next";
import { db } from "@/lib/db";
import type { ShareScope, ShareSection, ShareStage } from "@/lib/share/view";
import {
  buildRouteListStops,
  groupDaysByStop,
  nextStopAfter,
  scheduledShareStops,
  shareMapFrame,
  shareSections,
  shareStage,
  shareTally,
  staticMapProgress,
  stopStatuses,
  tonightsStay,
} from "@/lib/share/view";
import { addDays, formatDayLabel, formatDayRange, formatWeekday, formatWeekdayLong, nightsBetween } from "@/lib/dates";
import { shareArrivalName, sharePlaceName } from "@/lib/share/place-name";
import { whereYouAre } from "@/lib/now-next";
import { buildItinerary } from "@/lib/itinerary";
import { loadDayTitles } from "@/lib/day-titles-loader";
import { RouteMapLoader as RouteMap } from "@/components/trip/route-map-loader";
import { cn } from "@/lib/cn";
import { stopDotClass } from "@/lib/stop-colours";
import type { RouteMapStop } from "@/components/trip/route-map";
import type { TransportMode } from "@/lib/enum-values";
import { homeMapPoint } from "@/lib/route-map";
import { staticMapUrl } from "@/lib/map/static-map";
import { mapsConfig, staticMapId } from "@/lib/map/google-config";
import { RouteMapPreview } from "@/components/trip/route-map-preview";
import { loadRouteLegPaths } from "@/lib/travel-times/read";
import { MAP_INK } from "@/lib/map/palette";
import { describePhase } from "@/lib/trip-phase";
import { todayISOInZone, currentTripTimezone, instantToZonedDateISO, instantToZonedTime } from "@/lib/tz";
import { journalWritableDates } from "@/lib/journal-window";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import { findShareLink, loadShareStops } from "@/lib/share/lookup";
import { sharePath } from "@/lib/share/address";
import { loadShareJournal } from "@/lib/share/journal";
import { loadShareSnacks } from "@/lib/share/snacks";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { mergePlanItems } from "@/lib/plan-items-merge";
import { cardsByDate } from "@/lib/share/journal-view";
import { shareTraveller } from "@/lib/share/share-traveller";
import { shareHrefs, shareRefParam } from "@/lib/share/ref";
import { shareMapChips } from "@/lib/trips/route-sketch";
import { UsageShareOpened } from "@/components/usage/usage-share-opened";
import { ShareTopBar } from "./share-top-bar";
import { TripCard } from "./trip-card";
import { tripCardView } from "@/lib/share/trip-card-view";
import { ShareWeather, type ShareWeatherInput } from "./share-weather";
import { WeatherCardSkeleton } from "@/components/weather/WeatherCardSkeleton";
import { RightNowCard, RightNowPanel, type RightNowNext, type RightNowPlace, type RightNowProps } from "./right-now-card";
import { ShareTally } from "./share-tally";
import { ShareRouteList } from "./share-route-list";
import { DayByDay, stopThumbs, type DayByDayStop } from "./day-by-day";
import { journeyDeparture, shareJourneys, shareRouteLegs } from "./share-leg";
import { rightNowMoment, type Moment } from "@/lib/share/right-now";
import { shareWhere } from "@/lib/share/where";
import { stopSummary } from "./stop-summary";
import { JournalEmpty, JournalPolaroids, buildJournalCards, type JournalPolaroidsProps } from "./journal-polaroids";
import { Lately } from "./lately";
import { buildLately } from "@/lib/share/lately";
import { ShareCta, ShareFooter } from "./share-cta";
import { ShareRefresh, ShareVisitProvider } from "./share-visit";
import { ShareVisitRecorder } from "@/components/share-visits/share-visit-recorder";
import { WrappedWayIn } from "@/components/wrapped/wrapped-way-in";
import { ShareReveal } from "./share-reveal";
import { SnackScoreboard } from "./snack-scoreboard";
import { buildShareRows, MODE_LABELS, type ShareRowModel } from "./share-rows";
import { transitRows } from "./transit-rows";
import { departureTitle, firstDeparture, realDeparture } from "./first-departure";
import { AfterPhotos } from "./after-photos";
import { AfterRoute } from "./after-route";
import { AfterTallyMap } from "./after-tally-map";
import { journeyPhotoGroups } from "./journey/journey-groups";

// ---------------------------------------------------------------------------
// Metadata — noindex so search engines don't index private trips
// ---------------------------------------------------------------------------

// Per request: a revoked link must stop at once (ADR 0051) and the stage /
// Right now must be current; cacheComponents is off, so segment config applies.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const shareLink = await findShareLink(token);
  return {
    title: { absolute: shareLink?.trip.name ?? "Shared itinerary" },
    robots: { index: false, follow: false },
  };
}

// Light-only until the share page has had its own dark pass (spec 2026-10-01
// §A): the root below forces the light tokens, the map is pinned light, and
// this pins the address bar light. Redundant while dark mode is parked app-wide
// (spec 2026-10-04 §F, DM-01), and kept so un-parking leaves this page as is.
// Sourced from lib/map/palette's MAP_INK (the only lib file allowed hex
// literals) rather than a literal here, per this directory's style ban on
// raw hex (share-style-bans.test.ts) — same value as the --background token.
export const viewport: Viewport = { themeColor: MAP_INK.light.paper };

// ---------------------------------------------------------------------------
// Desktop placement per stage. The DOM order is the mobile order
// (shareSections, SHARE.md §1); lg:order-* rebuilds the two-column rows.
// Below lg the Right now card is hidden: the same content rides inside the
// trip card as its panel (R1), rendered whenever this section is.
// The left item that shares a row with the plain route list sticks (spec 2026-10-02
// §F); that list now shows only where the merged route does not (all three
// switches off, or no scheduled Stops). The sticky box is an INNER wrapper of the grid cell, not the cell: a
// sticky grid item is bounded by the whole grid (it rode over The route at
// the page end, LA-135), whereas the wrapper's containing block is the cell,
// which stretches to its row — so the pin ends with the row. The wrapper is
// still outside ShareReveal, so the reveal's transform cannot break it.
// ---------------------------------------------------------------------------

const STICK = "lg:sticky lg:top-6";
const STICKY_SECTION: Partial<Record<ShareStage, ShareSection>> = { before: "hero", during: "map" };
const PLACEMENT: Record<ShareStage, Partial<Record<ShareSection, string>>> = {
  before: { hero: "lg:order-1", route: "lg:order-2 lg:row-span-2", map: "lg:order-3", days: "lg:order-4 lg:col-span-2", cta: "lg:order-5 lg:col-span-2" },
  during: { hero: "lg:order-1", "right-now": "max-lg:hidden lg:order-2", recent: "lg:order-3 lg:col-span-2", snacks: "lg:order-3 lg:col-span-2", map: "lg:order-4", route: "lg:order-5", days: "lg:order-6 lg:col-span-2", cta: "lg:order-7 lg:col-span-2" },
  // Spec 2026-12-04 R5: one full-width row each, in DOM order; the map sits inside the tally's row.
  after: { hero: "lg:col-span-2 lg:mx-auto lg:w-full lg:max-w-[880px]", journal: "lg:col-span-2", snacks: "lg:col-span-2", tally: "lg:col-span-2", route: "lg:col-span-2", days: "lg:col-span-2", cta: "lg:col-span-2" },
};

// ---------------------------------------------------------------------------
// Page — NO AUTH. Public read-only view via share token.
// Deliberately excludes: costs, budget, notes, confirmations.
// ---------------------------------------------------------------------------

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  // Resolve the token → trip. Invalid/revoked tokens show notFound.
  const shareLink = await findShareLink(token);

  if (!shareLink) notFound();

  const canonical = sharePath(shareLink.trip.name, shareLink.token);
  if (`/share/${token}` !== canonical) redirect(canonical as Route);

  const trip = shareLink.trip;
  const tripId = trip.id;
  // The public itinerary is a dated day-by-day projection; a date-less trip
  // has nothing dated to share yet.
  if (!trip.startDate || !trip.endDate) notFound();

  const scope: ShareScope = {
    includeAccommodation: shareLink.includeAccommodation,
    includeTransport: shareLink.includeTransport,
    includeDailyPlans: shareLink.includeDailyPlans,
  };

  // Surprise (CONTEXT.md, ADR 0051): a Share link shows every audience the
  // outside only, so it reads as a null viewer, surprised by every live
  // Surprise. A hidden Stop keeps its shell (name, dates); what is inside it
  // stays in the database. Share stops select no notes, so there is nothing
  // to mask on them, and no `surprise` view is attached to them. Items DO
  // carry one out of mergePlanItems (it names Travellers), but only until the
  // buildItinerary projection below, which copies the itinerary fields and
  // drops `surprise` — nothing on the public page receives or renders it.
  //
  // ADR 0051 floor: this page keeps its own dial-gated reads rather than
  // going through readPlan — an off dial means the corresponding query never
  // runs, so hidden data never leaves the database and no rendering bug can
  // leak it. NO costs, no notes, no confirmations are ever selected.
  const [v, stops] = await Promise.all([loadSurpriseVisibility(tripId, null), loadShareStops(tripId)]);
  // Spec 2026-10-13 D4 (ADR 0073): counts (hero, tally, "Use this route") and
  // the route list take every Stop, rough ones too; everything dated — day by
  // day, Right now, statuses, the clock, the map and the trip card — takes only
  // the scheduled ones.
  const scheduled = scheduledShareStops(stops);

  // Trip's own reference timezone and "today" (ADR 0010) — computed here,
  // ahead of the reads below, because the Journal section's "arrived days"
  // gate (spec L) needs it too.
  const timeZone = currentTripTimezone(scheduled, trip.homeTimezone);
  const todayISO = todayISOInZone(timeZone);
  const journalDates = journalWritableDates({
    startDate: trip.startDate,
    endDate: trip.endDate,
    today: todayISO,
  });

  // "Show who's going" (ADR 0051 amendment 2026-09-30): off means the member
  // query never runs. TRAVELLER_SELECT carries no email; never add it here.
  // With "Contact details" also on (spec 2026-10-02 §E) the select adds
  // exactly the two numbers — never bankDetails, the emergency contact or email.
  const contacts = shareLink.showTravellers && shareLink.includeContacts;

  // Journal ("How it's going", spec L / ADR 0051 amendment) — arrived Trip
  // days only, gated at the query itself: an off dial means no Journal call
  // runs at all, never mind what it'd return. `loadShareJournal`
  // (lib/share/journal.ts) filters hiddenFromShares in the `where`, so an
  // entry (photo and caption) an author marked "Keep off Share links" is
  // never selected into this page's props.
  //
  // One wave: every read that needs only the link, the Stops and `v`, at once.
  const [{ transports, legPaths }, accommodations, itemRows, dayTitles, members, journal, snackBoard] = await Promise.all([
    Promise.resolve(
      scope.includeTransport
      ? db.transport.findMany({
          where: { tripId },
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            mode: true,
            fromStopId: true,
            toStopId: true,
            depPlace: true,
            arrPlace: true,
            depAt: true,
            arrAt: true,
            // The flight or train number is the one Travel detail a public link carries.
            // reference (booking number), notes, carrier, seat, terminal, gate, coach and platform
            // are intentionally omitted — private
            serviceNumber: true,
            sortOrder: true,
            depIsHome: true,
            arrIsHome: true,
            // Server-only: read into times and the Connection line here. The one exception is the
            // Right now clock on a layover (S6) or a leg with no destination Stop (P17), which passes
            // the landing place's zone on purpose — never the Home zone.
            depTimezone: true,
            arrTimezone: true,
            depPlaceId: true,
            arrPlaceId: true,
            depLat: true,
            depLng: true,
            arrLat: true,
            arrLng: true,
          },
        })
      : [],
    ).then(async (transports) => ({
      transports,
      legPaths: await loadRouteLegPaths(scheduled, transports, homeMapPoint(trip)),
    })),
    scope.includeAccommodation
      ? db.accommodation.findMany({
          where: { tripId, ...v.where.accommodation },
          orderBy: { checkIn: "asc" },
          select: {
            id: true,
            stopId: true,
            name: true,
            address: true,
            checkIn: true,
            checkOut: true,
            checkInTime: true,
            checkOutTime: true,
            // confirmation intentionally omitted (private booking ref)
            // notes intentionally omitted
          },
        })
      : [],
    scope.includeDailyPlans
      ? db.item.findMany({
          // hiddenFromShares: false whatever the dials say (ADR 0051 floor) —
          // an Item marked hidden never reaches the public page, even when
          // includeDailyPlans is on. A Skipped Item did not happen, so no
          // share surface tells of it (CONTEXT.md Skipped).
          where: { tripId, hiddenFromShares: false, skipped: false, ...v.where.item },
          orderBy: [{ date: "asc" }, { sortOrder: "asc" }],
          select: {
            id: true,
            title: true,
            category: true,
            date: true,
            startTime: true,
            endTime: true,
            stopId: true,
            address: true,
            // link, booking, notes intentionally omitted
          },
        })
      : [],
    // Day titles (CONTEXT.md "Day title", Task 5, spec §H) — only when the
    // link's includeDailyPlans is on; never in the Calendar feed. Gated at the
    // query itself (never calling loadDayTitles at all), not just the render,
    // so an off dial never even fetches them.
    scope.includeDailyPlans
      ? loadDayTitles(
          // A hidden Surprise Stop's Day titles are inside it, so they are never read.
          scheduled
            .filter((s) => !v.hiddenStopIds.includes(s.id))
            .map((s) => ({ id: s.id, arriveDate: s.arriveDate, departDate: s.departDate })),
        )
      : new Map<string, { title: string; stopId: string }>(),
    shareLink.showTravellers
      ? db.tripMember.findMany({
          where: { tripId },
          orderBy: { createdAt: "asc" },
          select: contacts
            ? { travelNumber: true, user: { select: { ...TRAVELLER_SELECT, travellerDetails: { select: { mobile: true } } } } }
            : { user: { select: TRAVELLER_SELECT } },
        })
      : [],
    shareLink.includeJournal
      ? loadShareJournal(tripId, journalDates)
      : [],
    shareLink.includeJournal
      ? loadShareSnacks(tripId, token, { showPhoto: shareLink.showTravellers }, {
          stops: stops.filter((s) => s.arriveDate !== null),
          hiddenStopIds: v.hiddenStopIds,
        })
      : { snacks: [], chips: [] },
  ]);

  // A hidden Item keeps its slot as "Surprise" (the shared merge,
  // lib/plan-reads.ts), under the same dial and the same hiddenFromShares
  // floor as the real row. Real rows never select hiddenFromShares (the
  // where already holds the floor), so only a placeholder carries the flag.
  // Undated rows never reach the itinerary, so dropping them changes nothing.
  const items = scope.includeDailyPlans
    ? mergePlanItems(itemRows, v).filter(
        (i) => i.date !== null && !("hiddenFromShares" in i && i.hiddenFromShares),
      )
    : [];

  // Build itinerary projection (dates + entries only)
  const itinerary = buildItinerary({
    startDate: trip.startDate,
    endDate: trip.endDate,
    stops: scheduled.map((s) => ({
      id: s.id,
      name: s.name,
      country: s.country,
      timezone: s.timezone,
      arriveDate: s.arriveDate,
      departDate: s.departDate,
      sortOrder: s.sortOrder,
    })),
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      date: item.date,
      startTime: item.startTime,
      endTime: item.endTime,
      stopId: item.stopId,
      address: item.address,
    })),
    transports: transports.map((t) => ({
      id: t.id,
      mode: t.mode as TransportMode,
      fromStopId: t.fromStopId,
      toStopId: t.toStopId,
      depPlace: t.depPlace,
      arrPlace: t.arrPlace,
      depAt: t.depAt,
      arrAt: t.arrAt,
      depIsHome: t.depIsHome,
      arrIsHome: t.arrIsHome,
      depTimezone: t.depTimezone,
      arrTimezone: t.arrTimezone,
    })),
    accommodations: accommodations.map((a) => ({
      id: a.id,
      stopId: a.stopId,
      name: a.name,
      address: a.address,
      checkIn: a.checkIn,
      checkOut: a.checkOut,
      checkInTime: a.checkInTime,
      checkOutTime: a.checkOutTime,
    })),
    homeTimezone: trip.homeTimezone,
  });

  const travellers = members.map((m) =>
    shareTraveller(m.user, {
      token,
      showPhoto: true,
      ...(contacts && "travelNumber" in m
        ? { contacts: { mobile: (m.user as { travellerDetails?: { mobile: string | null } | null }).travellerDetails?.mobile ?? null, travelNumber: (m as { travelNumber: string | null }).travelNumber ?? null } }
        : {}),
    }),
  );

  const totalNights = nightsBetween(trip.startDate, trip.endDate);

  // Stage: which part of its life the trip is in (ADR 0010, SHARE.md §1),
  // from the trip's own reference timezone — the public page has no visitor clock.
  const phaseDesc = describePhase({
    startDate: trip.startDate,
    endDate: trip.endDate,
    today: todayISO,
  });
  const stage = shareStage(phaseDesc.phase);
  const now = new Date();

  const clockLegs = transports.map((t) => ({ id: t.id, fromStopId: t.fromStopId, toStopId: t.toStopId, depAt: t.depAt ? new Date(t.depAt) : null, arrAt: t.arrAt ? new Date(t.arrAt) : null }));
  const clockStopId = stage === "during" ? (whereYouAre(scheduled, clockLegs, now)?.stopId ?? null) : null;
  // A Home end has no Stop of its own (CONTEXT.md "Home base"): its zone is
  // the Trip's `homeTimezone` — used only to compute times here, never
  // rendered as its own field (the Share link is public).
  const endZone = (fallback: string) => (stopId: string | null, isHome: boolean | null | undefined, placeZone?: string | null) =>
    (isHome && trip.homeTimezone) || scheduled.find((s) => s.id === stopId)?.timezone || placeZone || fallback;

  // ── Right now (During) ──
  // `zone` needs the current Stop, which needs the moment, so the moment's ends fall back to the first Stop's zone.
  const momentZoneOfEnd = endZone(scheduled[0]?.timezone ?? timeZone);
  const shareTransports = transports.map((t) => ({ ...t, mode: t.mode as TransportMode }));
  const grouped = shareJourneys(shareTransports, scheduled.map((s) => s.id));
  const groupedIds = new Set([grouped.out, ...grouped.between, grouped.back].flat().map((t) => t.id));
  const journeys = [
    { fromHome: true, toHome: false, toStopId: scheduled[0]?.id ?? null, rows: grouped.out },
    ...grouped.between.map((rows, i) => ({ fromHome: false, toHome: false, toStopId: scheduled[i + 1].id, rows })),
    { fromHome: false, toHome: true, toStopId: null, rows: grouped.back },
    // A Transport no journey claims still reads as under way while it is.
    ...shareTransports.filter((t) => !groupedIds.has(t.id)).map((t) => ({ fromHome: false, toHome: false, toStopId: t.toStopId, rows: [t] })),
  ].filter((j) => j.rows.length > 0);
  const moment: Moment =
    stage === "during"
      ? rightNowMoment({
          now,
          todayISO,
          startDate: trip.startDate,
          endDate: trip.endDate,
          hasCurrentStop: clockStopId !== null,
          nextStopId: scheduled.find((s) => s.arriveDate >= todayISO)?.id ?? null,
          roundTrip: trip.roundTrip ?? false,
          journeys: journeys.map(({ rows, ...j }) => ({
            ...j,
            legs: rows.map((t) => ({
              id: t.id,
              depAt: t.depAt ? new Date(t.depAt) : null,
              arrAt: t.arrAt ? new Date(t.arrAt) : null,
              depDateISO: t.depAt ? instantToZonedDateISO(t.depAt, momentZoneOfEnd(t.fromStopId, t.depIsHome, t.depTimezone)) : null,
            })),
          })),
        })
      : { kind: "none" };
  const journeyOf = (legId: string | null) => journeys.find((j) => j.rows.some((r) => r.id === legId));
  // An unclaimed leg is a side trip while they are still based at a Stop: out of it, or back to it on a
  // later day than they first arrived. Into a Stop on its arrive date, it is the arrival itself.
  const sideTrip = moment.kind === "leg" && !groupedIds.has(moment.legId) ? transports.find((t) => t.id === moment.legId)! : null;
  const sideTripTo = scheduled.find((s) => s.id === sideTrip?.toStopId);
  const baseStop =
    sideTrip && (!sideTripTo || sideTripTo.arriveDate < instantToZonedDateISO(sideTrip.depAt!, sideTripTo.timezone))
      ? scheduled.find((s) => s.id === whereYouAre(scheduled, clockLegs.filter((t) => t.id !== sideTrip.id), now)?.stopId)
      : undefined;
  const baseStopId =
    baseStop && (sideTrip!.toStopId === baseStop.id || instantToZonedDateISO(sideTrip!.depAt!, baseStop.timezone) < baseStop.departDate)
      ? baseStop.id
      : null;
  const where = shareWhere({
    moment,
    clockStopId,
    stopIds: scheduled.map((s) => s.id),
    journey: journeyOf(moment.kind === "leg" ? moment.legId : moment.kind === "layover" ? moment.nextLegId : null) ?? null,
    baseStopId,
  });
  const currentStopId = where.currentStopId;
  const statuses = stopStatuses(scheduled, where, todayISO);
  const travelledToId = scheduled.findLast((s) => statuses.get(s.id) === "past")?.id ?? null;
  const currentStop = scheduled.find((s) => s.id === currentStopId) ?? null;
  // In a Stop, its own date: the Trip's zone can already be on the next Stop's day.
  const cardDayISO = currentStop ? instantToZonedDateISO(now, currentStop.timezone) : todayISO;
  const todayPlan = stage === "during" ? (itinerary.find((d) => d.dateISO === cardDayISO) ?? null) : null;
  // The Home timezone is never sent to the browser or printed: on the days around the trip
  // (before the first arrival, after the last departure) today's rows and Next read the
  // adjacent Stop's zone. The Right now clock takes a Stop's or a landing place's own zone,
  // never Home's (clockAt and arrivalClock below).
  const firstScheduled = scheduled[0];
  const lastScheduled = scheduled[scheduled.length - 1];
  const legDestinationZone = scheduled.find((s) => s.id === where.moving?.toId)?.timezone;
  const adjacentStopZone = (todayISO <= (firstScheduled?.arriveDate ?? "") ? firstScheduled : lastScheduled)?.timezone;
  const zone =
    currentStop?.timezone ??
    (trip.homeTimezone && timeZone === trip.homeTimezone ? (legDestinationZone ?? adjacentStopZone ?? "UTC") : timeZone);
  const zoneOfEnd = endZone(zone);
  const ahead = where.finished || where.moving ? null : (scheduled.find((s) => statuses.get(s.id) === "future")?.id ?? null);
  const anchorId = currentStopId ?? where.moving?.toId ?? ahead;
  const next = nextStopAfter(scheduled, anchorId);
  const hrefs = shareHrefs(shareLink.token);
  const stayTonight = stage === "during" ? tonightsStay(accommodations, cardDayISO) : null;
  const transportOf = (id: string) => shareTransports.find((t) => t.id === id)!;
  // A Home end's time is printed, and its day too; its zone (name or offset) never is.
  const departs = (t: (typeof shareTransports)[number]) =>
    instantToZonedTime(t.depAt!, zoneOfEnd(t.fromStopId, t.depIsHome, t.depTimezone));
  type ClockLead = NonNullable<RightNowProps["clock"]>["lead"];
  const clockAt = (stopId: string | null, lead: ClockLead, sleepCue: boolean): RightNowProps["clock"] => {
    const s = scheduled.find((x) => x.id === stopId);
    return s
      ? { timeZone: s.timezone, initial: instantToZonedTime(now, s.timezone), localDateISO: instantToZonedDateISO(now, s.timezone), placeName: s.name, lead, sleepCue }
      : null;
  };
  // A place's own zone may reach the browser, never Home's (share-family-keeping-up D4).
  const arrivalClock = (t: (typeof shareTransports)[number], lead: ClockLead): RightNowProps["clock"] => {
    const placeName = sharePlaceName(t.arrPlace);
    return t.arrTimezone && placeName && !t.arrIsHome && t.arrTimezone !== trip.homeTimezone
      ? { timeZone: t.arrTimezone, initial: instantToZonedTime(now, t.arrTimezone), localDateISO: instantToZonedDateISO(now, t.arrTimezone), placeName, lead, sleepCue: false }
      : null;
  };
  const stopNames = new Map(scheduled.map((s) => [s.id, s.name]));
  const stopName = (id: string | null) => (id ? stopNames.get(id) : undefined);
  const todaysDayTitle = scope.includeDailyPlans ? (dayTitles.get(cardDayISO)?.title ?? null) : null;
  let place: RightNowPlace = { kind: "none" };
  let clock: RightNowProps["clock"] = null;
  let leavingLine: string | undefined;
  let leavingOn: string | undefined;
  if (moment.kind === "leg") {
    const t = transportOf(moment.legId);
    const to = stops.find((s) => s.id === t.toStopId);
    const journey = journeyOf(t.id);
    place = {
      kind: "leg",
      toName: to?.name ?? (t.arrIsHome ? "home" : sharePlaceName(t.arrPlace) || "the next stop"),
      toHome: journey?.toHome || Boolean(t.arrIsHome),
      mode: t.mode,
      landsAt: t.arrAt ? instantToZonedTime(t.arrAt, zoneOfEnd(t.toStopId, t.arrIsHome, t.arrTimezone)) : null,
    };
    clock = journey?.toStopId ? clockAt(journey.toStopId, "time", false) : arrivalClock(t, "land");
  } else if (moment.kind === "layover") {
    const t = moment.nextLegId ? transportOf(moment.nextLegId) : null;
    place = {
      kind: "layover",
      toName: scheduled.find((s) => s.id === moment.toStopId)?.name ?? null,
      toHome: moment.toHome,
      next: t ? { mode: t.mode, departs: departs(t) } : null,
    };
    const rows = journeyOf(moment.nextLegId)?.rows ?? [];
    const landed = rows[rows.findIndex((r) => r.id === moment.nextLegId) - 1];
    clock = (landed ? arrivalClock(landed, "here") : null) ?? (moment.toHome ? null : clockAt(moment.toStopId, "its", false));
  } else if (moment.kind === "leaving") {
    const t = moment.nextLegId ? transportOf(moment.nextLegId) : null;
    place = {
      kind: "leaving",
      next: t ? { mode: t.mode, toName: shareArrivalName(t, stopName(t.toStopId)), departs: departs(t) } : null,
    };
  } else if (moment.kind === "home") {
    place = { kind: "home" };
  } else if (moment.kind === "stop" && currentStop) {
    const leavingToday = cardDayISO >= currentStop.departDate;
    const out = leavingToday
      ? (transports
          .filter((t) => t.fromStopId === currentStop.id && t.depAt && instantToZonedDateISO(t.depAt, currentStop.timezone) === cardDayISO)
          .sort((a, b) => new Date(a.depAt!).getTime() - new Date(b.depAt!).getTime())[0] ?? null)
      : null;
    const outTo = out ? shareArrivalName(out, stopName(out.toStopId) ?? next?.name) : undefined;
    const journeyOut = journeyDeparture(grouped.between[scheduled.indexOf(currentStop)] ?? grouped.back);
    const departsOn = leavingToday && !out && journeyOut?.depAt ? instantToZonedDateISO(journeyOut.depAt, currentStop.timezone) : null;
    const lineOn = departsOn && departsOn > cardDayISO ? departsOn : cardDayISO;
    if (leavingToday) leavingOn = lineOn;
    leavingLine = lineOn > cardDayISO ? `Leaving ${formatWeekdayLong(lineOn)}` : "Leaving today";
    place = {
      kind: "stop",
      name: currentStop.name,
      country: currentStop.country,
      night: nightsBetween(currentStop.arriveDate, cardDayISO) + 1,
      nights: nightsBetween(currentStop.arriveDate, currentStop.departDate),
      dayTitle: todaysDayTitle,
      leaving:
        !leavingToday
          ? null
          : out?.depAt
            ? `${leavingLine} · ${MODE_LABELS[out.mode] ?? "Transport"}${out.arrIsHome ? " home" : outTo ? ` to ${outTo}` : ""} · departs ${departs(transportOf(out.id))}`
            : leavingLine,
      next: next
        ? {
            name: next.name,
            when: next.arriveDate === cardDayISO ? "today" : next.arriveDate === addDays(cardDayISO, 1) ? "tomorrow" : `on ${formatWeekday(next.arriveDate)}`,
          }
        : null,
    };
    clock = clockAt(currentStop.id, "plain", true);
  }

  const weatherInput: ShareWeatherInput | null =
    stage === "during" && place.kind === "stop" && todayPlan?.stop && currentStop && currentStop.lat != null && currentStop.lng != null && clock
      ? {
          lat: currentStop.lat,
          lng: currentStop.lng,
          timezone: currentStop.timezone,
          dateISO: clock.localDateISO,
          today: clock.localDateISO,
        }
      : null;

  const transit =
    moment.kind === "leg" ? journeyOf(moment.legId) : moment.kind === "layover" ? journeyOf(moment.nextLegId) : undefined;
  const rightNowRows: ShareRowModel[] | null = transit
    ? transitRows(
        transit.rows.map((t) => ({
          id: t.id,
          mode: t.mode,
          toName: shareArrivalName(t, stopName(t.toStopId)),
          toHome: Boolean(t.arrIsHome),
          depAt: t.depAt ? new Date(t.depAt) : null,
          arrAt: t.arrAt ? new Date(t.arrAt) : null,
          depHHMM: t.depAt ? instantToZonedTime(t.depAt, zoneOfEnd(t.fromStopId, t.depIsHome, t.depTimezone)) : null,
          arrHHMM: t.arrAt ? instantToZonedTime(t.arrAt, zoneOfEnd(t.toStopId, t.arrIsHome, t.arrTimezone)) : null,
          depDateISO: t.depAt ? instantToZonedDateISO(t.depAt, zoneOfEnd(t.fromStopId, t.depIsHome, t.depTimezone)) : null,
          arrDateISO: t.arrAt ? instantToZonedDateISO(t.arrAt, zoneOfEnd(t.toStopId, t.arrIsHome, t.arrTimezone)) : null,
        })),
        now,
      )
    : scope.includeDailyPlans && todayPlan
      ? buildShareRows(todayPlan, { withAddress: false, stopNames })
      : null;

  // ── Journal ──
  const stopNameByDate = Object.fromEntries(
    itinerary.filter((d) => d.stop).map((d) => [d.dateISO, d.stop!.name]),
  );
  const journalProps: JournalPolaroidsProps = {
    token,
    dates: journalDates,
    entries: journal,
    stage,
    stopNameByDate,
    showTravellers: shareLink.showTravellers,
    now,
    timeZone,
  };
  const journalCards = shareLink.includeJournal ? buildJournalCards(journalProps) : [];
  const journalHasCards = journalCards.length > 0;
  const journalByDate = cardsByDate(journalCards);

  // ── The route ──
  const daysByStop = groupDaysByStop(itinerary, scheduled.map((s) => s.id));
  const routeLegs = shareRouteLegs(shareTransports, { stops: scheduled, homeTimezone: trip.homeTimezone, zone });
  // R3: during the trip with daily plans, the route starts at today and each carded Transport is its card only.
  const routeFromToday = stage === "during" && !where.finished && scope.includeDailyPlans;
  const dayStops: DayByDayStop[] = scheduled.map((s, i) => {
    const days = (daysByStop.get(s.id) ?? []).map((day) => {
      const rows = buildShareRows(day, { withAddress: true, stopNames, anytimeDivider: true, carded: routeFromToday ? groupedIds : undefined });
      return {
        dateISO: day.dateISO,
        isToday: stage === "during" && day.dateISO === cardDayISO,
        title: scope.includeDailyPlans ? (dayTitles.get(day.dateISO)?.title ?? null) : null,
        rows,
        travelOnly: rows.length === 0 && day.transportEntries.length > 0,
        polaroids: journalByDate.get(day.dateISO) ?? [],
      };
    });
    return {
      id: s.id,
      name: s.name,
      number: i + 1,
      sortOrder: s.sortOrder,
      arriveDate: s.arriveDate,
      departDate: s.departDate,
      nights: nightsBetween(s.arriveDate, s.departDate),
      country: s.country,
      status: statuses.get(s.id) ?? "future",
      days,
      thumbs: stopThumbs(days.flatMap((d) => d.polaroids)),
      summary: stopSummary({
        stays: accommodations.filter((a) => a.stopId === s.id),
        plans: days.reduce((n, d) => n + d.rows.filter((r) => r.kind === "item").length, 0),
        includeAccommodation: scope.includeAccommodation,
        includeDailyPlans: scope.includeDailyPlans,
        country: s.country,
      }),
      legAfter: routeLegs.between[i] ?? null,
    };
  });
  const lately =
    stage === "during" && !shareLink.includeJournal
      ? buildLately({
          cardDayISO,
          startDate: trip.startDate,
          dailyPlans: scope.includeDailyPlans,
          transport: scope.includeTransport,
          days: dayStops.flatMap((s) => s.days.map((d) => ({ dateISO: d.dateISO, stopName: s.name, title: d.title, rows: d.rows }))),
          legs: shareTransports.map((t) => {
            const arrZone = zoneOfEnd(t.toStopId, t.arrIsHome, t.arrTimezone);
            return {
              ...t,
              fromStopName: stopName(t.fromStopId),
              toStopName: stopName(t.toStopId),
              arrDateISO: t.arrAt ? instantToZonedDateISO(t.arrAt, arrZone) : null,
              arrHHMM: t.arrAt ? instantToZonedTime(t.arrAt, arrZone) : null,
            };
          }),
          now,
          modeLabels: MODE_LABELS,
        })
      : null;
  const roughStops = stops
    .filter((s) => s.arriveDate === null || s.departDate === null)
    .map((s) => ({ id: s.id, name: s.name, country: s.country, nights: s.nights }));
  const todayBlock = dayStops.find((s) => s.days.some((d) => d.dateISO === cardDayISO));
  const todayLink =
    scope.includeDailyPlans && !transit && todayBlock && todayBlock.days.length >= 2
      ? { href: `#share-day-${cardDayISO}`, label: todayBlock.id === currentStopId ? `All ${todayBlock.days.length} days in ${todayBlock.name}` : "Today in Day by day" }
      : null;
  // Computed here so the client's first render matches (current stop during,
  // first stop before, everything folded after).
  const initialOpenId =
    stage === "before" ? (scheduled[0]?.id ?? null) : stage === "during" ? (where.finished ? null : anchorId) : null;

  // ── Hero ──
  const legTime = (t: (typeof shareTransports)[number]) => t.depAt ?? t.arrAt;
  const timedLegs = shareTransports.filter(legTime).sort((a, b) => new Date(legTime(a)!).getTime() - new Date(legTime(b)!).getTime());
  const cardView = tripCardView({
    stage,
    moment: moment.kind === "leg" && where.currentStopId ? { kind: "stop" } : moment,
    todayISO: cardDayISO,
    startDate: trip.startDate,
    endDate: trip.endDate,
    stops: scheduled,
    currentStopId,
    homeName: homeMapPoint(trip)?.name ?? null,
    roundTrip: trip.roundTrip ?? false,
    leavingLine,
    // In trip order (by departure, else arrival; a leg with neither keeps its
    // sortOrder slot): the card reads the last leg into a Stop as its arrival.
    legs: shareTransports
      .map((t) => (legTime(t) ? timedLegs.shift()! : t))
      .map((t) => ({
        id: t.id,
        mode: t.mode,
        toStopId: t.toStopId,
        arrIsHome: Boolean(t.arrIsHome),
        arrDateISO: t.arrAt ? instantToZonedDateISO(t.arrAt, zoneOfEnd(t.toStopId, t.arrIsHome, t.arrTimezone)) : null,
      })),
  });
  const plural = (n: number) => (n === 1 ? "" : "s");
  const heroDates =
    stage === "after"
      ? `${formatDayRange(trip.startDate, trip.endDate)} · ${totalNights} night${plural(totalNights)}`
      : `${formatDayRange(trip.startDate, trip.endDate)} · ${totalNights} night${plural(totalNights)} · ${stops.length} stop${plural(stops.length)}`;
  const firstLeg = stage === "before" ? firstDeparture(shareTransports, scheduled[0] ?? null, (t) =>
          instantToZonedDateISO(t.depAt!, zoneOfEnd(t.fromStopId, t.depIsHome, t.depTimezone)),
        ) : null;
  const departure = firstLeg
    ? {
        title: departureTitle(firstLeg, stopName(firstLeg.toStopId)),
        when: `${formatDayLabel(instantToZonedDateISO(firstLeg.depAt!, zoneOfEnd(firstLeg.fromStopId, firstLeg.depIsHome, firstLeg.depTimezone)))} · ${departs(firstLeg)}`,
      }
    : null;
  const heroPhotos = journalCards
    .slice(0, 5)
    .map((c) => ({ key: c.key, src: c.thumbUrl, alt: `Journal photo, ${c.place ?? formatDayLabel(c.dateISO)}` }));

  // Route map stops
  const mapStops: RouteMapStop[] = scheduled.map((s) => ({
    id: s.id,
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    arriveDate: s.arriveDate,
    departDate: s.departDate,
    sortOrder: s.sortOrder,
  }));

  const routeIsDays = scheduled.length > 0 && (scope.includeAccommodation || scope.includeTransport || scope.includeDailyPlans);
  const spansColumns = stage === "after" || (routeIsDays && stage === "during");
  const sections = shareSections(stage, {
    journal: journalHasCards,
    recent: shareLink.includeJournal || lately !== null,
    days: routeIsDays,
    map: mapStops.length > 0,
    snacks: snackBoard.snacks.length > 0,
  });

  const rightNow: RightNowProps = {
    clock,
    place,
    rows: rightNowRows,
    dayTitle: transit ? null : todaysDayTitle,
    tonight: place.kind === "home" ? null : (stayTonight?.name ?? null),
    todayLink,
    weather: weatherInput && (
      <Suspense fallback={<WeatherCardSkeleton />}>
        <ShareWeather input={weatherInput} />
      </Suspense>
    ),
  };
  const legLine = (t: (typeof shareTransports)[number] | null | undefined) =>
    t
      ? {
          mode: t.mode,
          title: departureTitle(t, stopName(t.toStopId)),
          when: t.depAt ? `${formatDayLabel(instantToZonedDateISO(t.depAt, zoneOfEnd(t.fromStopId, t.depIsHome, t.depTimezone)))} · ${departs(t)}` : null,
        }
      : null;
  const leavingDay = place.kind === "stop" && place.leaving !== null;
  const atLastStop = place.kind === "stop" && currentStop !== null && currentStop === lastScheduled && (trip.roundTrip || grouped.back.length > 0);
  const rightNowNext: RightNowNext | null =
    stage !== "during" || place.kind === "home"
      ? null
      : next
        ? {
            lead: currentStop ? "Next" : "After that",
            name: next.name,
            dotClass: stopDotClass(next.sortOrder),
            when: next.arriveDate === cardDayISO ? "Arriving today" : next.arriveDate === addDays(cardDayISO, 1) ? "Arriving tomorrow" : `From ${formatDayLabel(next.arriveDate)}`,
            leg: leavingDay ? null : legLine(journeyDeparture(grouped.between[scheduled.findIndex((s) => s.id === anchorId)])),
          }
        : atLastStop
          ? {
              lead: "Next",
              name: "Home",
              dotClass: "bg-background",
              when: (() => {
                const on = leavingOn ?? currentStop.departDate;
                return on === cardDayISO ? "Leaving today" : on === addDays(cardDayISO, 1) ? "Leaving tomorrow" : `Leaving ${formatDayLabel(on)}`;
              })(),
              leg: leavingDay ? null : legLine(realDeparture(grouped.back)),
            }
          : null;
  // R6: beside the plain route list the map ends well before the list does; the tally fills under it.
  const mapTally = stage === "during" && sections.includes("route");

  function section(key: ShareSection) {
    switch (key) {
      case "hero":
        return (
          <TripCard
            view={cardView}
            name={trip.name}
            dates={heroDates}
            travellers={travellers}
            photos={heroPhotos}
            journalHref="#journal-heading"
            panel={sections.includes("right-now") ? <RightNowPanel {...rightNow} todayHref={todayBlock ? `#share-day-${cardDayISO}` : undefined} /> : undefined}
            departure={departure}
          />
        );
      case "right-now":
        return <RightNowCard {...rightNow} next={rightNowNext} />;
      case "tally":
        return stage === "after" ? (
          <AfterTallyMap tally={shareTally(stops, totalNights)} map={mapStops.length > 0 && section("map")} />
        ) : (
          <ShareTally {...shareTally(stops, totalNights)} />
        );
      case "journal":
        return stage === "after" ? (
          <AfterPhotos token={token} groups={journeyPhotoGroups(journalCards, scheduled, stage)} />
        ) : (
          <JournalPolaroids {...journalProps} cards={journalCards} />
        );
      case "snacks":
        return <SnackScoreboard token={token} stage={stage} snacks={snackBoard.snacks} />;
      case "recent":
        return lately ? <Lately lately={lately} dayLinks={routeIsDays} /> : journalHasCards ? <JournalPolaroids {...journalProps} cards={journalCards} /> : <JournalEmpty />;
      case "map": {
        const maps = mapsConfig();
        const located = scheduled.flatMap((s, i) =>
          s.lat != null && s.lng != null
            ? [{ id: s.id, name: s.name, lat: s.lat, lng: s.lng, nights: nightsBetween(s.arriveDate, s.departDate), sortOrder: s.sortOrder, number: i + 1 }]
            : [],
        );
        const focusId = where.moving ? (where.moving.toId ?? where.moving.fromId) : currentStopId;
        const { main, offFrame } = shareMapFrame(located, stage === "during" ? focusId : null);
        const mapFocus =
          stage !== "during" ? null : where.moving ? (where.moving.toId ? { id: where.moving.toId, heading: true } : null) : currentStopId ? { id: currentStopId, heading: false } : null;
        const chips = shareMapChips(offFrame, mapFocus);
        const picture = (size: { width: number; height: number; margin?: number }) =>
          maps && located.length >= 2
          ? staticMapUrl({
              key: maps.apiKey,
              mapId: staticMapId() ?? maps.mapId,
              ...size,
              stops: main.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder, number: s.number })),
              home: homeMapPoint(trip),
              showReturn: trip.roundTrip ?? false,
              legPaths,
              smallPins: true,
              progress: staticMapProgress({
                stage,
                stopIds: main.map((s) => s.id),
                where,
                travelledToId,
              }),
            })
          : null;
        const mapImageUrl = picture({ width: 640, height: 320 });
        const wideMapImageUrl = spansColumns ? picture({ width: 640, height: 213, margin: 0.12 }) : null;
        const midMapImageUrl = picture({ width: 640, height: 256, margin: 0.12 });
        const frameClassName = cn(
          "rounded-xl shadow-hard-4 md:h-auto md:aspect-[5/2] lg:h-auto",
          stage === "during" ? "h-[180px]" : "h-[200px]",
          spansColumns ? "lg:aspect-[3/1]" : "lg:aspect-[2/1]",
        );
        return (
          <section aria-label="Route map">
            <RouteMapPreview imageUrl={mapImageUrl} wideImageUrl={wideMapImageUrl} midImageUrl={midMapImageUrl} alt={`Route map of ${trip.name}`} frameClassName={frameClassName} chip={chips.rest} chipShort={chips.restShort} focusChip={chips.focus}>
              <RouteMap
                stops={mapStops}
                home={homeMapPoint(trip)}
                showReturn={trip.roundTrip ?? false}
                progress={stage !== "during" ? { stage } : where.finished ? { stage: "after" } : { stage, currentStopId, moving: where.moving, travelledToId }}
                frameClassName={frameClassName}
                theme="light"
                legPaths={legPaths}
              />
            </RouteMapPreview>
          </section>
        );
      }
      case "route":
        return stage === "after" && stops.length > 0 ? (
          <AfterRoute stops={buildRouteListStops(stops, statuses)} />
        ) : (
          <ShareRouteList
            stage={stage}
            stops={buildRouteListStops(stops, statuses)}
            className="lg:h-full"
          />
        );
      case "days":
        return stage === "after" ? (
          <AfterRoute stops={dayStops} rough={roughStops} homeOut={routeLegs.out} homeBack={routeLegs.back} />
        ) : <DayByDay
            stops={dayStops}
            initialOpenId={initialOpenId}
            homeOut={routeLegs.out}
            homeBack={routeLegs.back}
            homeName={homeMapPoint(trip)?.name ?? null}
            roughStops={roughStops}
            startAtToday={routeFromToday ? { hereId: currentStopId ?? where.moving?.fromId ?? null } : null}
          />;
      case "cta":
        return <ShareCta stage={stage} stopCount={stops.length} hrefs={hrefs} />;
    }
  }

  return (
    // Always light (spec 2026-10-01 §A): same marker as the Landing —
    // globals.css re-declares the light tokens under [data-theme="light"]
    // and excludes the subtree from the `dark:` variant. `text-foreground`
    // re-resolves the ink here: <body>'s computed colour (cream under .dark)
    // would otherwise inherit straight onto the white cards (LA-113).
    <div data-theme="light" className="light min-h-screen bg-background text-foreground">
      {/* Without JS the reveal never fires; don't leave the sections hidden. */}
      <noscript>
        <style>{".tp-reveal{opacity:1}"}</style>
      </noscript>
      <ShareTopBar />
      <UsageShareOpened />
      <ShareRefresh />
      <ShareVisitProvider refKey={shareRefParam(shareLink.token)}>
      <ShareVisitRecorder token={shareLink.token} refKey={shareRefParam(shareLink.token)} page="share" />
      <main className="mx-auto w-full max-w-page-wide overflow-x-clip px-4 pb-5 pt-2 sm:px-6 lg:px-12 lg:pt-8">
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[7fr_5fr] lg:gap-6">
          {sections.map((key, i) => (
            <Fragment key={key}>
              <div data-share-section={key} className={cn("min-w-0", PLACEMENT[stage][key], spansColumns && key === "map" && "lg:col-span-2")}>
                <div className={cn(STICKY_SECTION[stage] === key && !mapTally ? STICK : undefined, (key === "route" || key === "right-now" || (key === "hero" && STICKY_SECTION[stage] !== "hero")) && "lg:h-full", mapTally && key === "map" && "lg:flex lg:h-full lg:flex-col lg:gap-6")}>
                  {/* MOTION.md S1: the hero drops in on its own; every section below
                      rises in as it scrolls into view, the two columns of a desktop
                      row 60ms apart. */}
                  {key === "hero" ? section(key) : (
                    <ShareReveal index={i % 2} className={key === "route" || key === "right-now" ? "lg:h-full" : undefined}>
                      {section(key)}
                    </ShareReveal>
                  )}
                  {mapTally && key === "map" && (
                    <div data-slot="share-map-tally" className="hidden lg:block lg:flex-1">
                      <ShareTally {...shareTally(stops, totalNights)} fill />
                    </div>
                  )}
                </div>
              </div>
              {key === "hero" && stage === "after" && shareLink.includeJournal && trip.wrappedAt && (
                // A row of its own: the trip card is height: 100% of its cell and would push a sibling out of it.
                <div className={cn("min-w-0", PLACEMENT.after.hero)}>
                  <WrappedWayIn
                    href={`/share/${token}/wrapped`}
                    nights={totalNights}
                    stops={scheduled.filter((s) => !v.hiddenStopIds.includes(s.id)).length}
                  />
                </div>
              )}
            </Fragment>
          ))}
        </div>
        <ShareFooter />
      </main>
      </ShareVisitProvider>
    </div>
  );
}
