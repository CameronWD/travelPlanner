import type { Metadata } from "next";
import Link from "next/link";
import {
  MapPin,
  Calendar,
  Home,
  DollarSign,
  Flag as FlagIcon,
  Info,
  TriangleAlert,
} from "lucide-react";
import { readPlan } from "@/lib/plan-reads";
import { requireTripAccess, isTripOwnerOrAdmin } from "@/lib/guards";
import { tripPath, tripSubPath } from "@/lib/trip-path";
import { TRANSPORT_MODE_META } from "@/lib/transport";
import type { TransportMode } from "@/lib/enum-values";
import { formatMoney } from "@/lib/money/money";
import { perNightMinor } from "@/lib/money/summary-lines";
import { formatDateRange, formatDayRange, nightsBetween } from "@/lib/dates";
import { formatTripSpan, tripSpan } from "@/lib/trip-span";
import { transportTimeDisplay, shortDate } from "@/lib/time-display";
import { endZones } from "@/lib/leg-zones";
import { buildBudget, applyFxRatesToCosts } from "@/lib/money/budget";
import type { FlagDayLookup } from "@/lib/flag-days";
import { flagsFromRows, readyLegsFor } from "@/lib/flags-loader";
import { loadMarkedFineRows } from "@/lib/flag-dismissals-read";
import { homePointOf, routeLegPaths } from "@/lib/travel-times/hops";
import { loadHopModes } from "@/lib/hop-modes";
import { loadTravelLookupFor } from "@/lib/travel-times/read";
import { tripTodayISO } from "@/lib/trip-today";
import { homeMapPoint, routeMapCanDraw } from "@/lib/route-map";
import { computeProjection } from "@/lib/trip-projection";
import { groupStopsByChapter, chapterForStop } from "@/lib/chapters";
import { orderPlanStops } from "@/lib/plan-order";
import { ChapterChip } from "@/components/trip/chapter-chip";
import { CostAmounts } from "@/components/trip/cost-amounts";
import type {
  BudgetStopWithDates,
  BudgetItem,
  BudgetAccommodation,
  BudgetTransport,
} from "@/lib/money/budget";
import type {
  FlagTransport,
  FlagAccommodation,
  FlagItem,
} from "@/lib/flags";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatTile } from "@/components/trip/home/stat-tile";
import { StopBadge } from "@/components/plan/stop-badge";
import { Tile, NEUTRAL_TILE } from "@/components/trip/timeline";
import { HUE_CLASSES } from "@/lib/hues";
import { stopHue } from "@/lib/stop-colours";
import { cn } from "@/lib/cn";
import { PageHeader } from "@/components/ui/page-header";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";
import { EmptyState } from "@/components/ui/empty-state";
import { FlagList } from "@/components/trip/flag-list";
import { NeedsDatesEmpty } from "@/components/trip/needs-dates-empty";
import { MakeItFit } from "@/components/trip/make-it-fit";
import { RouteMapLoader as RouteMap } from "@/components/trip/route-map-loader";
import type { RouteMapStop } from "@/components/trip/route-map";
import { MapFallback } from "@/components/trip/route-map-fallback";
import type { FitStop } from "@/lib/make-it-fit";

export const metadata: Metadata = { title: "Summary" };

// ---------------------------------------------------------------------------
// Transport mode label helper
/** Exported for className assertion in tests — must match the JSX below. */
export const SUMMARY_DESKTOP_GRID_CLASS =
  "grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_21.25rem] lg:items-start";

/** Exported for className assertion in tests — must match the JSX below. */
export const SUMMARY_STOP_LIST_CLASS = "grid grid-cols-1 gap-3 min-[1400px]:grid-cols-2";
/** Exported for className assertion in tests — must match the JSX below.
 *  2×2 up to lg (LA-149): four equal columns at 768 truncate the money figure. */
export const SUMMARY_STAT_GRID_CLASS = "grid grid-cols-2 gap-3 lg:grid-cols-4";

// ---------------------------------------------------------------------------

const MODE_LABELS: Record<string, string> = {
  FLIGHT: "Flight",
  TRAIN: "Train",
  BUS: "Bus",
  CAR: "Car",
  FERRY: "Ferry",
  WALK: "Walk",
  OTHER: "Transport",
};

