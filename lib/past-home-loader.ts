/**
 * The Past Home's ONE query path (spec D, Task 17): the phone Phase
 * (components/trip/home/phase-past.tsx, layout "phone") and the desktop (lg+)
 * tile grid (same component, layout "desktop") both render the wrap-up from
 * this model on the same request. Wrapped in React's `cache()` and keyed on
 * primitives, so the second call is free.
 *
 * Deliberately NO auth import: the only caller is the trip Home page, which
 * has already run `requireTripAccess`.
 *
 * Surprise (ADR 0051): `viewerId` is the Traveller reading Home; the
 * visibility loader runs before the wave and its fragments go into the Item
 * and Accommodation reads, so nothing inside a Surprise hidden from them
 * leaves the database. Costs are read whole: money stays in the trip cost and
 * paid-so-far totals (CONTEXT.md Surprise), and this Home renders no lines.
 */
import { cache } from "react";
import { db } from "@/lib/db";
import { nightsBetween } from "@/lib/dates";
import {
  buildBudget,
  applyFxRatesToCosts,
  type BudgetStop,
  type BudgetItem,
  type BudgetAccommodation,
  type BudgetTransport,
} from "@/lib/money/budget";
import { buildSpendSoFar } from "@/lib/money/spend-so-far";
import { paidPct } from "@/lib/money/summary-lines";
import type { RouteMapStop } from "@/lib/route-map";
import { orderPlanStops } from "@/lib/plan-order";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import { countSnacksWaiting } from "@/lib/snack-loader";
import { TRAVELLER_SELECT, travellerFirstName } from "@/lib/traveller";
import { journalDatesToCatchUp } from "@/lib/waiting-on-me";

const COST_SELECT = {
  id: true,
  costMinor: true,
  paidMinor: true,
  paidCurrency: true,
  currency: true,
  rateToHome: true,
  paidAt: true,
  refundMinor: true,
  refundedAt: true,
  ownerType: true,
  ownerId: true,
  label: true,
  category: true,
  settlement: true,
} as const;

export interface TravellerWaiting {
  /** First name; null for the viewer. */
  name: string | null;
  journalDays: number;
  snacks: number;
}

/** Each Traveller with something Waiting on you, in the order they joined the Trip. */
async function loadEveryonesWaiting(tripId: string, viewerId: string): Promise<TravellerWaiting[]> {
  const [members, entries, window] = await Promise.all([
    db.tripMember.findMany({
      where: { tripId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { user: { select: TRAVELLER_SELECT } },
    }),
    db.journalEntry.findMany({ where: { tripId }, select: { authorId: true, date: true } }),
    loadJournalWindow(tripId),
  ]);
  const everyone = await Promise.all(
    members.map(async ({ user }) => ({
      name: user.id === viewerId ? null : travellerFirstName(user),
      journalDays: journalDatesToCatchUp(window, entries.filter((e) => e.authorId === user.id).map((e) => e.date)).length,
      snacks: await countSnacksWaiting(tripId, user.id),
    })),
  );
  return everyone.filter((w) => w.journalDays > 0 || w.snacks > 0);
}

async function loadPastHomeUncached(
  tripId: string,
  tripStart: string,
  tripEnd: string | null,
  homeCurrency: string,
  viewerId: string,
  wrapped: boolean,
) {
  const v = await loadSurpriseVisibility(tripId, viewerId);
  const startDate = tripStart;
  const endDate = tripEnd ?? startDate;

  const [
    datedStopsRaw,
    transports,
    accommodations,
    items,
    costs,
    exchangeRates,
    journalCount,
    waiting,
  ] = await Promise.all([
    db.stop.findMany({
      where: { tripId, arriveDate: { not: null } },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        lat: true,
        lng: true,
        timezone: true,
        arriveDate: true,
        departDate: true,
        sortOrder: true,
      },
    }),
    db.transport.findMany({
      where: { tripId },
      select: {
        id: true,
        mode: true,
        fromStopId: true,
        toStopId: true,
        depAt: true,
        arrAt: true,
      },
    }),
    db.accommodation.findMany({
      where: { tripId, ...v.where.accommodation },
      select: {
        id: true,
        stopId: true,
        name: true,
        checkIn: true,
        checkOut: true,
      },
    }),
    db.item.findMany({
      where: { tripId, ...v.where.item },
      select: {
        id: true,
        stopId: true,
        category: true,
        date: true,
        startTime: true,
        endTime: true,
      },
    }),
    db.cost.findMany({
      where: { tripId },
      orderBy: { createdAt: "asc" },
      select: COST_SELECT,
    }),
    db.exchangeRate.findMany({
      where: { tripId },
      select: { base: true, quote: true, rate: true },
    }),
    db.journalEntry.count({ where: { tripId } }),
    wrapped ? null : loadEveryonesWaiting(tripId, viewerId),
  ]);

  // ---------------------------------------------------------------------------
  // Apply FX rates to costs
  // ---------------------------------------------------------------------------
  const costsWithRates = applyFxRatesToCosts({ costs, exchangeRates, homeCurrency });

  // ---------------------------------------------------------------------------
  // Narrow nullable date fields
  // ---------------------------------------------------------------------------
  // ADR 0038: a scheduled stop's position IS its dates — re-sort canonically
  // before rendering (the route map reads this array's order); the fetch's
  // orderBy stays sortOrder.
  const datedStops = orderPlanStops(
    datedStopsRaw.map((s) => ({
      ...s,
      arriveDate: s.arriveDate!,
      departDate: s.departDate!,
    })),
  );

  // ---------------------------------------------------------------------------
  // Build budget roll-up
  // ---------------------------------------------------------------------------
  const budgetStops: BudgetStop[] = datedStops.map((s) => ({
    id: s.id,
    name: s.name,
    timezone: s.timezone,
  }));

  const budget = buildBudget({
    homeCurrency,
    costs: costsWithRates,
    stops: budgetStops,
    items: items as BudgetItem[],
    accommodations: accommodations as BudgetAccommodation[],
    transports: transports as BudgetTransport[],
    tripStart: startDate,
    tripEnd: endDate,
    surpriseOwnerIds: v.hiddenOwnerIds,
  });

  // ---------------------------------------------------------------------------
  // Derived values
  // ---------------------------------------------------------------------------
  const totalNights = nightsBetween(startDate, endDate);
  const { grandTotal } = budget;

  // Spend retro: use trip end as "today" so tripElapsedPct reads 100 %.
  // Fed the same FX-applied costs as the budget roll-up, so "Trip cost" and
  // "of X cost" can never disagree on a multi-currency trip.
  const spend = buildSpendSoFar({
    costs: costsWithRates,
    homeCurrency,
    tripStart: startDate,
    tripEnd: endDate,
    today: endDate,
  });

  const mapStops: RouteMapStop[] = datedStops.map((s) => ({
    id: s.id,
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    arriveDate: s.arriveDate,
    departDate: s.departDate,
    sortOrder: s.sortOrder,
  }));

  // ---------------------------------------------------------------------------
  // Final spend derived values
  // ---------------------------------------------------------------------------
  const stopCount = datedStops.length;
  const visibleStopCount = datedStops.filter((s) => !v.hiddenStopIds.includes(s.id)).length;
  const paidSoFarMinor = spend.paidSoFarMinor;
  const costTotalMinor = spend.costTotalMinor;
  const varianceMinor = spend.varianceMinor;
  const underBudget = varianceMinor <= 0;
  const pct = paidPct(paidSoFarMinor, costTotalMinor);

  return {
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
  };
}

export const loadPastHome = cache(loadPastHomeUncached);
