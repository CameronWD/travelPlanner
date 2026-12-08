import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { HUE_CLASSES } from "@/lib/hues";
import { stopHue } from "@/lib/stop-colours";
import { formatDateRangeCompact, formatDayLabel, formatDayMonth, formatNights } from "@/lib/dates";
import { ShareRows, type ShareRowModel } from "./share-rows";
import type { ShareLegStack } from "./share-leg";
import { ShareTravelRow } from "./share-travel-row";

export interface AfterRouteDay {
  dateISO: string;
  title: string | null;
  rows: ShareRowModel[];
}

export interface AfterRouteStop {
  id: string;
  name: string;
  sortOrder: number;
  arriveDate: string | null;
  departDate: string | null;
  nights: number | null;
  summary?: string | null;
  /** Absent or empty: a plain row with nothing to open. */
  days?: AfterRouteDay[];
  legAfter?: ShareLegStack | null;
}

function whenLine(s: { arriveDate: string | null; departDate: string | null; nights: number | null }) {
  const dates =
    s.arriveDate && s.departDate
      ? s.arriveDate === s.departDate
        ? formatDayMonth(s.arriveDate)
        : formatDateRangeCompact(s.arriveDate, s.departDate)
      : "Dates to come";
  return s.nights ? `${dates} · ${formatNights(s.nights)}` : dates;
}

function StopLine({ s, number }: { s: AfterRouteStop; number: number }) {
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-border text-meta font-extrabold text-on-accent",
          HUE_CLASSES[stopHue(s.sortOrder)].fill,
        )}
      >
        {number}
      </span>
      <span className="min-w-0 flex-1 break-words">
        <span className="font-display text-body font-extrabold">{s.name}</span>
        <span className="text-body font-semibold text-muted-foreground"> · {whenLine(s)}</span>
      </span>
    </>
  );
}

function Leg({ leg }: { leg: ShareLegStack }) {
  return (
    <div className="border-b-2 border-muted px-2 py-2 last:border-b-0">
      <ShareTravelRow {...leg} />
    </div>
  );
}

// Spec 2026-12-04 R5: after the trip the route is one compact row per Stop,
// each opening in place to its days. Native <details>, so nothing here needs
// the in-trip route's client state.
export function AfterRoute({
  stops,
  rough = [],
  homeOut = null,
  homeBack = null,
}: {
  stops: AfterRouteStop[];
  rough?: { id: string; name: string; nights: number | null }[];
  homeOut?: ShareLegStack | null;
  homeBack?: ShareLegStack | null;
}) {
  return (
    <section
      data-slot="after-route"
      aria-labelledby="route-heading"
      className="rounded-xl border-2 border-border bg-card px-4 py-3 shadow-hard-4 lg:px-6"
    >
      <h2 id="route-heading" className="py-1 font-display text-section font-extrabold tracking-[-0.03em]">
        The route
      </h2>
      <ol className="flex flex-col lg:block lg:columns-2 lg:gap-x-10">
        {stops.map((s, i) => {
          const first = i === 0;
          const last = i === stops.length - 1;
          return (
            <li key={s.id} data-after-stop={s.id} className="break-inside-avoid border-b-2 border-muted">
              {s.days?.length ? (
                <details className="group">
                  <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 rounded-lg py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-coral [&::-webkit-details-marker]:hidden">
                    <StopLine s={s} number={i + 1} />
                    <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                  </summary>
                  <div className="mb-3 overflow-hidden rounded-xl border-2 border-border bg-background">
                    {first && homeOut && <Leg leg={homeOut} />}
                    {s.summary && (
                      <p className="border-b-2 border-muted px-4 py-2 text-meta font-semibold text-muted-foreground">{s.summary}</p>
                    )}
                    <ol>
                      {s.days.map((d) => (
                        <li
                          key={d.dateISO}
                          data-testid="share-day"
                          className="grid grid-cols-[minmax(0,1fr)] gap-1 border-b-2 border-muted px-4 py-3 lg:grid-cols-[96px_minmax(0,1fr)] lg:gap-3"
                        >
                          <p className="text-body font-extrabold">{formatDayLabel(d.dateISO)}</p>
                          <div className="min-w-0">
                            {d.title && <p className="break-words font-display text-body font-extrabold">{d.title}</p>}
                            {d.rows.length ? (
                              <ShareRows rows={d.rows} />
                            ) : (
                              <p className="text-body font-semibold text-muted-foreground">Free day</p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                    {s.legAfter && <Leg leg={s.legAfter} />}
                    {last && homeBack && <Leg leg={homeBack} />}
                  </div>
                </details>
              ) : (
                <div className="flex min-h-[48px] items-center gap-3 py-2">
                  <StopLine s={s} number={i + 1} />
                </div>
              )}
            </li>
          );
        })}
        {rough.map((r) => (
          <li key={r.id} data-after-rough={r.id} className="flex min-h-[48px] break-inside-avoid items-center gap-3 border-b-2 border-muted py-2 pl-10">
            <span className="min-w-0 flex-1 break-words">
              <span className="font-display text-body font-extrabold">{r.name}</span>
              <span className="text-body font-semibold text-muted-foreground"> · {whenLine({ arriveDate: null, departDate: null, nights: r.nights })}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
