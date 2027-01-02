import type { ReactNode } from "react";
import Link from "next/link";
import { NotebookPen, PlaneTakeoff, Route } from "lucide-react";
import { formatMoney } from "@/lib/money/money";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { loadPastHome } from "@/lib/past-home-loader";
import { phaseLabel } from "@/lib/trip-phase";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { RouteMapLoader as RouteMap } from "@/components/trip/route-map-loader";
import { routeMapCanDraw } from "@/lib/route-map";
import { PastDesktopGrid } from "@/components/trip/home/desktop/desktop-home-grid";
import { CountdownTile, type CountdownTileProps } from "@/components/trip/home/desktop/countdown-tile";
import { HOME_GRID_GAP, HOME_STACK } from "@/components/trip/home/spacing";
import { WrapPrompt } from "@/components/wrapped/wrap-prompt";
import { WrappedWayIn } from "@/components/wrapped/wrapped-way-in";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface PhasePastProps {
  tripId: string;
  /** The Traveller reading Home (Surprise visibility, ADR 0051). */
  userId: string;
  trip: {
    id: string;
    name: string;
    startDate: string | null;
    endDate: string | null;
    homeCurrency: string;
    wrappedAt: Date | null;
  };
  /** Home's Next steps list, built once by the page for both trees; the page
   * passes it only when it is not empty. */
  nextSteps?: ReactNode;
  /** "phone" (default): the recap + rail, unchanged. "desktop": the same
   * wrap-up content as tiles on the lg+ 12-column grid (spec D), under the
   * page's HomeHeader. Both read the same cache()d model (lib/past-home-loader). */
  layout?: "phone" | "desktop";
  /** Desktop only: the Trip's cover for the countdown tile's polaroid. */
  cover?: CountdownTileProps["cover"];
  /** Phone only: the full-width generated or photo cover band above the recap. */
  phoneCover?: ReactNode;
  /** Phone only: whether the Trip has a cover photo. Without one the route map is the only map, so the band steps aside. */
  coverIsPhoto?: boolean;
}

// ---------------------------------------------------------------------------
// Exported constant — tested by phase-past.test.tsx
// ---------------------------------------------------------------------------

/** Exported for className assertion in tests — must match the JSX below. */
export const PAST_DESKTOP_GRID_CLASS =
  `grid grid-cols-1 ${HOME_GRID_GAP} lg:grid-cols-[minmax(0,1fr)_21.25rem] lg:items-start`;

/**
 * Exported for className assertion in tests — must match the JSX below.
 * Stacked below `sm` so the two CTA buttons' full label text (e.g. "Plan
 * another trip") never gets clipped at 320–374px viewports; side by side
 * from `sm` up; stacked again at `lg`, where they sit in the 340px rail.
 *
 * Deliberately NOT the shared HOME_STACK/HOME_GRID_GAP (spec §E, spacing.ts):
 * this is the gap between the two CTA buttons themselves, not between
 * cards/tiles — inner-tile content, which spacing.ts's own scope note
 * excludes. Left at its pre-existing gap-3. Named in the
 * spacing.test.ts guard's allowlist for the same reason.
 */
export const PAST_CTAS_ROW_CLASS = "flex flex-col gap-3 sm:flex-row lg:flex-col";

