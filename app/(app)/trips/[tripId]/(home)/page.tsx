import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { REAL_PLAN } from "@/lib/plan-scope";
import { requireTripAccess } from "@/lib/guards";
import { WhatsNewBanner } from "@/components/whats-new/whats-new-banner";
import { currentTripTimezone, instantToZonedDateISO } from "@/lib/tz";
import { tripTodayISO } from "@/lib/trip-today";
import { computeTripPhase, phaseLabel } from "@/lib/trip-phase";
import { PhaseSketching } from "@/components/trip/home/phase-sketching";
import { PhasePlanning } from "@/components/trip/home/phase-planning";
import { PhaseTravelling } from "@/components/trip/home/phase-travelling";
import { PhasePast } from "@/components/trip/home/phase-past";
import { TripCoverCard } from "@/components/trip/trip-cover-card";
import { CoverArt } from "@/components/trips/trip-cover";
import { showsPortraitCoverFrame } from "@/lib/cover";
import { cn } from "@/lib/cn";
import { assignTripHues } from "@/lib/trips/trip-colour";
import { listRemindersForTrip } from "@/lib/reminder-reads";
import { readMemberTrips } from "@/lib/membership-reads";
import { orderPlanStops } from "@/lib/plan-order";
import { nightsBetween } from "@/lib/dates";
import { homeStats } from "@/lib/home-stats";
import { tripSpan } from "@/lib/trip-span";
import type { HomeTripInput } from "@/lib/desktop-home-loader";
import { isTripOwnerOrAdmin } from "@/lib/access";
import { TRAVELLER_SELECT, travellerFirstName, type TravellerLike } from "@/lib/traveller";
import { countdownFor, firstLegLine } from "@/lib/countdown";
import { readUnreadActivityCount, readRecentActivity } from "@/lib/trip-shell-reads";
import { HomeHeader, homeMetaLine } from "@/components/trip/home/desktop/home-header";
import { HOME_STACK } from "@/components/trip/home/spacing";
import { DesktopHomeGrid } from "@/components/trip/home/desktop/desktop-home-grid";
import { OfflineLine } from "@/components/trip/home/offline-line";
import { CountdownTile } from "@/components/trip/home/desktop/countdown-tile";
import { ArrivalDropIn } from "@/components/trip/home/desktop/arrival-drop-in";
import { TripCostTile } from "@/components/trip/home/desktop/trip-cost-tile";
import { RouteMapTile } from "@/components/trip/home/desktop/route-map-tile";
import { loadHomePlanningData, type HomePlanningData } from "@/lib/desktop-home-loader";
import { buildHomeMapStops } from "@/lib/home-map-stops";
import type { TripPhase } from "@/lib/trip-phase";
import { latestReviewOpenCount, runningReview } from "@/lib/review-reads";
import { homeReviewLine } from "@/lib/review/view";
import { ReviewHomeLine } from "@/components/trip/home/review-home-line";
import { NextStepsList } from "@/components/trip/home/next-steps-list";
import { loadHomeNextSteps } from "@/lib/home-next-steps-loader";
import { loadTravellingHome } from "@/lib/travelling-home-loader";
import { HomeFreshness } from "@/components/trip/home/home-freshness";
import { HomeSectionSkeleton } from "@/components/trip/home/home-section-skeleton";