function modeLabel(mode: string) {
  return MODE_LABELS[mode] ?? mode;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function SummaryPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  // Membership is kept (not discarded) so Make it fit can gate its owner-only
  // Drop half — same predicate as the plan and compare pages (I5).
  const { user, membership } = await requireTripAccess(tripId);
  const isOwner = isTripOwnerOrAdmin(membership, user.email);

  // Policy (not a BND-2 spelling exemption): this dated view deliberately
  // always shows the real plan and ignores `?plan=` — see
  // docs/archive/architecture-sitrep-2026-09-22.md. Never wire in a variable plan here.
  const [rows, hopModes, markedFine] = await Promise.all([readPlan(tripId, user.id, null), loadHopModes(tripId), loadMarkedFineRows(tripId)]);
  const { trip } = rows;
  const slug = trip.slug ?? tripId;

  // For a date-less trip: still show rough Stops (if any), then the date-less notice.
  const span = tripSpan(trip, rows.stops);
  if (!span) {
    const roughStopsForDateless = rows.stops.filter((s) => s.arriveDate === null);
    // [] already when the chapters toggle is off (lib/plan-reads.ts).
    const datelessChapters = rows.chapters;

    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow={trip.name} title="Summary" trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />} />
        {roughStopsForDateless.length > 0 && (
          <section aria-labelledby="rough-heading-dateless">
            <div className="mb-4 flex items-center gap-2">
              <MapPin className="size-4 text-primary" aria-hidden="true" />
              <h2 id="rough-heading-dateless" className="font-display text-title font-semibold text-foreground">
                Stops added so far
              </h2>
            </div>
            <div className={SUMMARY_STOP_LIST_CLASS}>
              {roughStopsForDateless.map((stop) => {
                const nights = stop.nights ?? 1;
                const chapter = stop.chapterId
                  ? datelessChapters.find((c) => c.id === stop.chapterId)
                  : undefined;
                return (
                  <Card key={stop.id} className="p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 break-words font-display text-body font-semibold text-foreground">
                        {stop.name}
                      </h3>
                      {stop.country && (
                        <span className="text-body text-muted-foreground">{stop.country}</span>
                      )}
                      <span className="text-body text-muted-foreground">
                        ~{nights} night{nights === 1 ? "" : "s"}
                      </span>
                      {chapter && (
                        <ChapterChip name={chapter.name} colour={chapter.colour} />
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        )}
        <EmptyState
          icon={Calendar}
          title="No dates yet"
          description="Set your trip’s start and end dates to see a summary of your itinerary, budget, and flags."
        />
      </div>
    );
  }

  const { homeCurrency } = trip;
  const { start: startDate, end: endDate } = span;

  // Surprise (ADR 0051): already applied by readPlan — `rows.stops` carries
  // each Stop's shell + Surprise with hidden notes blanked, `rows.items` is
  // visible plan placements plus this plan's placeholders, and
  // `rows.accommodations` is already filtered to what the viewer may see.
  const v = rows.visibility;
  const allStops = rows.stops;
  const transports = rows.transports;
  const accommodations = rows.accommodations;
  // Plan placements only (Wishlist ideas excluded, ADR 0022) — the dated
  // views below render no Item list, and Flags only needs scheduled Items
  // and stop-attached things to do, never undated/unplaced Wishlist ideas.
  const items = rows.items;
  // Unfiltered: Summary shows no Cost lines, only buildBudget's totals.
  const costs = rows.costs;
  const exchangeRates = rows.exchangeRates;
  // Rough (date-less) stops are excluded from the dated summary and surface
  // as "not yet scheduled".
  const stops = allStops.filter((s) => s.arriveDate !== null);
  const roughStops = allStops.filter((s) => s.arriveDate === null);

  // ---------------------------------------------------------------------------
  // Apply FX rates to costs (same approach as budget page)
  // ---------------------------------------------------------------------------
  const costsWithRates = applyFxRatesToCosts({ costs, exchangeRates, homeCurrency });

  // ---------------------------------------------------------------------------
  // Build budget roll-up
  // ---------------------------------------------------------------------------
  // Cast stops to BudgetStopWithDates — `stops` above is already filtered to
  // dated rows, so chapter membership lookups will work and budget.byChapter
  // will be populated. The `arriveDate !== null` filter above guarantees the
  // date fields are non-null at runtime; narrow the Prisma types once here.
  // ADR 0038: a scheduled stop's position IS its dates — order canonically
  // before anything downstream (budget rollup, chapter grouping, route map)
  // groups or displays them by position. The fetch's orderBy stays sortOrder;
  // this is the dates-rule re-sort layered on top.
  const datedStops = orderPlanStops(
    stops.map((s) => ({
      ...s,
      arriveDate: s.arriveDate!,
      departDate: s.departDate!,
    })),
  );
  // readPlan returns every Chapter of the plan (dated and rough, [] when the
  // chapters toggle is off); only dated chapters group the dated summary.
  const chapters = rows.chapters.filter((c) => c.startDate !== null);
  const datedChapters = chapters.map((c) => ({
    ...c,
    startDate: c.startDate!,
    endDate: c.endDate!,
  }));

  const budgetStops: BudgetStopWithDates[] = datedStops.map((s) => ({
    id: s.id,
    name: s.name,
    timezone: s.timezone,
    arriveDate: s.arriveDate,
    departDate: s.departDate,
    sortOrder: s.sortOrder,
  }));

  // Unfiltered, minimal (lib/plan-reads.ts): not the `items`/`accommodations`
  // above (those are filtered for rendering and have no Accommodation
  // placeholder), so a hidden owner's row is here for buildBudget's
  // byStop/byDay to place its cost on the right Stop/day. Never rendered.
  const budgetItems: BudgetItem[] = rows.budgetItems;
  const budgetAccommodations: BudgetAccommodation[] = rows.budgetAccommodations;

  const budget = buildBudget({
    homeCurrency,
    costs: costsWithRates,
    stops: budgetStops,
    items: budgetItems,
    accommodations: budgetAccommodations,
    transports: transports as BudgetTransport[],
    tripStart: startDate,
    tripEnd: endDate,
    chapters: datedChapters,
    // Surprise (ADR 0051): hidden Costs stay in the totals but fold into one
    // "Surprise" byCategory row — Summary shows no Cost lines, so there is
    // nothing else here for the fragments to protect.
    surpriseOwnerIds: v.hiddenOwnerIds,
  });

  // ---------------------------------------------------------------------------
  // Detect flags
  // ---------------------------------------------------------------------------
  // The projection is computed from Stops/Transports already read above (spec
  // 2026-10-06 §C) — never `getTripProjection`, which would re-read them.
  const projection = computeProjection({ trip, stops: allStops, transports });
  const [travel, readyLegs] = await Promise.all([
    loadTravelLookupFor({ items, stops: allStops, transports, home: homePointOf(trip), hopModes }),
    readyLegsFor(trip, allStops, transports as FlagTransport[]),
  ]);

  // lib/flags-loader.ts's `flagsFromRows` is the same detectFlags input
  // assembly `get_flags`'s loadFlags uses, run here against rows this page
  // already fetched above and the projection just computed (no new query).
  const flags = span.rough ? [] : flagsFromRows({
    trip,
    allStops,
    transports: transports as FlagTransport[],
    accommodations: accommodations as FlagAccommodation[],
    items: items as FlagItem[],
    tripStart: startDate,
    tripEnd: endDate,
    projection,
    hiddenStopIds: v.hiddenStopIds,
    hiddenItemIds: v.hiddenItemIds,
    // The Trip's own today (every surface's, lib/trip-today.ts): the book-by Flags count from it.
    today: tripTodayISO(allStops, trip.homeTimezone),
    travel,
    hopModes,
    markedFine,
    readyLegs,
  });

  // ---------------------------------------------------------------------------
  // Make it fit — unified stop list for the engine
  // ---------------------------------------------------------------------------
  const fitStops: FitStop[] = [
    ...stops.map((s) => ({
      id: s.id,
      name: s.name,
      arriveDate: s.arriveDate ?? null,
      departDate: s.departDate ?? null,
      nights: s.nights ?? null,
      pinned: s.pinned ?? false,
      sortOrder: s.sortOrder ?? 0,
    })),
    ...roughStops.map((s) => ({
      id: s.id,
      name: s.name,
      arriveDate: null,
      departDate: null,
      nights: s.nights ?? null,
      pinned: s.pinned ?? false,
      sortOrder: s.sortOrder ?? 0,
    })),
  ].sort((a, b) => a.sortOrder - b.sortOrder);

  const isOverHardEnd = flags.some((f) => f.id === "hard-end-over");

  // ---------------------------------------------------------------------------
  // Derived data
  // ---------------------------------------------------------------------------
  const tripBasePath = tripPath(slug);
  const totalNights = nightsBetween(startDate, endDate);

  // Build lookup maps for the stops overview
  const accomByStopId = new Map<string, (typeof accommodations)[number]>();
  for (const acc of accommodations) {
    accomByStopId.set(acc.stopId, acc);
  }

  // Transport departing from each stop
  const transportFromStop = new Map<string, (typeof transports)[number]>();
  for (const t of transports) {
    if (t.fromStopId) {
      transportFromStop.set(t.fromStopId, t);
    }
  }

  // Each leg's departure date in its own zone (spec 2026-10-06 §G) — the
  // server renders in UTC, so a plain toLocaleDateString shows an early
  // Sydney flight on the day before.
  const stopTimezone = new Map(stops.map((s) => [s.id, s.timezone] as const));

  // Surprise: a Flag is dated from a Stop (or a Transport touching one) only when the viewer can see inside it.
  const hiddenStops = new Set(v.hiddenStopIds);
  const flagDayLookup: FlagDayLookup = {
    stopArrive: Object.fromEntries(allStops.filter((s) => !hiddenStops.has(s.id)).map((s) => [s.id, s.arriveDate])),
    transportDepart: Object.fromEntries(
      transports.flatMap((t) => {
        if (!t.depAt || hiddenStops.has(t.fromStopId ?? "") || hiddenStops.has(t.toStopId ?? "")) return [];
        const dateISO = transportTimeDisplay({
          depAt: new Date(t.depAt),
          arrAt: null,
          ...endZones(t, (id) => (id ? stopTimezone.get(id) : null)),
        }).dep?.dateISO;
        return dateISO ? [[t.id, dateISO]] : [];
      }),
    ),
  };

  // Budget by stop as a map
  const budgetByStopId = new Map<string, { costTotalMinor: number; paidTotalMinor: number }>();
  for (const bs of budget.byStop) {
    if (bs.stopId) budgetByStopId.set(bs.stopId, bs);
  }

  // Budget by chapter as a map (for chapter subtotals in headers)
  const budgetByChapterId = new Map<string, { costTotalMinor: number; paidTotalMinor: number }>();
  for (const bc of budget.byChapter) {
    budgetByChapterId.set(bc.chapterId, bc);
  }

  // Group stops by chapter for the itinerary section
  const stopGroups = groupStopsByChapter(datedStops, datedChapters);

  // Route map stops — coloured by the Stop's own sortOrder (lib/stop-colours),
  // the same rule Days and the plan editor use; the map resolves the hex
  // client-side.
  const mapStops: RouteMapStop[] = datedStops.map((s) => {
    const ch = chapterForStop(s, datedChapters);
    return {
      id: s.id,
      name: s.name,
      lat: s.lat,
      lng: s.lng,
      arriveDate: s.arriveDate,
      departDate: s.departDate,
      sortOrder: s.sortOrder,
      chapterName: ch?.name ?? null,
    };
  });

  const warningCount = flags.filter((f) => f.severity === "warning").length;
  const infoCount = flags.filter((f) => f.severity === "info").length;

  // Grand total values
  const { grandTotal } = budget;
  const hasActual = grandTotal.paidTotalMinor > 0;

  return (
    <div className="-mr-1.5 flex min-w-0 flex-col gap-8 overflow-x-clip pr-1.5">
      <PageHeader
        eyebrow={trip.name}
        title="Summary"
        meta={formatTripSpan(span, formatDateRange)}
        metaOnMobile
        trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
      />

      {/* ── Header stat bar ── */}
      <div className={SUMMARY_STAT_GRID_CLASS} data-testid="summary-stat-grid">
        <StatTile label="Stops" value={String(span.rough ? allStops.length : stops.length)} />
        <StatTile label="Nights" value={String(totalNights)} />
        <StatTile
          label={hasActual ? "Paid so far" : "Cost budget"}
          value={
            <span data-stat-money className="whitespace-normal break-words">
              {formatMoney(hasActual ? grandTotal.paidTotalMinor : grandTotal.costTotalMinor, homeCurrency)}
            </span>
          }
        />
        {!span.rough && <StatTile
          label="Flags"
          value={
            flags.length === 0 ? (
              "None"
            ) : (
              <span className="inline-flex items-center gap-3">
                {warningCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    {warningCount}
                    <TriangleAlert className="size-5" aria-hidden="true" />
                  </span>
                )}
                {infoCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    {infoCount}
                    <Info className="size-5" aria-hidden="true" />
                  </span>
                )}
                <span className="sr-only">{`${warningCount} warnings, ${infoCount} notes`}</span>
              </span>
            )
          }
        />}
      </div>

      {/* Bold Modular desktop (D6): main column (route + itinerary + flags)
          beside a right rail (budget summary). Mobile collapses to one column:
          rough → route → itinerary → flags → budget. */}
      <div className={SUMMARY_DESKTOP_GRID_CLASS} data-testid="summary-desktop-grid">
        <div className="flex flex-col gap-8">
          {/* ── Not yet scheduled ── */}
          {roughStops.length > 0 && (
            <section aria-labelledby="rough-heading">
          <SectionHeading id="rough-heading" icon={MapPin} title="Not yet scheduled" />
          <div className={SUMMARY_STOP_LIST_CLASS}>
            {roughStops.map((stop) => {
              const nights = stop.nights ?? 1;
              const chapter = stop.chapterId
                ? rows.chapters.find((c) => c.id === stop.chapterId)
                : undefined;
              return (
                <Card key={stop.id} data-stop-card className="overflow-hidden">
                  <div data-stop-band className={cn("h-1.5", HUE_CLASSES[stopHue(stop.sortOrder)].fill)} />
                  <div className="flex flex-wrap items-center gap-2 p-5">
                    <h3 className="min-w-0 break-words font-display text-body font-semibold text-foreground">
                      {stop.name}
                    </h3>
                    {stop.country && (
                      <span className="text-body text-muted-foreground">{stop.country}</span>
                    )}
                    <span className="text-body text-muted-foreground">
                      ~{nights} night{nights === 1 ? "" : "s"}
                    </span>
                    {chapter && (
                      <ChapterChip name={chapter.name} colour={chapter.colour} />
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {!span.rough && <>
      {/* ── Route Map ── */}
      <section aria-labelledby="map-heading">
        <SectionHeading id="map-heading" icon={MapPin} title="Route" />
        {/* RouteMap is client-only via dynamic import; the box is in the server HTML so nothing below moves when it arrives. A route that cannot draw never needs it: its card is drawn here. */}
        {routeMapCanDraw(mapStops) ? (
          <div className="h-[380px] w-full [&_[data-map-fallback]]:max-h-full [&_[data-map-fallback]]:overflow-y-auto">
            <RouteMap stops={mapStops} frameClassName="h-full rounded-lg shadow-hard-2" home={homeMapPoint(trip)} showReturn={trip.roundTrip ?? false} legPaths={routeLegPaths(datedStops, transports, travel, homePointOf(trip))} />
          </div>
        ) : (
          <MapFallback stops={mapStops} />
        )}
      </section>

      {/* ── Stops overview ── */}
      <Link href={tripSubPath(tripBasePath, "/plan")} className="text-body font-semibold text-primary hover:underline md:hidden">
        See the itinerary in Plan
      </Link>
      <section aria-labelledby="stops-heading" className="max-md:hidden">
        <SectionHeading id="stops-heading" icon={Calendar} title="Itinerary at a glance" />
        {stops.length === 0 ? (
          <p className="text-body text-muted-foreground">No stops added yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {(() => {
              // Global stop counter — preserve numbering across chapter groups
              let globalIdx = 0;
              const totalGroupedStops = stopGroups.reduce((n, g) => n + g.stops.length, 0);
              return stopGroups.map((group) => {
                const { chapter } = group;
                const chapterBudget = chapter ? budgetByChapterId.get(chapter.id) : undefined;

                return (
                  <div key={chapter?.id ?? "ungrouped"}>
                    {/* Chapter header — only when there is a chapter (or when
                        chapters exist and this group is ungrouped) */}
                    {chapter ? (
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <ChapterChip name={chapter.name} colour={chapter.colour} />
                          <span className="text-meta text-muted-foreground">
                            {formatDateRange(chapter.startDate, chapter.endDate)}
                          </span>
                        </div>
                        {chapterBudget && (
                          <CostAmounts
                            costTotalMinor={chapterBudget.costTotalMinor}
                            paidTotalMinor={chapterBudget.paidTotalMinor > 0 ? chapterBudget.paidTotalMinor : null}
                            currency={homeCurrency}
                            className="text-muted-foreground"
                          />
                        )}
                      </div>
                    ) : chapters.length > 0 ? (
                      <div className="mb-2 px-1">
                        <span className="text-meta font-semibold uppercase tracking-wide text-muted-foreground">
                          Ungrouped
                        </span>
                      </div>
                    ) : null}

                    {/* Per-stop cards */}
                    <div className={SUMMARY_STOP_LIST_CLASS}>
                      {group.stops.map((stop) => {
                        const stopNum = ++globalIdx;
                        const nights = nightsBetween(stop.arriveDate, stop.departDate);
                        const accom = accomByStopId.get(stop.id);
                        const transport = transportFromStop.get(stop.id);
                        const ModeIcon = transport ? TRANSPORT_MODE_META[transport.mode as TransportMode]?.icon : null;
                        const departDay = transport?.depAt
                          ? (transportTimeDisplay({
                              depAt: new Date(transport.depAt),
                              arrAt: null,
                              ...endZones(transport, (id) => (id ? stopTimezone.get(id) : null)),
                            }).dep?.dateISO ?? null)
                          : null;
                        const stopBudget = budgetByStopId.get(stop.id);
                        const perNight = stopBudget ? perNightMinor(stopBudget.costTotalMinor, nights) : null;
                        const isLast = globalIdx === totalGroupedStops;

                        return (
                          <Card key={stop.id} data-stop-card className="overflow-hidden">
                            <div data-stop-band className={cn("h-1.5", HUE_CLASSES[stopHue(stop.sortOrder)].fill)} />
                            <div className="p-5">
                            {/* Stop name + country; the cost block sits under
                                the name row on phones and to its right from sm,
                                so the name column is never squeezed (LA-144). */}
                            <div className="mb-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-start gap-2">
                                  <StopBadge number={stopNum} sortOrder={stop.sortOrder} rough={false} className="mt-0.5 size-6 shrink-0 rounded-full text-meta" />
                                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <h3 className="min-w-0 break-words font-display text-title font-semibold text-foreground">
                                      {stop.name}
                                    </h3>
                                    {stop.country && (
                                      <span className="shrink-0 text-body text-muted-foreground">
                                        {stop.country}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <p className="mt-0.5 text-body text-muted-foreground">
                                  {formatDateRange(stop.arriveDate, stop.departDate)}
                                  {" · "}
                                  {nights === 0
                                    ? "Same-day"
                                    : `${nights} night${nights === 1 ? "" : "s"}`}
                                </p>
                              </div>
                              {stopBudget && (
                                <div className="sm:shrink-0 sm:text-right">
                                  <p className="font-mono text-body font-semibold text-foreground">
                                    {formatMoney(stopBudget.costTotalMinor, homeCurrency)}
                                  </p>
                                  <p className="text-meta text-muted-foreground">
                                    cost
                                    {perNight !== null &&
                                      stopBudget.costTotalMinor > 0 &&
                                      ` · ${formatMoney(perNight, homeCurrency)}/night`}
                                  </p>
                                  {stopBudget.paidTotalMinor > 0 && (
                                    <p className="text-meta text-muted-foreground">
                                      paid {formatMoney(stopBudget.paidTotalMinor, homeCurrency)}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Accommodation: the name wraps; the range sits
                                on its own line under it on phones (LA-148). */}
                            {accom && (
                              <div className="mb-2 flex min-w-0 items-start gap-2 text-body text-muted-foreground">
                                <Home className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                                <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2">
                                  <span className="min-w-0 break-words">{accom.name}</span>
                                  <span className="shrink-0 text-meta opacity-60">
                                    {formatDayRange(accom.checkIn, accom.checkOut)}
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* Outbound transport */}
                            {transport && !isLast && (
                              <div className="mt-3 flex min-w-0 items-center gap-2 text-body text-muted-foreground">
                                <Tile icon={ModeIcon ?? undefined} className={NEUTRAL_TILE} />
                                <span className="min-w-0 break-words">
                                  {modeLabel(transport.mode)}
                                  {transport.depPlace ? ` from ${transport.depPlace}` : ""}
                                  {transport.arrPlace ? ` → ${transport.arrPlace}` : ""}
                                </span>
                                {departDay && (
                                  <Badge variant="outline" className="ml-auto shrink-0 text-meta font-mono">
                                    {shortDate(departDay)}
                                  </Badge>
                                )}
                              </div>
                            )}
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}
      </section>
      </>}

      {/* ── Flags ── */}
          <section aria-labelledby="flags-heading">
            <SectionHeading id="flags-heading" icon={FlagIcon} title="Trip health" />
            {isOverHardEnd && (
              <div className="mb-4">
                <MakeItFit
                  tripId={tripId}
                  stops={fitStops}
                  anchor={trip.startDate ?? null}
                  deadline={projection.deadline ?? null}
                  isOwner={isOwner}
                />
              </div>
            )}
            {span.rough ? (
              <NeedsDatesEmpty
                firmable
                planHref={tripSubPath(tripBasePath, "/plan")}
                icon={FlagIcon}
                tone="sun"
                fallback={null}
              />
            ) : (
              <FlagList flags={flags} tripId={tripId} tripBasePath={tripBasePath} dayLookup={flagDayLookup} />
            )}
          </section>
        </div>

        {/* ── Right rail ── */}
        <div className="flex flex-col gap-8">
          {/* ── Budget summary → right rail ── */}
          <section aria-labelledby="budget-heading">
            <SectionHeading id="budget-heading" icon={DollarSign} title="Budget summary" />
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-body font-semibold">
                  Total trip cost
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-6">
                <Stat
                  label="Cost"
                  value={formatMoney(grandTotal.costTotalMinor, homeCurrency)}
                />
                {grandTotal.paidTotalMinor > 0 && (
                  <Stat
                    label="Paid"
                    value={formatMoney(grandTotal.paidTotalMinor, homeCurrency)}
                  />
                )}
                {budget.hasMissingRates && (
                  <p className="w-full text-meta text-sun-text">
                    <TriangleAlert className="mr-1 inline size-3.5 align-text-bottom" aria-hidden="true" />
                    Some costs in {budget.missingRates.join(", ")} are excluded
                    (no FX rate available).
                  </p>
                )}
                {/* Category breakdown */}
                {budget.byCategory.length > 0 && (
                  <div className="w-full">
                    <div className="mb-2 flex items-baseline justify-between text-meta font-semibold uppercase tracking-wide text-muted-foreground">
                      <p>By category</p>
                      <p>Cost</p>
                    </div>
                    <div className="flex flex-col gap-1">
                      {budget.byCategory.map((bc) => (
                        <div
                          key={bc.category}
                          className="flex items-center justify-between text-body"
                        >
                          <span className="min-w-0 truncate text-muted-foreground">{bc.category}</span>
                          <span className="shrink-0 font-mono font-semibold">
                            {formatMoney(bc.costTotalMinor, homeCurrency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small layout sub-components (server-only, no separate file needed)
// ---------------------------------------------------------------------------

function SectionHeading({
  id,
  icon: Icon,
  title,
}: {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
}) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <Icon className="size-4 text-primary" aria-hidden="true" />
      <h2 id={id} className="font-display text-title font-semibold text-foreground">
        {title}
      </h2>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-meta font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="font-mono text-section font-semibold text-foreground">{value}</p>
    </div>
  );
}
