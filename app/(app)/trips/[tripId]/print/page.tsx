import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  MapPin,
  Moon,
  Home,
  ArrowRight,
  LogIn,
  LogOut,
  Clock,
} from "lucide-react";
import { readPlan } from "@/lib/plan-reads";
import { requireTripAccess } from "@/lib/guards";
import { formatMoney } from "@/lib/money/money";
import { formatDateRange, formatLongDate, nightsBetween } from "@/lib/dates";
import { zoneLabel } from "@/lib/time-display";
import { buildItinerary, orderDayEntries } from "@/lib/itinerary";
import { buildBudget, applyFxRatesToCosts } from "@/lib/money/budget";
import { cn } from "@/lib/cn";
import { homeMapPoint } from "@/lib/route-map";
import { homePointOf } from "@/lib/travel-times/hops";
import { staticMapUrl } from "@/lib/map/static-map";
import { mapsConfig, staticMapId } from "@/lib/map/google-config";
import { PrintMapImage } from "./print-map-image";
import { loadRouteLegPaths } from "@/lib/travel-times/read";
import { PrintButton } from "./print-button";
import type { BudgetStop, BudgetItem, BudgetAccommodation, BudgetTransport } from "@/lib/money/budget";
import type { TransportMode } from "@/lib/enum-values";

export const metadata: Metadata = { title: "Print" };

// ---------------------------------------------------------------------------
// Transport mode labels (minimal set — no icon deps for print)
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
// Shared classes — kit type and 2px outlines on screen; on paper, hairlines,
// square corners and no shadows (Task 15: print is a light, tokens-only pass).
// ---------------------------------------------------------------------------

const PRINT_H2_CLASS = "mb-4 font-display text-section font-extrabold tracking-[-0.03em]";