export default async function TripHomePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  // Called here, and again inside listRemindersForTrip below
  // (lib/reminder-reads.ts). That is deliberate defence in depth —
  // every entry point guards itself rather than trusting its caller already
  // did — and it is free: requireTripAccess is wrapped in React's cache() and
  // memoised per request, keyed on tripId. Do NOT remove either call. The
  // full reasoning, including the one case where the memoisation is a trap,
  // is in the docblock on requireTripAccess in lib/guards.ts (RM-15).
  const { user, membership } = await requireTripAccess(tripId);

  // Policy (not a BND-2 spelling exemption): this dated view deliberately
  // always shows the real plan and ignores `?plan=` — see
  // docs/archive/architecture-sitrep-2026-09-22.md. Never wire in a variable plan here.

  // One wave after the gate (spec 2026-10-06 §C): the Trip, its located
  // Stops for the cover, the viewer's Trips (for the hue — the same cache()d
  // read the app layout makes) and the Reminders, which wait only for the
  // Trip's own today. `.then((row) => row)` turns the Prisma query into one
  // settled promise both consumers share.
  const tripPromise = db.trip
    .findUnique({
      where: { id: tripId },
      select: {
        id: true,
        name: true,
        startDate: true,
        endDate: true,
        hardEndDate: true,
        roughMonth: true,
        homeCurrency: true,
        drivingWindingFactor: true,
        drivingAvgSpeedKph: true,
        coverImageKey: true,
        coverFocalX: true,
        coverFocalY: true,
        coverAspect: true,
        homeName: true,
        homeLat: true,
        homeLng: true,
        homeAddressLat: true,
        homeAddressLng: true,
        homeCountryCode: true,
        homeTimezone: true,
        roundTrip: true,
        chaptersEnabled: true,
        members: {
          select: {
            user: {
              select: { ...TRAVELLER_SELECT, travellerDetails: { select: { mobile: true, emergencyName: true, emergencyPhone: true } } },
            },
          },
        },
        stops: {
          where: { ...REAL_PLAN, arriveDate: { not: null } },
          orderBy: { sortOrder: "asc" },
          select: { id: true, sortOrder: true, timezone: true, arriveDate: true, departDate: true },
        },
      },
    })
    .then((row) => row);
  const [trip, coverStopsRaw, myTrips, reminders, latest, running, slug] = await Promise.all([
    tripPromise,
    db.stop.findMany({
      where: { tripId, ...REAL_PLAN, lat: { not: null }, lng: { not: null } },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, sortOrder: true, arriveDate: true, departDate: true, lat: true, lng: true },
    }),
    readMemberTrips(user.id, user.email ?? null),
    // Reminders due today or tomorrow are Next steps in every Phase. "today"
    // is the Trip's own.
    tripPromise.then((row) => (row ? listRemindersForTrip(tripId, tripTodayISO(row.stops, row.homeTimezone)) : [])),
    // Spec 2026-10-17 R10: Home's "N open from the <date> review". Every
    // Traveller may read every Review (R9); the count drops Findings a
    // Surprise hides from this viewer, as the tab does.
    latestReviewOpenCount(tripId),
    // Spec 2026-10-18 A7: while a Review runs, Home says so instead of a
    // stale count from before it started.
    runningReview(tripId),
    tripSlugFor(tripId),
  ]);
  if (!trip) notFound();

  // ADR 0038: a scheduled stop's position IS its dates — the cover map's
  // route order must follow canonical plan order, not raw sortOrder.
  const coverStops = orderPlanStops(coverStopsRaw);

  const reviewLine = homeReviewLine(
    latest,
    { base: tripPath(slug), timeZone: currentTripTimezone(orderPlanStops(trip.stops), trip.homeTimezone), now: new Date() },
    running,
  );

  // Same canonical order for the "current timezone" pick — trip.stops is
  // fetched by sortOrder, which no longer tracks date order under ADR 0038.
  const today = tripTodayISO(trip.stops, trip.homeTimezone);
  const phase = computeTripPhase({ startDate: trip.startDate, endDate: trip.endDate, today });

  // Trip colour is per viewer (creation order among the viewer's trips).
  const hue = assignTripHues(myTrips.map((m) => m.trip)).get(tripId) ?? "coral";

  // Byte-identical to the layout's own coverUrl (app/(app)/trips/[tripId]/layout.tsx)
  // and the Trips list's (lib/trips/trips-page-loader.ts) — same cache key.
  const coverUrl = trip.coverImageKey
    ? `/api/trips/${tripId}/cover?v=${encodeURIComponent(trip.coverImageKey)}`
    : null;

  const coverArt = {
    tripId,
    name: trip.name,
    hue,
    photo: coverUrl
      ? {
          url: coverUrl,
          focalX: trip.coverFocalX,
          focalY: trip.coverFocalY,
          version: trip.coverImageKey,
        }
      : null,
    stops: coverStops.map((s) => ({
      id: s.id,
      name: s.name,
      lat: s.lat as number,
      lng: s.lng as number,
      nights: s.arriveDate && s.departDate ? nightsBetween(s.arriveDate, s.departDate) : 0,
      sortOrder: s.sortOrder,
    })),
    startDate: trip.startDate,
    canEdit: false, // the Home has its own "+ Add a photo" / "Change" (countdown tile)
  } as const;

  // Spec 2026-10-05 §I: below lg a portrait photo shows in a small frame
  // beside the trip name (the layout's header — PortraitCoverFrame, Sketching
  // and Past) or as the countdown's polaroid (Planning and Final prep), so
  // the band steps aside there. lg+ and landscape/square/unknown keep it.
  // Gated on the same compound condition as the layout's own frame check
  // (`coverUrl && showsPortraitCoverFrame(trip)`, which the layout also gates
  // on phase) so band and frame can never
  // disagree about whether there's a cover to show (final review #4).
  const phonePortrait = !!coverUrl && showsPortraitCoverFrame(trip);

  // Sketching, Travelling and Past keep the full-width cover above the Phase.
  // Taller on a phone than on desktop, deliberately: the band spans the full
  // content width, so on a wide screen extra height makes an enormous band,
  // while on a phone it is the only way a portrait cover gets real room.
  // No ad-hoc margin here (spec §E) — it is a stack child, spaced from the
  // Phase below it by the phone tree's own HOME_STACK gap.
  const cover = (
    <TripCoverCard className={cn("h-56 w-full sm:h-48", phonePortrait && "max-lg:hidden")}>
      <CoverArt {...coverArt} size="hero" box="band" sizesPx="100vw" />
      {phase === "past" ? (
        <p className="absolute bottom-3 left-3 z-10 line-clamp-2 max-w-[calc(100%-1.5rem)] break-words rounded-full border-2 border-border bg-card px-3 py-1 font-display text-title font-extrabold leading-tight text-foreground">
          {trip.name}
        </p>
      ) : null}
    </TripCoverCard>
  );

  // Planning/Final-prep: the cover is a tile in the Phase's grid (spec E2),
  // beside the countdown hero. From lg its grid cell sets the size — the
  // cover is pinned inside it (absolute) so the photo's own height never
  // drives the row; below lg it keeps the phone band's height.
  const coverTile = (
    <TripCoverCard className="h-56 w-full sm:h-48 lg:h-auto lg:min-h-36">
      <CoverArt {...coverArt} size="hero" box="band" sizesPx="50vw" className="lg:absolute lg:inset-0" />
    </TripCoverCard>
  );

  // One planning load and one Next steps list per request, handed to both
  // trees, so the phone and desktop counts can never disagree. The same
  // `trip` object goes to PhasePlanning, so its own load is a cache() hit.
  // Past's list is Reminders only, so it skips the planning load. The
  // independent loads start together: while Travelling the Phase's own
  // loadTravellingHome call then hits cache(), and the desktop's reads run
  // beside the planning load. The catch only marks the early start handled;
  // the Phase awaits the same promise and sees any failure.
  if (phase === "travelling") loadTravellingHome(tripId, user.id).catch(() => {});
  const planning = phase === "past" ? null : loadHomePlanningData(tripId, today, phase, trip, user.id);
  const reviewLineEl = reviewLine ? <ReviewHomeLine text={reviewLine.text} href={reviewLine.href} /> : null;
  const nextStepsElPromise = loadHomeNextSteps(tripId, today, phase, user.id, { planning: planning ?? undefined, reminders }).then(
    (nextSteps) =>
      nextSteps.all.length > 0 || reviewLineEl ? <NextStepsList tripId={tripId} steps={nextSteps} reviewLine={reviewLineEl} /> : null,
    (err) => {
      console.error("[TripHomePage] failed to load Next steps:", err);
      return reviewLineEl;
    },
  );
  const desktopProps: DesktopHomeProps = {
    tripId,
    trip,
    today,
    phase,
    planning,
    nextSteps: nextStepsElPromise,
    userId: user.id,
    isOwner: isTripOwnerOrAdmin(membership, user.email),
    fallbackTraveller: { id: user.id, name: user.name ?? null, image: null, email: user.email },
  };
  // A Traveller on the road opens Home on a patchy connection: the phone
  // lead paints first, Next steps and the desktop tree stream in behind it.
  const [nextStepsEl, desktopHome] =
    phase === "travelling" ? [null, null] : await Promise.all([nextStepsElPromise, renderDesktopHome(desktopProps)]);

  const phaseEl = (() => {
    switch (phase) {
      case "sketching":
        return (
          <PhaseSketching
            tripId={tripId}
            tripName={trip.name}
            chaptersEnabled={trip.chaptersEnabled}
            nextSteps={nextStepsEl}
          />
        );
      case "travelling":
        return <PhaseTravelling tripId={tripId} userId={user.id} nextSteps={nextStepsElPromise} />;
      case "past":
        return (
          <PhasePast
            tripId={tripId}
            userId={user.id}
            trip={trip}
            nextSteps={nextStepsEl}
            phoneCover={cover}
            coverIsPhoto={!!coverUrl}
          />
        );
      default: // planning | final-prep
        return (
          <PhasePlanning
            tripId={tripId}
            userId={user.id}
            trip={trip}
            today={today}
            phase={phase}
            nextSteps={nextStepsEl}
            cover={coverTile}
            coverIsPhoto={!!coverUrl}
            coverClassName={phonePortrait ? "max-lg:hidden" : undefined}
            phoneCoverPhoto={
              phonePortrait && coverUrl
                ? { url: coverUrl, name: trip.name, focalX: trip.coverFocalX, focalY: trip.coverFocalY }
                : undefined
            }
          />
        );
    }
  })();

  const phoneTree = (
    <>
      {phase === "planning" || phase === "final-prep" || phase === "travelling" || phase === "past" ? null : cover}
      {phaseEl}
    </>
  );

  // Spec C/D: at lg+ every Phase's Home is the desktop layout — header +
  // 12-col grid (Travelling and Past render their own grid, spec D). Below lg
  // the phone Phase tree above renders unchanged. CSS switches between them.
  return (
    <>
      <span hidden data-trip-phase={phase} />
      <HomeFreshness renderedAt={new Date().getTime()} />
      <WhatsNewBanner className={cn("mb-6", phase === "travelling" && "max-lg:hidden")} />
      <div className={`${HOME_STACK} lg:hidden`}>{phoneTree}</div>
      {phase === "travelling" ? (
        <Suspense fallback={<div className="hidden lg:block"><HomeSectionSkeleton /></div>}>
          <DesktopHome {...desktopProps} />
        </Suspense>
      ) : (
        desktopHome
      )}
    </>
  );
}

