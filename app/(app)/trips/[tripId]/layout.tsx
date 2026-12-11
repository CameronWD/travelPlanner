import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";
import { requireTripAccess } from "@/lib/guards";
import { tripPath } from "@/lib/trip-path";
import { formatDateRange, formatDateRangeShort } from "@/lib/dates";
import { formatTripSpan, tripSpan } from "@/lib/trip-span";
import { REAL_PLAN } from "@/lib/plan-scope";
import { tripTitle } from "@/lib/page-title";
import { orderPlanStops } from "@/lib/plan-order";
import { currentTripTimezone, todayISOInZone } from "@/lib/tz";
import { defaultDayISO } from "@/lib/day-view-default";
import { tripOfflinePaths } from "@/lib/offline";
import { Badge } from "@/components/ui/badge";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { DaysHrefProvider } from "@/components/trip/days-href-context";
import { TripCurrenciesProvider } from "@/components/money/trip-currencies-context";
import { loadTripCurrencies } from "@/lib/money/trip-currencies-loader";
import { SectionTransition } from "@/components/navigation/section-transition";
import { TripHeaderFrame } from "@/components/trip/trip-header-frame";
import { RailTripPublisher } from "@/components/shell/rail-trip";
import { TripSwitcherFromContext } from "@/components/shell/trip-switcher";
import { MobileTabBar } from "@/components/trip/mobile-tab-bar";
import { NotificationBell } from "@/components/trip/notification-bell";
import { ShareChooserMount, ShareTripButton } from "@/components/trip/share-chooser";
import { TravellersSheet } from "@/components/trip/travellers-sheet";
import { ForkSwitcherLazy } from "@/components/trip/fork-switcher-lazy";
import { OfflineWarmer } from "@/components/offline-warmer";
import { SavedCopyLine } from "@/components/trip/saved-copy-line";
import { TripRefresher } from "@/components/trip/trip-refresher";
import { HomePreloader } from "@/components/trip/home-preloader";
import { FeedbackTripMarker } from "@/components/feedback/feedback-trip-marker";
import { RememberLastTrip } from "@/components/shell/remember-last-trip";
import { UsageTrip } from "@/components/usage/usage-trip";
import { readTripShell, readUnreadActivityCount, readRecentActivity, readForks } from "@/lib/trip-shell-reads";
import { computeTripPhase, showForkSwitcher } from "@/lib/trip-phase";
import { WHAT_IF_PLANS_HIDDEN } from "@/lib/what-if";
import { showsPortraitCoverFrame } from "@/lib/cover";
import { PortraitCoverFrame } from "@/components/trip/home/portrait-cover-frame";
import { TripHomeOnly } from "@/components/trip/trip-home-only";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { OutboxProvider } from "@/components/outbox/outbox-provider";

const PHONE_SMALL_BUTTON = "size-9 tap-target sm:size-11";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tripId: string }>;
}): Promise<Metadata> {
  const { tripId } = await params;
  await requireTripAccess(tripId);
  const trip = await readTripShell(tripId);
  if (!trip) return {};
  return { title: tripTitle(trip.name) };
}