const MAP_BOX_CLASS = "w-full [&_[data-map-fallback]]:max-h-full [&_[data-map-fallback]]:overflow-y-auto";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export async function PhasePast({ tripId, userId, trip, nextSteps, layout = "phone", cover = null, phoneCover, coverIsPhoto = false }: PhasePastProps) {
  const ref = await tripSlugFor(tripId);
  if (!trip.startDate) return <>{nextSteps}</>;

  const {
    totalNights,
    grandTotal,
    mapStops,
    stopCount,
    visibleStopCount,
    paidSoFarMinor,
    costTotalMinor,
    varianceMinor,
    underBudget,
    pct,
    journalCount,
    waiting,
  } = await loadPastHome(tripId, trip.startDate, trip.endDate, trip.homeCurrency, userId, trip.wrappedAt !== null);

  // ---------------------------------------------------------------------------
  // Compose cards — kit shared/onthego.jsx "Summary": a title, then the
  // StatCard row (teal nights · sun trip cost · lilac paid so far).
  // ---------------------------------------------------------------------------
  const wrapHeading = (
    <h2 className="font-display text-page font-extrabold leading-none tracking-[-0.04em] text-foreground lg:text-display">
      That’s a wrap
    </h2>
  );

  const nightsStat = (
    <StatCard
      tone="teal"
      label="Nights"
      value={totalNights}
      sub={`${stopCount} ${stopCount === 1 ? "stop" : "stops"}`}
    />
  );
  const costStat = (
    <StatCard
      tone="sun"
      label="Trip cost"
      value={formatMoney(grandTotal.costTotalMinor, trip.homeCurrency)}
    />
  );
  const paidStat = (className?: string) => (
    <StatCard
      tone="lilac"
      label="Paid so far"
      value={formatMoney(paidSoFarMinor, trip.homeCurrency)}
      progress={pct}
      className={className}
      sub={
        <span className="flex flex-wrap items-center gap-1.5">
          <span>
            {pct}% of {formatMoney(costTotalMinor, trip.homeCurrency)} cost
          </span>
          {/* Under/over is a state: status tokens, not an accent hue. */}
          <Badge variant={underBudget ? "success" : "destructive"}>
            {formatMoney(Math.abs(varianceMinor), trip.homeCurrency)} {underBudget ? "under" : "over"}
          </Badge>
        </span>
      }
    />
  );

  const recap = (
    <div className={HOME_STACK}>
      {wrapHeading}
      <div className={`grid grid-cols-2 ${HOME_GRID_GAP} lg:grid-cols-3`}>
        {nightsStat}
        {costStat}
        {paidStat("col-span-2 lg:col-span-1")}
      </div>
    </div>
  );

  // Taller as the desktop grid's full-width row than in the phone column.
  const routeMapAt = (height: number, mountWhen: "phone" | "desktop") => mapStops.length > 0 ? (
    // The map draws its own kit frame (2px outline, hard shadow) — no Card around it.
    mountWhen === "phone" ? (
      // The box is in the server HTML at the map's final height; the map only fills it.
      <div style={{ height }} className={MAP_BOX_CLASS}>
        <RouteMap stops={mapStops} frameClassName="h-full rounded-lg shadow-hard-2" mountWhen={mountWhen} />
      </div>
    ) : (
      <RouteMap stops={mapStops} height={height} mountWhen={mountWhen} />
    )
  ) : (
    // Kit shared/states.jsx "Plan" empty — the route has nothing to draw.
    <EmptyState
      icon={Route}
      tone="teal"
      title="No stops yet"
      description="Give the places you went dates to see the route."
    />
  );

  const wrappedCard = waiting ? (
    <WrapPrompt tripId={tripId} slug={ref} nights={totalNights} stops={visibleStopCount} waiting={waiting} />
  ) : (
    <WrappedWayIn href={tripPath(ref, "/wrapped")} nights={totalNights} stops={visibleStopCount} />
  );

  const ctas = (
    <div className={PAST_CTAS_ROW_CLASS}>
      <Button asChild variant="primary" className="sm:flex-1 lg:flex-none">
        <Link prefetch={false} href={tripPath(ref, "/journal")}>
          <NotebookPen className="size-4" aria-hidden="true" />
          {journalCount === 0
            ? "Write your first journal entry"
            : "Finish your journal"}
        </Link>
      </Button>
      <Button asChild variant="secondary" className="sm:flex-1 lg:flex-none">
        <Link prefetch={false} href="/trips/new">
          <PlaneTakeoff className="size-4" aria-hidden="true" />
          Plan another trip
        </Link>
      </Button>
    </div>
  );

  // ---------------------------------------------------------------------------
  // Desktop (lg+, spec D): the same wrap-up — no new content — as tiles on
  // the 12-column grid. Row 1 the "Back home" countdown tile beside "That's a
  // wrap" + the CTAs; row 2 the three stat tiles; row 3 the route map.
  // ---------------------------------------------------------------------------
  if (layout === "desktop") {
    return (
      <div className={HOME_STACK}>
        {wrappedCard}
        <PastDesktopGrid
          hasCover={cover != null}
          countdown={
            <CountdownTile
              href={tripPath(ref, "/plan")}
              status={phaseLabel("past")}
              countdown={{ kind: "home" }}
              firstLeg={null}
              cover={cover}
              tripId={tripId}
            />
          }
          wrap={
            <Card radius="xl" shadow={3} className="flex min-h-0 flex-col gap-4 p-6">
              {wrapHeading}
              {/* Heading→CTAs gap inside this one Card — inner-tile content,
                  out of scope for the between-cards rule (spacing.ts); left at
                  its pre-existing gap-3. Named in the spacing.test.ts guard's
                  allowlist for the same reason. */}
              <div className="flex flex-col gap-3">{ctas}</div>
            </Card>
          }
          stats={[nightsStat, costStat, paidStat("h-full")]}
          nextSteps={nextSteps}
          map={routeMapAt(320, "desktop")}
        />
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Render — full-width recap (title + stat row), then a main column (route
  // map) beside a right rail (CTAs). On mobile the grid collapses to one
  // column: recap → route map → CTAs.
  // ---------------------------------------------------------------------------
  return (
    <div className={HOME_STACK}>
      {wrappedCard}
      {coverIsPhoto || !routeMapCanDraw(mapStops) ? phoneCover : null}
      {recap}
      <div className={PAST_DESKTOP_GRID_CLASS} data-testid="past-grid">
        {/* Main: route map */}
        <div className={`${HOME_STACK} lg:order-1`}>
          {routeMapAt(200, "phone")}
        </div>
        {/* Rail: CTAs */}
        <div className={`${HOME_STACK} lg:order-2`} data-home-aside>
          {ctas}
          {nextSteps}
        </div>
      </div>
    </div>
  );
}
