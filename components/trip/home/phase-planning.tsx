import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { nightsBetween } from "@/lib/dates";
import { tripSpan } from "@/lib/trip-span";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { describePhase, type TripPhase } from "@/lib/trip-phase";
import { loadHomePlanningData } from "@/lib/desktop-home-loader";
import { chapterForStop } from "@/lib/chapters";
import { Route } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { OfflineLine } from "@/components/trip/home/offline-line";
import { CountdownHero, type PhoneCoverPhoto } from "@/components/trip/home/countdown-hero";
import { BudgetGlance } from "@/components/trip/home/budget-glance";
import { QuickActions } from "@/components/trip/home/quick-actions";
import { RouteMapTile } from "@/components/trip/home/desktop/route-map-tile";
import { buildHomeMapStops } from "@/lib/home-map-stops";
import { MapFallback } from "@/components/trip/route-map-fallback";
import { routeMapCanDraw, type RouteMapStop } from "@/lib/route-map";
import { AnimatedList, AnimatedItem } from "@/components/ui/animated-list";
import { HOME_GRID_GAP, HOME_STACK } from "@/components/trip/home/spacing";

interface PhasePlanningProps {
  tripId: string;
  /** The Traveller reading Home (Surprise visibility and the reveal nudge, ADR 0051). */
  userId: string;
  trip: {
    id: string;
    name: string;
    startDate: string | null;
    endDate: string | null;
    /** For the projection's deadline (ADR 0068); omitted → none. */
    hardEndDate?: string | null;
    homeCurrency: string;
    drivingWindingFactor: number;
    drivingAvgSpeedKph: number;
    homeName: string | null;
    homeLat: number | null;
    homeLng: number | null;
    homeCountryCode: string | null;
    /** The Trip's Home base IANA timezone (TB-01) — required so Home's Flags always get it. */
    homeTimezone: string | null;
    roundTrip: boolean;
    chaptersEnabled: boolean;
  };
  today: string;
  phase: TripPhase; // "planning" | "final-prep"
  /** Home's Next steps list, built once by the page for both trees. */
  nextSteps?: ReactNode;
  /** The cover as a grid tile (spec E2), rendered by the page — it sits beside
   * the countdown hero here instead of full width above the Phase. */
  cover?: ReactNode;
  /** Whether `cover` is the Trip's photo. Without one, a Trip with a drawable
   * Stop shows no cover tile — the route map follows the countdown instead, never two maps. */
  coverIsPhoto?: boolean;
  /** Extra classes on the cover's grid item — the page passes "max-lg:hidden"
   * when a portrait cover shows as the frame or polaroid instead (spec
   * 2026-10-05 §I, 2026-12-03 §A). On the grid item, not the tile: a hidden tile inside a
   * visible cell would still claim a grid gap. */
  coverClassName?: string;
  /** A portrait cover for the countdown's phone polaroid; the page passes it
   * only when the band is hidden below lg. */
  phoneCoverPhoto?: PhoneCoverPhoto | null;
}

/** Exported for className assertion in tests — must match the JSX below. */
export const PLANNING_DESKTOP_GRID_CLASS =
  `grid grid-cols-1 ${HOME_GRID_GAP} lg:grid-cols-3 lg:grid-rows-[auto_auto] lg:items-stretch`;

/** The second row of tiles (map, next steps, quick actions) at tile widths. */
const PLANNING_TILE_ROW_CLASS = `grid grid-cols-1 ${HOME_GRID_GAP} lg:grid-cols-3 lg:items-start`;

