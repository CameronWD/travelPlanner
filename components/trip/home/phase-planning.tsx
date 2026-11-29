import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { daysBetween } from "@/lib/dates";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { describePhase, type TripPhase } from "@/lib/trip-phase";
import { loadHomePlanningData } from "@/lib/desktop-home-loader";
import { chapterForStop } from "@/lib/chapters";
import { Route } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { OfflineLine } from "@/components/trip/home/offline-line";
import { CountdownHero } from "@/components/trip/home/countdown-hero";
import { NextStepsCard } from "@/components/trip/home/next-steps-card";
import { StillToBookCard } from "@/components/trip/home/still-to-book-card";
import { STILL_TO_BOOK_LIMIT_PHONE } from "@/lib/still-to-book";
import { BudgetGlance } from "@/components/trip/home/budget-glance";
import { QuickActions } from "@/components/trip/home/quick-actions";
import { RouteMapLoader as RouteMap } from "@/components/trip/route-map-loader";
import { MapFallback } from "@/components/trip/route-map-fallback";
import { routeMapCanDraw, type RouteMapStop } from "@/lib/route-map";
import { UpcomingPaymentsCard } from "@/components/trip/upcoming-payments-card";
import { StatTile } from "@/components/trip/home/stat-tile";
import { formatMoneyAuto } from "@/lib/money/money";
import { paymentAmountLabel } from "@/lib/money/upcoming-payments";
import type { ReminderItem } from "@/server/actions/reminders";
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
  /** The trip Home's Reminders card, rendered by the page for every Phase —
   * this phase places it last, full width below the tile grids. */
  reminders?: ReactNode;
  /** The Reminders the page already listed for that card — summarised in the
   * "Reminders" stat tile (count + next), so no second query. */
  reminderItems?: ReminderItem[];
  /** The cover as a grid tile (spec E2), rendered by the page — it sits beside
   * the countdown hero here instead of full width above the Phase. */
  cover?: ReactNode;
  /** Whether `cover` is the Trip's photo. Without one, a Trip with a drawable
   * Stop shows the route map in the cover's place instead — never two maps. */
  coverIsPhoto?: boolean;
  /** Extra classes on the cover's grid item — the page passes "max-sm:hidden"
   * when the phone header shows a portrait cover frame instead (spec
   * 2026-10-05 §I). On the grid item, not the tile: a hidden tile inside a
   * visible cell would still claim a grid gap. */
  coverClassName?: string;
}

/** Exported for className assertion in tests — must match the JSX below. */
export const PLANNING_DESKTOP_GRID_CLASS =
  `grid grid-cols-1 ${HOME_GRID_GAP} lg:grid-cols-3 lg:grid-rows-[auto_auto] lg:items-stretch`;

/** The second row of tiles (map, next steps, quick actions) at tile widths. */
const PLANNING_TILE_ROW_CLASS = `grid grid-cols-1 ${HOME_GRID_GAP} lg:grid-cols-3 lg:items-start`;

const MAP_HEADER_BOX_CLASS =
  "h-56 w-full sm:h-48 [&_[data-map-fallback]]:max-h-full [&_[data-map-fallback]]:overflow-y-auto";