export default async function TripLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  // Guard: 404 for non-members
  const { user } = await requireTripAccess(tripId);

  // Policy (not a BND-2 spelling exemption): this dated view deliberately
  // always shows the real plan and ignores `?plan=` — see
  // docs/archive/architecture-sitrep-2026-09-22.md. Never wire in a variable plan here.

  // One wave after the gate (spec 2026-10-06 §C). The shell row carries the
  // slug, so there is no separate slug read. `Promise.resolve` turns the
  // Prisma query into one settled promise the Fork list can chain on.
  const shellPromise = Promise.resolve(readTripShell(tripId));
  const visibilityPromise = loadSurpriseVisibility(tripId, user.id);
  const [trip, unreadCount, recent, forks, warmAttachments, currencies] = await Promise.all([
    shellPromise,
    readUnreadActivityCount(tripId),
    readRecentActivity(tripId, 10),
    // Plan variants off (spec B3): no switcher, so no need to list Forks.
    shellPromise.then((shell) => (shell?.forksEnabled && !WHAT_IF_PLANS_HIDDEN ? readForks(tripId) : [])),
    // The offline warm list (ADR 0043): newest first and capped, so a Trip
    // with hundreds of files doesn't ship them all to every page render.
    // tripOfflinePaths still applies the 200 MB budget on top. Chains on the
    // Surprise visibility so no file the viewer may not see is warmed
    // (ADR 0051) without holding up the rest of the wave.
    visibilityPromise.then((v) =>
      db.attachment.findMany({
        where: { tripId, ...v.where.attachment },
        select: { url: true, size: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ),
    // The currencies the Trip uses, for every amount field's picker. Chains
    // on the shell (Home currency) and the Surprise visibility, so it adds no
    // step to the wave.
    Promise.all([shellPromise, visibilityPromise]).then(([shell, v]) =>
      shell ? loadTripCurrencies(tripId, shell.homeCurrency, v) : [],
    ),
  ]);

  if (!trip) {
    notFound();
  }
  const slug = trip.slug ?? tripId;

  const tripZone = currentTripTimezone(orderPlanStops(trip.stops), trip.homeTimezone);
  const today = todayISOInZone(tripZone);
  // The Days tab's one-hop target (ADR 0063). A date-less Trip goes straight
  // to Plan — where day/page.tsx would redirect it — because a link whose
  // server redirect lands on the page already shown (Days tapped on Plan)
  // never changes the URL for the pending state to settle on.
  const defaultDay = defaultDayISO({ startDate: trip.startDate, endDate: trip.endDate, today });
  const daysHref = defaultDay ? tripPath(slug, `/day/${defaultDay}`) : tripPath(slug, "/plan");
  const tripPhase = computeTripPhase({
    startDate: trip.startDate,
    endDate: trip.endDate,
    today,
  });

  const canShowForkSwitcher = showForkSwitcher(trip.forksEnabled, tripPhase);

  // A date-less trip shows a placeholder instead of a range.
  const roughStops =
    trip.startDate && !trip.endDate
      ? await db.stop.findMany({
          where: { tripId, ...REAL_PLAN },
          select: { id: true, arriveDate: true, departDate: true, nights: true, pinned: true, sortOrder: true },
        })
      : [];
  const span = tripSpan(trip, roughStops);
  const dateRange = span ? formatTripSpan(span, formatDateRange) : "No dates yet";
  const dateRangeShort = span ? formatTripSpan(span, formatDateRangeShort) : "No dates yet";

  // Byte-identical to the <img src> Home and the Trips list render
  // (app/(app)/trips/[tripId]/(home)/page.tsx, lib/trips/trips-page-loader.ts): the
  // service worker cache is keyed by URL, so a different string would warm a
  // different entry. The id, not the slug — the cover route takes the id.
  const coverUrl = trip.coverImageKey
    ? `/api/trips/${tripId}/cover?v=${encodeURIComponent(trip.coverImageKey)}`
    : null;
  // Travelling → only the days around today (spec 2026-10-06 §A).
  const offlinePaths = tripOfflinePaths(slug, trip.startDate, trip.endDate, warmAttachments, coverUrl, { phase: tripPhase, today });
  const renderedAt = new Date().getTime();

  return (
    // The md+ rail is not mounted here: AppShellRail (app/(app)/layout.tsx)
    // stays on screen across every navigation and builds the trip rows from
    // the URL. This layout only publishes what the URL can't carry — the
    // Trip's name (switcher card), Days target and the stamp the sidebar
    // refetches its counts on — via RailTripPublisher (ADR 0062, amended
    // 2026-09-29). Below md MobileTabBar
    // takes over.
    //
    // ADR 0062: data-trip-shell lets app/(app)/layout.tsx's <main> detect a
    // trip page (via the has-[[data-trip-shell]] variant) and go full-bleed,
    // so the content sits flush against the rail instead of being capped by
    // the app shell's own max-width.
    <DaysHrefProvider href={daysHref}>
      <TripCurrenciesProvider homeCurrency={trip.homeCurrency} currencies={currencies}>
        <div data-trip-shell className="flex flex-col gap-0 md:flex-row">
          <RailTripPublisher
            id={trip.id}
            slug={slug}
            name={trip.name}
            daysHref={daysHref}
            countsStamp={renderedAt}
            switcher={<TripSwitcherFromContext tripId={trip.id} fallbackName={trip.name} variant="card" />}
          />

          <div data-trip-content className="flex min-w-0 flex-1 flex-col px-4 pt-6 max-sm:has-[[data-trip-header]:not([data-trip-page-header])]:pt-2.5 sm:px-6 md:px-8">
            <div className="mx-auto flex w-full max-w-page-wide flex-col">
              <TripRefresher />
              <HomePreloader homeHref={tripPath(slug)} />
              <SavedCopyLine
                tripRef={slug}
                startDate={trip.startDate}
                endDate={trip.endDate}
                renderedToday={today}
                zone={tripZone}
                renderedAt={renderedAt}
              />
              {/* ── Trip header ── (lg:hidden on Home only — see TripHeaderFrame) */}
              <TripHeaderFrame>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                  {/* Name block + (Home, below lg, portrait photo) the cover
                      frame on its right — spec 2026-10-05 §I. lg:hidden on
                      the frame itself, so from lg this row is the name block. */}
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <h1
                        className={cn(
                          "font-display text-section sm:text-page font-semibold leading-tight tracking-tight text-foreground break-words",
                          tripPhase === "sketching" && "max-md:[[data-trip-home]_&]:sr-only",
                        )}
                      >
                        {trip.name}
                      </h1>
                      <div className="hidden flex-wrap items-center gap-2 text-body text-muted-foreground sm:flex">
                        <span>{dateRange}</span>
                        <Badge variant="outline" className="font-mono text-meta">
                          {trip.homeCurrency}
                        </Badge>
                      </div>
                      {/* Compact switcher pill (768–1279px only): the full sidebar
                          (xl+) already carries the switcher, and below md there's no
                          room for it beside the tab bar. */}
                      <div className="hidden md:flex xl:hidden">
                        <TripSwitcherFromContext tripId={trip.id} fallbackName={trip.name} variant="pill" />
                      </div>
                    </div>
                    {coverUrl && showsPortraitCoverFrame(trip) && (tripPhase === "sketching" || tripPhase === "past") ? (
                      <TripHomeOnly>
                        <PortraitCoverFrame url={coverUrl} name={trip.name} focalX={trip.coverFocalX} focalY={trip.coverFocalY} />
                      </TripHomeOnly>
                    ) : null}
                  </div>

                  {/* Phones: dates and the actions share one wrapping line; sm+: contents, so the actions sit right of the name block. */}
                  <div data-trip-header-line className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 sm:contents">
                    <div className="flex flex-wrap items-center gap-2 text-body text-muted-foreground sm:hidden">
                      <span>{dateRangeShort}</span>
                    </div>
                    {/* Traveller avatars + fork switcher + notification bell */}
                    <div className="ml-auto flex items-center gap-2 sm:ml-0">
                      {trip.members.length > 0 && (
                        <TravellersSheet
                          members={trip.members.map((m) => m.user)}
                          settingsHref={tripPath(slug, "/settings#travellers")}
                          label={`Travellers (${trip.members.length})`}
                          className="inline-flex min-h-11 items-center rounded-full px-1 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          <div className="flex -space-x-1.5">
                            {trip.members.slice(0, 6).map(({ user }) => (
                              <TravellerAvatar key={user.id} traveller={user} size={32} ring className="size-7 sm:size-8" />
                            ))}
                            {trip.members.length > 6 && (
                              <div className="flex size-7 items-center justify-center rounded-full bg-muted ring-2 ring-background text-meta font-semibold text-muted-foreground sm:size-8">
                                +{trip.members.length - 6}
                              </div>
                            )}
                          </div>
                        </TravellersSheet>
                      )}
                      {canShowForkSwitcher && (
                        <ForkSwitcherLazy
                          tripId={tripId}
                          forks={forks}
                          phase={tripPhase}
                        />
                      )}
                      <ShareTripButton className={PHONE_SMALL_BUTTON} />
                      <NotificationBell
                        tripId={tripId}
                        unreadCount={unreadCount}
                        recent={recent}
                        className={PHONE_SMALL_BUTTON}
                      />
                    </div>
                  </div>
                </div>
              </TripHeaderFrame>

              {/* ── Page content ── */}
              <div className="pt-4 sm:pt-6 max-sm:[[data-trip-home]+&]:pt-3 max-sm:[[data-trip-day]+&]:pt-1 [[data-trip-page-header]+&]:pt-0 pb-[calc(var(--tp-tab-bar-h)+1rem+env(safe-area-inset-bottom))] md:pb-6 print:pb-6">
                <OfflineWarmer tripId={tripId} paths={offlinePaths} changeStamp={recent[0]?.id ?? null} today={today} />
                <ShareChooserMount tripId={tripId} tripName={trip.name} />
                <FeedbackTripMarker tripId={tripId} tripName={trip.name} />
                <RememberLastTrip tripId={tripId} />
                <UsageTrip tripId={tripId} startDate={trip.startDate} endDate={trip.endDate} zone={tripZone} />
                <OutboxProvider userId={user.id} tripId={trip.id}>
                  <SectionTransition>{children}</SectionTransition>
                </OutboxProvider>
              </div>
            </div>
          </div>

          {/* ── Mobile bottom tab bar ── */}
          <MobileTabBar tripId={tripId} phase={tripPhase} />
        </div>
      </TripCurrenciesProvider>
    </DaysHrefProvider>
  );
}