export async function PhasePlanning({
  tripId,
  userId,
  trip,
  today,
  phase,
  nextSteps,
  cover,
  coverIsPhoto = false,
  coverClassName,
  phoneCoverPhoto,
}: PhasePlanningProps) {
  // This phase only renders for dated trips; bail safely if called otherwise.
  if (!trip.startDate) return <>{nextSteps}</>;

  const slug = await tripSlugFor(tripId);
  const homeCurrency = trip.homeCurrency;

  // One query path for the Home's planning data (lib/desktop-home-loader.ts),
  // shared with the desktop Home tiles on the same request.
  const { datedStops, planStops, datedChapters, budget } =
    await loadHomePlanningData(tripId, today, phase, trip, userId);

  const span = tripSpan(trip, planStops);

  // ---------------------------------------------------------------------------
  // Derive phase description for the hero
  // ---------------------------------------------------------------------------
  const description = describePhase({
    startDate: trip.startDate,
    endDate: trip.endDate,
    today,
  });

  // ---------------------------------------------------------------------------
  // Build route map stops (mirrors summary/page.tsx)
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Compose cards
  // ---------------------------------------------------------------------------
  const countdownHero = (
    <CountdownHero
      key="hero"
      description={description}
      span={span}
      nights={span ? nightsBetween(span.start, span.end) : 0}
      stopCount={planStops.length}
      homeCurrency={homeCurrency}
      urgent={phase === "final-prep"}
      phoneCover={phoneCoverPhoto}
    />
  );
  const hero =
    phase === "final-prep" ? (
      <div key="hero" className="flex flex-col gap-2">
        {countdownHero}
        <OfflineLine tripId={tripId} settingsHref={tripPath(slug, "/settings#offline")} className="text-muted-foreground" />
      </div>
    ) : (
      countdownHero
    );

  const actions = <QuickActions key="actions" tripId={tripId} phase={phase} />;

  const money = (
    <BudgetGlance
      key="budget"
      costTotalMinor={budget.grandTotal.costTotalMinor}
      paidTotalMinor={budget.grandTotal.paidTotalMinor}
      homeCurrency={homeCurrency}
      href={tripPath(slug, "/budget")}
    />
  );

  const mapIsHeader = !coverIsPhoto && routeMapCanDraw(mapStops);

  const route =
    mapStops.length > 0 ? (
      routeMapCanDraw(mapStops) ? (
        <div key="route" className="h-72">
          <RouteMapTile stops={buildHomeMapStops(planStops)} tripId={tripId} stopCount={planStops.length} mountWhen="phone" compact />
        </div>
      ) : (
        // The map is phone-only, so the card it would show is drawn here and hidden from lg up.
        <div key="route" className="lg:hidden">
          <MapFallback stops={mapStops} />
        </div>
      )
    ) : (
      // Kit shared/states.jsx "Plan" empty: the route has nothing to draw yet.
      <EmptyState
        key="route"
        icon={Route}
        tone="teal"
        title={planStops.length === 0 ? "No stops yet" : planStops.length === 1 ? "1 stop" : `${planStops.length} stops`}
        description={
          planStops.length === 0
            ? "Add the first place. The route fills in as you go."
            : "Give your stops dates to see the route."
        }
      />
    );

  // The phone Home before the trip (the page renders the desktop Home from lg):
  // one column in the order cover → hero → route → Next steps → money →
  // actions; the map is never first.
  return (
    <div className={HOME_STACK}>
      {/* Spec H4: staggered entrance for the home tile grids on mount. */}
      <AnimatedList
        as="div"
        className={PLANNING_DESKTOP_GRID_CLASS}
        data-testid="planning-desktop-grid"
        staggerOnMount
      >
        {/* Grid-placement classes go on the AnimatedItem, the direct grid
            child: row-span/col-span only take effect on the element that IS
            the grid item, not a nested descendant of it. */}
        <AnimatedItem key="hero" index={0} className="lg:row-span-2">{hero}</AnimatedItem>
        {/* Phones keep the single-column Home unchanged: the cover band
            sits ABOVE the hero (-order-1), and returns to grid order beside
            the hero at lg. */}
        {mapIsHeader ? null : cover ? (
          <AnimatedItem key="cover" index={1} className={cn("-order-1 lg:order-none", coverClassName)}>
            {cover}
          </AnimatedItem>
        ) : null}
      </AnimatedList>
      <AnimatedList
        as="div"
        className={PLANNING_TILE_ROW_CLASS}
        data-testid="planning-tile-row"
        staggerOnMount
      >
        <AnimatedItem key="route" index={0}>{route}</AnimatedItem>
        {nextSteps ? <AnimatedItem key="next-steps" index={1}>{nextSteps}</AnimatedItem> : null}
        {/* lg:hidden on the grid item too: an un-hidden empty grid cell would still claim a track + gap. */}
        <AnimatedItem key="money" index={3} className="lg:hidden">
          <div className={`${HOME_STACK} lg:hidden`} data-home-money>
            {money}
          </div>
        </AnimatedItem>
        <AnimatedItem key="actions" index={4}>{actions}</AnimatedItem>
      </AnimatedList>
    </div>
  );
}