type DesktopHomeProps = {
  tripId: string;
  trip: HomeTripInput & {
    name: string;
    startDate: string | null;
    endDate: string | null;
    roughMonth: string | null;
    homeCurrency: string;
    homeName: string | null;
    homeTimezone: string | null;
    coverImageKey: string | null;
    coverFocalX: number | null;
    coverFocalY: number | null;
    coverAspect: number | null;
    members: { user: TravellerLike }[];
    stops: { timezone: string | null; arriveDate: string | null; departDate: string | null; id: string; sortOrder: number }[];
  };
  today: string;
  phase: TripPhase;
  /** Null only while Past, which has no planning tiles. */
  planning: Promise<HomePlanningData> | null;
  nextSteps: Promise<React.ReactNode>;
  userId: string;
  isOwner: boolean;
  fallbackTraveller: TravellerLike;
};

async function DesktopHome(props: DesktopHomeProps) {
  return renderDesktopHome(props);
}

/**
 * The desktop (lg+) Home (spec C, docs/specs/2026-09-27-desktop-home.md
 * §2–§4; spec D for Travelling/Past): HomeHeader owns the page's h1, bell,
 * people and "+ Add a stop" here (the trip layout's header is lg:hidden on
 * Home — ruling R2). Sketching/Planning/Final prep fill the Trip cost, Route
 * map and Next steps slots; Travelling and Past
 * render their Phase's desktop grid, which reads the same cache()d model as
 * the phone Phase on this request.
 *
 * A plain async function the page awaits (not an async component), so the
 * page renders as one tree — the same way the page test renders it. While
 * Travelling the page streams it instead, through DesktopHome.
 */