const PRINT_BLOCK_CLASS =
  "break-inside-avoid rounded-lg border-2 border-border bg-card p-4 print:rounded-none print:border print:border-border-soft print:bg-transparent";

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function PrintPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { user } = await requireTripAccess(tripId);

  // Policy (not a BND-2 spelling exemption): this dated view deliberately
  // always shows the real plan and ignores `?plan=` — see
  // docs/archive/architecture-sitrep-2026-09-22.md. Never wire in a variable plan here.
  const rows = await readPlan(tripId, user.id, null);
  const { trip } = rows;
  // The printable itinerary and budget are both anchored to the trip window;
  // a date-less trip has no dated plan to print yet.
  if (!trip.startDate || !trip.endDate) notFound();

  const { homeCurrency, startDate, endDate } = trip;
  const v = rows.visibility;
  const transports = rows.transports;
  const accommodations = rows.accommodations;
  // A hidden real-plan Item prints as its placeholder titled "Surprise" (date
  // and time only); every Item already carries its Surprise view (readPlan).
  const items = rows.items;
  const exchangeRates = rows.exchangeRates;

  // Apply FX rates to costs (costs are unfiltered — the print view shows no
  // Cost lines, only buildBudget's totals).
  const costsWithRates = applyFxRatesToCosts({ costs: rows.costs, exchangeRates, homeCurrency });

  // Hidden Stops keep their shell, notes blanked; rough (date-less) Stops are
  // excluded from the dated print view. Non-null at runtime below: the
  // filter keeps only dated Stops.
  const stops = rows.stops.filter((s) => s.arriveDate !== null).map((s) => ({
    ...s,
    timezone: s.timezone ?? "UTC",
    arriveDate: s.arriveDate!,
    departDate: s.departDate!,
  }));

  const maps = mapsConfig();
  const mapImageUrl = maps
    ? staticMapUrl({
        key: maps.apiKey,
        mapId: staticMapId() ?? maps.mapId,
        width: 640,
        height: 360,
        stops: stops.map((s) => ({ id: s.id, lat: s.lat ?? null, lng: s.lng ?? null, sortOrder: s.sortOrder })),
        home: homeMapPoint(trip),
        showReturn: trip.roundTrip ?? false,
        legPaths: await loadRouteLegPaths(stops, transports, homePointOf(trip)),
      })
    : null;

  // Surprise (ADR 0051): unfiltered, minimal — not `items`/`accommodations`
  // above (those are filtered for rendering and have no Accommodation
  // placeholder), so a hidden owner's row is here for byStop/byDay to place
  // its cost on the right Stop/day. Never rendered.
  const budgetItems: BudgetItem[] = rows.budgetItems;
  const budgetAccommodations: BudgetAccommodation[] = rows.budgetAccommodations;

  const budget = buildBudget({
    homeCurrency,
    costs: costsWithRates,
    stops: stops as BudgetStop[],
    items: budgetItems,
    accommodations: budgetAccommodations,
    transports: transports as BudgetTransport[],
    tripStart: startDate,
    tripEnd: endDate,
    // Surprise (ADR 0051): hidden Costs stay in the totals but fold into one
    // "Surprise" byCategory row — Print shows no Cost lines either.
    surpriseOwnerIds: v.hiddenOwnerIds,
  });

  // Build itinerary
  const itinerary = buildItinerary({
    startDate,
    endDate,
    stops: stops.map((s) => ({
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
      link: item.link,
      booking: item.booking,
      surprise: item.surprise,
      skipped: item.skipped,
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
      reference: t.reference,
      depIsHome: t.depIsHome,
      arrIsHome: t.arrIsHome,
      depTimezone: t.depTimezone,
      depPlaceId: t.depPlaceId,
      arrPlaceId: t.arrPlaceId,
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
      confirmation: a.confirmation,
    })),
    homeTimezone: trip.homeTimezone,
  });

  // Build per-stop accommodation lookup
  const accomByStopId = new Map<string, (typeof accommodations)[number]>();
  for (const acc of accommodations) {
    if (!accomByStopId.has(acc.stopId)) {
      accomByStopId.set(acc.stopId, acc);
    }
  }

  // Build transport-from-stop lookup
  const transportFromStop = new Map<string, (typeof transports)[number]>();
  for (const t of transports) {
    if (t.fromStopId && !transportFromStop.has(t.fromStopId)) {
      transportFromStop.set(t.fromStopId, t);
    }
  }

  const totalNights = nightsBetween(startDate, endDate);
  const { grandTotal } = budget;
  const hasActual = grandTotal.paidTotalMinor > 0;

  return (
    <>
      {/*
        Print-specific global styles injected via a style tag (this route
        only). Tailwind's print: utilities handle most things, but some chrome
        elements are outside our control (the (app) layout header/nav).

        Paper is always light: when the app is in dark mode, print re-declares
        the tokens this page uses with the light theme's values from
        app/globals.css :root (a test pins them equal), so ink stays dark on
        white whatever theme the Traveller browses in.
      */}
      <style>{`
        @media print {
          html.dark {
            color-scheme: light;
            --background: 40 100% 98%;
            --foreground: 60 4% 11%;
            --card: 0 0% 100%;
            --card-foreground: 60 4% 11%;
            --muted: 37 33% 91%;
            --muted-foreground: 33 5% 40%;
            --border: 60 4% 11%;
            --border-soft: 40 12% 76%;
            --sun-text: 43 79% 28%;
            --hue-leaf-text: 82 78% 27%;
            --hue-pink-text: 335 37% 50%;
          }
          /* Hide the app chrome that lives outside the page content */
          header,
          nav,
          [data-trip-nav],
          [data-trip-header],
          .print-hide {
            display: none !important;
          }
          body {
            background: hsl(var(--card)) !important;
            color: hsl(var(--foreground)) !important;
          }
          .print-page-break {
            break-before: page;
          }
          a {
            text-decoration: none;
            color: inherit;
          }
        }
      `}</style>

      <div data-print-root className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-0 py-8 text-foreground print:max-w-none print:gap-6 print:px-0 print:py-0">

        {/* On screen this page is deliberately A4-shaped (max-w-3xl), not the
            full page-wide column — it's a preview of the printout, not a
            reading layout, so say so. Gone in the printout itself. */}
        <p className="text-label text-muted-foreground print:hidden">Print preview</p>

        {/* ── Print control bar (hidden in print) ── */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-border-soft pb-4 print:hidden">
          <p className="text-meta font-semibold text-muted-foreground">
            Print or save this itinerary as a PDF.
          </p>
          <PrintButton />
        </div>

        {/* ── Trip header ── */}
        <div className="border-b-2 border-foreground pb-4">
          <h1 className="font-display text-display font-extrabold leading-tight tracking-[-0.03em] text-foreground">
            {trip.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-body font-semibold text-muted-foreground">
            <span>{formatDateRange(startDate, endDate)}</span>
            <span className="flex items-center gap-1">
              <Moon className="size-4" aria-hidden="true" />
              {totalNights} night{totalNights !== 1 ? "s" : ""}
            </span>
            <span className="flex items-center gap-1">
              <MapPin className="size-4" aria-hidden="true" />
              {stops.length} stop{stops.length !== 1 ? "s" : ""}
            </span>
          </div>
        </div>

        {mapImageUrl && <PrintMapImage src={mapImageUrl} alt={`Route map of ${trip.name}`} />}

        {/* ── Route (stops list) ── */}
        {stops.length > 0 && (
          <section>
            <h2 className={PRINT_H2_CLASS}>Route</h2>
            <div className="flex flex-col gap-3">
              {stops.map((stop, idx) => {
                const nights = nightsBetween(stop.arriveDate, stop.departDate);
                const accom = accomByStopId.get(stop.id);
                const transport = transportFromStop.get(stop.id);
                const isLast = idx === stops.length - 1;

                return (
                  <div key={stop.id} className={PRINT_BLOCK_CLASS}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-foreground font-mono text-body font-bold">
                          {idx + 1}
                        </span>
                        <div>
                          <h3 className="font-display text-title font-extrabold tracking-[-0.02em]">
                            {stop.name}
                            {stop.country && (
                              <span className="ml-1.5 font-sans text-body font-normal text-muted-foreground">
                                {stop.country}
                              </span>
                            )}
                          </h3>
                          <p className="text-body text-muted-foreground">
                            {formatDateRange(stop.arriveDate, stop.departDate)}
                            {" · "}
                            {nights === 0 ? "Same-day" : `${nights} night${nights !== 1 ? "s" : ""}`}
                          </p>
                        </div>
                      </div>
                    </div>

                    {accom && (
                      <div className="mt-2 flex items-start gap-2 text-body text-muted-foreground">
                        <Home className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        {/* Name over address on phones; one line from sm and on paper (LA-150). */}
                        <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                          <span className="font-semibold text-foreground">{accom.name}</span>
                          {accom.address && <span className="text-meta">{accom.address}</span>}
                        </div>
                      </div>
                    )}

                    {transport && !isLast && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border-2 border-border-soft bg-muted/40 px-3 py-2 text-body text-muted-foreground print:border print:bg-transparent">
                        <span className="font-semibold">{modeLabel(transport.mode)}</span>
                        {(transport.depPlace || transport.arrPlace) && (
                          <span className="min-w-0 break-words">
                            {transport.depPlace && `from ${transport.depPlace}`}
                            {transport.arrPlace && (
                              <ArrowRight className="mx-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
                            )}
                            {transport.arrPlace}
                          </span>
                        )}
                        {transport.reference && (
                          /* Its own line under the route on phones; right-aligned on the row from sm (LA-150). */
                          <span className="basis-full font-mono text-meta sm:ml-auto sm:basis-auto">
                            Ref: {transport.reference}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ── Day-by-day itinerary ── */}
        <section>
          <h2 className={PRINT_H2_CLASS}>Day-by-Day</h2>
          <div className="flex flex-col gap-6">
            {itinerary.map((day) => {
              const hasAnything =
                day.timedItems.length > 0 ||
                day.untimedItems.length > 0 ||
                day.transportEntries.length > 0 ||
                day.accommodationEntries.length > 0;

              return (
                <div key={day.dateISO} className="break-inside-avoid border-t-2 border-border-soft pt-4 print:border-t">
                  {/* Day header */}
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="font-display text-title font-extrabold tracking-[-0.02em]">
                      {formatLongDate(day.dateISO)}
                    </h3>
                    {day.stop && (
                      <span className="text-body text-muted-foreground">
                        {day.stop.name}
                        {day.stop.timezone && (
                          <> · {zoneLabel(day.stop.timezone, day.dateISO)}</>
                        )}
                      </span>
                    )}
                  </div>

                  {!hasAnything && (
                    <p className="text-body text-muted-foreground italic">No activities planned.</p>
                  )}

                  {(() => {
                    const { entries, anytime } = orderDayEntries(day);
                    return (
                      <>
                        {entries.map((entry) => {
                          switch (entry.kind) {
                            case "accommodation-checkin":
                            case "accommodation-checkout": {
                              const a = entry.accommodation;
                              const time =
                                entry.kind === "accommodation-checkin"
                                  ? a.checkInTime
                                  : a.checkOutTime;
                              return (
                                <div
                                  key={`${entry.kind}-${a.id}`}
                                  className="mb-2 flex items-center gap-2 text-body"
                                >
                                  {time && (
                                    <span className="font-mono text-meta text-muted-foreground w-11 text-right shrink-0">
                                      {time}
                                    </span>
                                  )}
                                  {entry.kind === "accommodation-checkin" ? (
                                    <LogIn className="size-3.5 shrink-0 text-hue-leaf-text" aria-hidden="true" />
                                  ) : (
                                    <LogOut className="size-3.5 shrink-0 text-hue-pink-text" aria-hidden="true" />
                                  )}
                                  <span>
                                    {entry.kind === "accommodation-checkin" ? "Check-in" : "Check-out"}:{" "}
                                    <span className="font-semibold">{a.name}</span>
                                  </span>
                                </div>
                              );
                            }
                            case "transport-departure":
                            case "transport-arrival": {
                              const t = entry.transport;
                              const isDep = entry.kind === "transport-departure";
                              const depEntry = isDep ? entry : null;
                              const arrEntry = !isDep ? entry : null;

                              return (
                                <div
                                  key={`${entry.kind}-${t.id}`}
                                  className="mb-2 flex items-start gap-2 text-body"
                                >
                                  <span className="font-mono text-meta text-muted-foreground w-11 text-right shrink-0 pt-0.5">
                                    {isDep
                                      ? (depEntry?.depTimeLabel ?? "")
                                      : (arrEntry?.arrTimeLabel ?? "")}
                                  </span>
                                  <div>
                                    <span className="font-semibold">
                                      {isDep ? "Departs" : "Arrives"}: {modeLabel(t.mode)}
                                    </span>
                                    {t.reference && (
                                      <span className="ml-1 font-mono text-meta text-muted-foreground">
                                        ({t.reference})
                                      </span>
                                    )}
                                    {(t.depPlace || t.arrPlace) && (
                                      <div className="flex items-center gap-1 text-meta text-muted-foreground">
                                        {t.depPlace && <span>{t.depPlace}</span>}
                                        {t.depPlace && t.arrPlace && (
                                          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                                        )}
                                        {t.arrPlace && <span>{t.arrPlace}</span>}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            }
                            case "item": {
                              const { item } = entry;
                              const timeLabel = item.endTime
                                ? `${item.startTime} – ${item.endTime}`
                                : item.startTime;
                              return (
                                <div key={item.id} className="mb-1.5 flex items-start gap-2 text-body">
                                  <span className="font-mono text-meta text-muted-foreground w-11 text-right shrink-0 pt-0.5">
                                    {item.startTime}
                                  </span>
                                  <div>
                                    <span className={cn("font-semibold", item.skipped && "text-muted-foreground line-through")}>{item.title}</span>
                                    {timeLabel && item.endTime && (
                                      <span className="ml-1 text-meta text-muted-foreground">({timeLabel})</span>
                                    )}
                                    {item.skipped && <span className="ml-1 whitespace-nowrap text-meta text-muted-foreground">· skipped</span>}
                                    {item.address && (
                                      <div className="text-meta text-muted-foreground">{item.address}</div>
                                    )}
                                  </div>
                                </div>
                              );
                            }
                            default:
                              return null;
                          }
                        })}

                        {/* Untimed items */}
                        {anytime.length > 0 && (
                          <div className="mt-1">
                            {anytime.map((entry) => (
                              <div
                                key={entry.item.id}
                                className="mb-1 flex items-start gap-2 text-body"
                              >
                                <Clock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <span className={cn(entry.item.skipped && "text-muted-foreground line-through")}>{entry.item.title}</span>
                                {entry.item.skipped && <span className="whitespace-nowrap text-meta text-muted-foreground">· skipped</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </section>

        {/* ── Budget summary ── */}
        <section className="print-page-break">
          <h2 className={PRINT_H2_CLASS}>Budget Summary</h2>
          <div className={cn(PRINT_BLOCK_CLASS, "p-5")}>
            {/* Grand total */}
            <div className="mb-4 flex flex-wrap gap-6 border-b-2 border-border-soft pb-4 print:border-b">
              <div>
                <p className="mb-0.5 text-label text-muted-foreground">
                  {hasActual ? "Paid so far" : "Cost budget"}
                </p>
                <p className="font-mono text-section font-bold">
                  {formatMoney(
                    hasActual ? grandTotal.paidTotalMinor : grandTotal.costTotalMinor,
                    homeCurrency,
                  )}
                </p>
              </div>
              {hasActual && grandTotal.costTotalMinor > 0 && (
                <div>
                  <p className="mb-0.5 text-label text-muted-foreground">
                    Original cost
                  </p>
                  <p className="font-mono text-section font-bold text-muted-foreground">
                    {formatMoney(grandTotal.costTotalMinor, homeCurrency)}
                  </p>
                </div>
              )}
            </div>

            {/* By category */}
            {budget.byCategory.length > 0 && (
              <div>
                <div className="mb-2 flex items-baseline justify-between text-label text-muted-foreground">
                  <p>By category</p>
                  <p>Cost</p>
                </div>
                <div className="flex flex-col gap-1.5">
                  {budget.byCategory.map((bc) => (
                    <div key={bc.category} className="flex items-center justify-between text-body">
                      <span className="text-muted-foreground">{bc.category}</span>
                      <span className="font-mono font-semibold">
                        {formatMoney(bc.costTotalMinor, homeCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {budget.hasMissingRates && (
              <p className="mt-3 text-meta text-sun-text">
                Note: Some costs in {budget.missingRates.join(", ")} are excluded (no FX rate available).
              </p>
            )}
          </div>
        </section>

        {/* ── Print footer ── */}
        <div className="mt-8 hidden border-t border-border-soft pt-4 text-center text-meta text-muted-foreground print:block">
          Printed from Teepee on {new Date().toLocaleDateString("en-AU", { dateStyle: "long" })}
        </div>
      </div>
    </>
  );
}
