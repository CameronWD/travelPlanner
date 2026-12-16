import type { Route } from "next";
import type { ReactNode } from "react";
import { AppLink } from "@/components/navigation/app-link";
import { ArrowRight, Bed, CalendarDays, CalendarHeart, Plane } from "lucide-react";
import { formatDayLabel } from "@/lib/dates";
import { TRANSPORT_MODE_META } from "@/lib/transport";
import type { TransportMode } from "@/lib/enum-values";
import { Card } from "@/components/ui/card";

export interface TodayTileProps {
  /** The full day view for today. */
  dayHref: Route;
  /** Today (YYYY-MM-DD). */
  dateISO: string;
  /** Today's Day title (CONTEXT.md "Day title"), if any. */
  dayTitle?: string | null;
  /** Public holiday lines for today (lib/holidays/trip-days.ts). */
  holidays?: string[];
  /** Today's plan (the Phase's Timeline) — null when nothing is planned. */
  plan: ReactNode | null;
  /** The next departure from today on. */
  nextTransport: { label: string; mode?: string; depTimeLabel?: string | null; depZone?: string | null } | null;
  /** Tonight's stay. */
  tonight: { name: string; address: string | null } | null;
  /** The "What's around" entry point — absent when the Trip has it off. */
  whatsAround?: ReactNode;
  /** The "Something unplanned" quick add. */
  unplanned?: ReactNode;
  /** Waiting Unplanned rows from the Outbox, under the plan. */
  waiting?: ReactNode;
}

const SECTION_HEADING = "text-label text-muted-foreground";

/**
 * Desktop Travelling Home "Today" tile (spec D, row 2): today's plan, the next
 * Transport and tonight's stay in one white card, headed by the day label and
 * today's Day title. Links on to the full day view.
 */
export function TodayTile({ dayHref, dateISO, dayTitle, holidays = [], plan, nextTransport, tonight, whatsAround, unplanned, waiting }: TodayTileProps) {
  const ModeIcon = TRANSPORT_MODE_META[nextTransport?.mode as TransportMode]?.icon ?? Plane;
  const leaves = nextTransport?.depTimeLabel
    ? `Leaves ${nextTransport.depTimeLabel}${nextTransport.depZone ? ` ${nextTransport.depZone}` : ""}`
    : null;

  return (
    <Card radius="xl" shadow={3} className="flex min-h-0 flex-col p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="font-display text-page font-extrabold leading-none tracking-[-0.03em]">Today</h2>
          <span className="text-body font-bold text-muted-foreground">{formatDayLabel(dateISO)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3">
          {whatsAround}
          {unplanned}
          <AppLink
            href={dayHref}
            className="inline-flex min-h-11 items-center gap-1 text-body font-bold underline-offset-2 hover:underline"
          >
            Full day view
            <ArrowRight className="size-4" aria-hidden="true" />
          </AppLink>
        </div>
      </div>
      {dayTitle ? <p className="mt-1 text-body font-bold text-muted-foreground">{dayTitle}</p> : null}
      {holidays.map((line) => (
        <p key={line} role="note" className="mt-1 flex items-start gap-1.5 text-meta font-semibold leading-5 text-muted-foreground">
          <CalendarHeart aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {line}
        </p>
      ))}

      <section className="mt-4 min-h-0">
        <h3 className={SECTION_HEADING}>Today’s plan</h3>
        <div className="mt-2">
          {plan ?? (
            <p className="flex items-center gap-2 text-body font-semibold text-muted-foreground">
              <CalendarDays className="size-4" aria-hidden="true" />
              Nothing planned
            </p>
          )}
          {waiting}
        </div>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-4 border-t-2 border-border pt-4">
        <section className="min-w-0">
          <h3 className={SECTION_HEADING}>Next transport</h3>
          {nextTransport ? (
            <div className="mt-1.5 flex items-start gap-2">
              <ModeIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-body font-bold leading-snug">{nextTransport.label}</p>
                {leaves ? <p className="text-meta font-semibold text-muted-foreground">{leaves}</p> : null}
              </div>
            </div>
          ) : (
            <p className="mt-1.5 text-body font-semibold text-muted-foreground">No more legs booked</p>
          )}
        </section>
        <section className="min-w-0">
          <h3 className={SECTION_HEADING}>Tonight’s stay</h3>
          {tonight ? (
            <div className="mt-1.5 flex items-start gap-2">
              <Bed className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-body font-bold leading-snug">{tonight.name}</p>
                {tonight.address ? (
                  <p className="truncate text-meta font-semibold text-muted-foreground">{tonight.address}</p>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="mt-1.5 text-body font-semibold text-muted-foreground">No stay booked</p>
          )}
        </section>
      </div>
    </Card>
  );
}