async function renderDesktopHome({
  tripId,
  trip,
  today,
  phase,
  planning,
  nextSteps,
  userId,
  isOwner,
  fallbackTraveller,
}: DesktopHomeProps) {
  const slug = await tripSlugFor(tripId);
  const members = trip.members.map((m) => m.user);
  const me = members.find((m) => m.id === userId) ?? fallbackTraveller;

  const hasCover = trip.coverImageKey != null;
  const cover = hasCover
    ? {
        url: `/api/trips/${tripId}/cover?v=${encodeURIComponent(trip.coverImageKey!)}`,
        aspect: trip.coverAspect,
        version: trip.coverImageKey,
        focalX: trip.coverFocalX,
        focalY: trip.coverFocalY,
      }
    : null;

  const header = (unreadCount: number, recent: Awaited<ReturnType<typeof readRecentActivity>>, span: ReturnType<typeof tripSpan>) => (
    <HomeHeader
      firstName={travellerFirstName(me)}
      tripName={trip.name}
      metaLine={homeMetaLine({
        span,
        currency: trip.homeCurrency,
      })}
      unreadCount={unreadCount}
      recent={recent}
      members={members}
      tripId={tripId}
      tripSlug={slug}
      isOwner={isOwner}
      offline={phase === "final-prep" || phase === "travelling" ? <OfflineLine tripId={tripId} settingsHref={tripPath(slug, "/settings#offline")} className="text-muted-foreground" /> : null}
    />
  );

  // Spec D: Travelling and Past — the header, then the Phase's own desktop
  // grid. `userId` matches the phone PhaseTravelling call so its cache()d
  // model is shared. Nights and Stops live on the countdown tile's stats
  // row, not the header: Travelling builds its own (the dated Stops it is
  // built from); Past has its own stat tiles (Nights among them).
  if (phase === "travelling" || phase === "past") {
    const [unreadCount, recent, nextStepsEl] = await Promise.all([
      readUnreadActivityCount(tripId),
      readRecentActivity(tripId, 10),
      nextSteps,
    ]);
    return (
      <div data-testid="desktop-home" className="hidden flex-col gap-5 lg:flex">
        {header(unreadCount, recent, tripSpan(trip, []))}
        {phase === "travelling" ? (
          <PhaseTravelling tripId={tripId} userId={userId} layout="desktop" cover={cover} nextSteps={nextStepsEl} />
        ) : (
          <PhasePast tripId={tripId} userId={userId} trip={trip} layout="desktop" cover={cover} nextSteps={nextStepsEl} />
        )}
      </div>
    );
  }

  const [unreadCount, recent, planningData, nextStepsEl, leg] = await Promise.all([
    readUnreadActivityCount(tripId),
    readRecentActivity(tripId, 10),
    planning!,
    nextSteps,
    // The first Transport leg: earliest departure; legs with no time yet
    // after those, in their own order.
    db.transport.findFirst({
      where: { tripId, ...REAL_PLAN },
      orderBy: [{ depAt: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }],
      select: {
        depAt: true,
        depPlace: true,
        arrPlace: true,
        depIsHome: true,
        depTimezone: true,
        fromStop: { select: { name: true, timezone: true } },
        toStop: { select: { name: true } },
      },
    }),
  ]);

  const planStops = planningData.planStops;
  const span = tripSpan(trip, planStops);
  // A Home departure has no fromStop of its own (CONTEXT.md "Home base"): its
  // zone is the Trip's own `homeTimezone` when set, else the usual fallback.
  const zone =
    (leg?.depIsHome && trip.homeTimezone) ||
    leg?.fromStop?.timezone ||
    leg?.depTimezone ||
    currentTripTimezone(orderPlanStops(trip.stops));

  const firstLeg = firstLegLine({
    transport: leg
      ? {
          depDate: leg.depAt ? instantToZonedDateISO(leg.depAt, zone) : null,
          origin: leg.depIsHome ? null : (leg.fromStop?.name ?? leg.depPlace ?? null),
          destination: leg.toStop?.name ?? leg.arrPlace ?? null,
        }
      : null,
    homeName: trip.homeName,
    firstStop: planStops[0] ?? null,
  });

  const nextPayment = planningData.upcomingPayments[0] ?? null;

  return (
    <div data-testid="desktop-home" className="hidden flex-col gap-5 lg:flex">
      {header(unreadCount, recent, span)}
      <DesktopHomeGrid
        hasCover={hasCover}
        countdown={
          <ArrivalDropIn tripId={tripId} className="h-full">
            <CountdownTile
              href={tripPath(slug, "/plan")}
              status={phaseLabel(phase)}
              countdown={countdownFor({ startDate: trip.startDate, endDate: trip.endDate, today, roughMonth: trip.roughMonth })}
              firstLeg={firstLeg}
              cover={cover}
              tripId={tripId}
              stats={homeStats({
                span,
                stops: planStops,
                chaptersEnabled: trip.chaptersEnabled,
                chapterCount: planningData.datedChapters.length + planningData.undatedChapterCount,
              })}
            />
          </ArrivalDropIn>
        }
        cost={
          <TripCostTile
            href={tripPath(slug, "/budget")}
            hasCover={hasCover}
            costTotalMinor={planningData.budget.grandTotal.costTotalMinor}
            costCount={planningData.budget.costCount}
            paidTotalMinor={planningData.budget.grandTotal.paidTotalMinor}
            currency={trip.homeCurrency}
            nextPayment={
              nextPayment
                ? {
                    amountMinor: nextPayment.costMinor,
                    currency: nextPayment.currency,
                    homeMinor: nextPayment.homeMinor,
                    label: nextPayment.label,
                    dueDate: nextPayment.dueDate,
                  }
                : null
            }
          />
        }
        map={<RouteMapTile stops={buildHomeMapStops(planStops)} tripId={tripId} stopCount={planStops.length} mountWhen="desktop" />}
        nextSteps={nextStepsEl}
      />
    </div>
  );
}