export async function PhasePlanning({
  tripId,
  userId,
  trip,
  today,
  phase,
  reminders,
  reminderItems = [],
  cover,
  coverIsPhoto = false,
  coverClassName,
}: PhasePlanningProps) {
  // This phase only renders for dated trips; bail safely if called otherwise.
  // Reminders still need a home even in this defensive branch, since the
  // page passes them in regardless of phase.
  if (!trip.startDate) return <>{reminders}</>;

  const slug = await tripSlugFor(tripId);
  const startDate = trip.startDate!;
  const endDate = trip.endDate ?? startDate;
  const homeCurrency = trip.homeCurrency;

  // One query path for the Home's planning data (lib/desktop-home-loader.ts),
  // shared with the desktop Home tiles on the same request.
  const { datedStops, planStops, datedChapters, budget, upcomingPayments, steps: allSteps, stillToBook } =
    await loadHomePlanningData(tripId, today, phase, trip, userId);
  const steps = allSteps.slice(0, 4);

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
      startDate={trip.startDate}
      endDate={trip.endDate}
      nights={daysBetween(startDate, endDate)}
      stopCount={planStops.length}
      homeCurrency={homeCurrency}
      urgent={phase === "final-prep"}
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

  const nextSteps = (
    <NextStepsCard key="steps" steps={steps} seeAllHref={tripPath(slug, "/summary")} />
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

  const upcomingEl = (
    <UpcomingPaymentsCard key="upcoming-payments" payments={upcomingPayments} tripId={tripId} tripSlug={slug} />
  );

  const mapIsHeader = !coverIsPhoto && routeMapCanDraw(mapStops);

  const route =
    mapStops.length > 0 ? (
      // The map draws its own kit frame (2px outline, hard shadow) — no Card around it.
      mapIsHeader ? (
        // The box is in the server HTML at the cover tile's size; the map only fills it.
        <div key="route" className={MAP_HEADER_BOX_CLASS}>
          <RouteMap stops={mapStops} frameClassName="h-full rounded-lg shadow-hard-2" mountWhen="phone" />
        </div>
      ) : routeMapCanDraw(mapStops) ? (
        <RouteMap key="route" stops={mapStops} aspect="4/3" mountWhen="phone" />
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
        title="No stops yet"
        description={
          planStops.length === 0
            ? "Add the first place. The route fills in as you go."
            : "Give your stops dates to see the route."
        }
      />
    );

  // Stat tiles beside the hero (spec E1) — fed by what this page already
  // built for BudgetGlance / UpcomingPaymentsCard and the page's Reminders.
  const nextPayment = upcomingPayments[0] ?? null;
  const nextReminder = reminderItems[0] ?? null;
  // The tiles are the desktop's money + reminders summary; on a phone the
  // full money cards keep their slot below Next steps instead (layout
  // unchanged there), so the tiles only show from lg.
  const statTiles = [
    <StatTile
      key="cost"
      className="hidden lg:flex"
      tone="sun"
      label="Cost so far"
      value={formatMoneyAuto(budget.grandTotal.costTotalMinor, homeCurrency)}
      sub={<>{formatMoneyAuto(budget.grandTotal.paidTotalMinor, homeCurrency)} paid</>}
      href={tripPath(slug, "/budget")}
    />,
    <StatTile
      key="next-payment"
      className="hidden lg:flex"
      tone="teal"
      label="Next payment"
      value={nextPayment ? paymentAmountLabel(nextPayment, formatMoneyAuto) : "Nothing due"}
      sub={nextPayment ? `${nextPayment.label} · ${paymentWhen(nextPayment.daysUntil)}` : "No unpaid cost has a due date"}
      href={tripPath(slug, "/budget")}
    />,
    <StatTile
      key="reminders"
      className="hidden lg:flex"
      tone="lilac"
      label="Reminders"
      value={reminderItems.length}
      sub={nextReminder ? `Next: ${nextReminder.title}` : "Nothing to remember yet"}
    />,
  ];

  // Kit DHome.jsx grid (spec E1): the coral countdown hero spans two rows of
  // the three-column grid, the cover tile and the stat tiles beside it; the
  // map, next steps and quick actions follow at tile widths; Reminders last,
  // full width. On a phone every grid collapses to one column in the order
  // cover → hero → route → next steps → money → actions → reminders.
  return (
    <div className={HOME_STACK}>
      {/* Spec H4: staggered entrance for the home tile grids on mount. */}
      <AnimatedList
        as="div"
        className={PLANNING_DESKTOP_GRID_CLASS}
        data-testid="planning-desktop-grid"
        staggerOnMount
      >
        {/* Grid-placement/visibility classes that used to live on the tile's
            own root element must be repeated on the AnimatedItem: it is now
            the direct grid child, and row-span/col-span (and the stat tiles'
            `hidden` at non-lg — an un-hidden empty grid cell would still eat
            a track + gap) only take effect on the element that IS the grid
            item, not a nested descendant of it. */}
        <AnimatedItem key="hero" index={0} className="lg:row-span-2">{hero}</AnimatedItem>
        {/* Phones keep the single-column Home unchanged: the cover band
            sits ABOVE the hero (-order-1), and returns to grid order beside
            the hero at lg. */}
        {mapIsHeader ? (
          <AnimatedItem key="route" index={1} className="-order-1 lg:hidden">
            {route}
          </AnimatedItem>
        ) : cover ? (
          <AnimatedItem key="cover" index={1} className={cn("-order-1 lg:order-none", coverClassName)}>
            {cover}
          </AnimatedItem>
        ) : null}
        {statTiles.map((tile, i) => (
          <AnimatedItem
            key={typeof tile.key === "string" ? tile.key : `stat-${i}`}
            index={(mapIsHeader || cover ? 2 : 1) + i}
            className="hidden lg:flex"
          >
            {tile}
          </AnimatedItem>
        ))}
      </AnimatedList>
      <AnimatedList
        as="div"
        className={PLANNING_TILE_ROW_CLASS}
        data-testid="planning-tile-row"
        staggerOnMount
      >
        {mapIsHeader ? null : <AnimatedItem key="route" index={0}>{route}</AnimatedItem>}
        <AnimatedItem key="next-steps" index={1}>{nextSteps}</AnimatedItem>
        {/* Spec 2026-10-17 R2: what is still To book; no tile when nothing is. */}
        {stillToBook.length > 0 ? (
          <AnimatedItem key="still-to-book" index={2}>
            <StillToBookCard rows={stillToBook} limit={STILL_TO_BOOK_LIMIT_PHONE} />
          </AnimatedItem>
        ) : null}
        {/* This tile is lg:hidden itself (spec E1's desktop stat tiles take
            over from lg) — repeated on the AnimatedItem grid item for the
            same reason as the desktop grid above: an un-hidden empty grid
            cell would still claim a track + gap at lg. */}
        <AnimatedItem key="money" index={3} className="lg:hidden">
          <div className={`${HOME_STACK} lg:hidden`} data-home-money>
            {money}
            {upcomingEl}
          </div>
        </AnimatedItem>
        <AnimatedItem key="actions" index={4}>{actions}</AnimatedItem>
      </AnimatedList>
      {reminders}
    </div>
  );
}

/** The "Next payment" tile's timing, in the Upcoming payments card's words. */
function paymentWhen(daysUntil: number): string {
  if (daysUntil === 0) return "due today";
  if (daysUntil === 1) return "due tomorrow";
  if (daysUntil > 1) return `due in ${daysUntil} days`;
  return "overdue";
}
