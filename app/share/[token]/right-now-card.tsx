import type { ReactNode } from "react";
import { Moon } from "lucide-react";
import { cn } from "@/lib/cn";
import { PlaceTime } from "./viewer-time";
import { MODE_LABELS, MODE_ICONS } from "./share-rows";
import type { TransitRow } from "./transit-rows";
import { RightNowRows } from "./right-now-rows";

// ---------------------------------------------------------------------------
// SHARE.md §4 — the Right now card: where the trip is this instant (a Stop
// or a Leg in progress), the local clock, today's plan (only when the link
// shares daily plans) and tonight's stay (name only — ADR 0051 floor, never
// an address). Server Component; the only client piece is the ticking clock.
// ---------------------------------------------------------------------------

export type RightNowPlace =
  | {
      kind: "stop";
      name: string;
      country: string | null;
      night: number;
      nights: number;
      dayTitle: string | null;
      leaving: string | null;
      next: { name: string; when: string } | null;
    }
  | { kind: "leg"; toName: string; toHome?: boolean; mode: string; landsAt: string | null }
  | { kind: "leaving"; next: { mode: string; toName: string | null; departs: string } | null }
  | { kind: "layover"; toName: string | null; toHome: boolean; next: { mode: string; departs: string } | null }
  | { kind: "home" }
  | { kind: "none" };

export interface RightNowProps {
  // Always a Stop's zone, never Home's (ADR 0051): used to compute, never rendered.
  clock: { timeZone: string; initial: string; localDateISO: string; placeName: string; lead: "plain" | "its" | "time"; sleepCue: boolean } | null;
  place: RightNowPlace;
  /** null when includeDailyPlans is off (the list is skipped entirely). */
  rows: TransitRow[] | null;
  dayTitle: string | null;
  tonight: string | null;
  todayLink?: { href: string; label: string } | null;
  weather?: ReactNode;
}

const ROW_LIMIT = 5;

export function RightNowCard({ clock, place, rows, dayTitle, tonight, todayLink = null, weather }: RightNowProps) {
  const LegIcon = place.kind === "leg" ? MODE_ICONS[place.mode] ?? MODE_ICONS.OTHER : null;

  return (
    <section
      data-slot="right-now"
      aria-labelledby="right-now-heading"
      className="rounded-3xl border-2 border-border bg-card p-5 shadow-hard-5 lg:h-full lg:rounded-[28px] lg:p-6"
    >
      <p className="text-[11px] font-extrabold uppercase tracking-[0.08em]">Right now</p>
      {clock && (
        <p className="mt-1.5 text-[15px] font-bold">
          <PlaceTime key={clock.timeZone} {...clock} />
        </p>
      )}

      <h2
        id="right-now-heading"
        className="mt-2 font-display text-[34px] font-extrabold leading-none tracking-[-0.04em] lg:text-[40px]"
      >
        {place.kind === "stop" && `In ${place.name}`}
        {place.kind === "leg" && (place.toHome ? "Travelling home" : `Travelling to ${place.toName}`)}
        {place.kind === "leaving" && "Leaving today"}
        {place.kind === "layover" &&
          (place.toHome ? "On the way home" : place.toName ? `On the way to ${place.toName}` : "On the way")}
        {place.kind === "home" && "Home again"}
        {place.kind === "none" && "On the move"}
      </h2>

      {place.kind === "stop" && (
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
          <span className="hidden lg:block">
            {[
              place.country,
              place.leaving ?? `Night ${place.night} of ${place.nights}`,
              place.next ? `then ${place.next.name} ${place.next.when}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span className="lg:hidden">
            {[place.leaving ?? `Night ${place.night} of ${place.nights}`, place.dayTitle].filter(Boolean).join(" · ")}
          </span>
        </p>
      )}

      {weather && <div className="mt-3">{weather}</div>}

      {place.kind === "leg" && (
        <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
          {LegIcon && <LegIcon aria-hidden className="size-4 shrink-0" />}
          <span>
            {MODE_LABELS[place.mode] ?? place.mode}
            {place.landsAt ? ` · ${place.mode === "FLIGHT" ? "lands" : "arrives"} ${place.landsAt} local` : ""}
          </span>
        </p>
      )}

      {place.kind === "leaving" && place.next && (
        <p data-slot="right-now-sub" className="mt-1 text-sm font-semibold text-muted-foreground">
          {`${MODE_LABELS[place.next.mode] ?? place.next.mode}${place.next.toName ? ` to ${place.next.toName}` : ""} · departs ${place.next.departs}`}
        </p>
      )}

      {place.kind === "layover" && place.next && (
        <p data-slot="right-now-sub" className="mt-1 text-sm font-semibold text-muted-foreground">
          {`Next ${(MODE_LABELS[place.next.mode] ?? place.next.mode).toLowerCase()} departs ${place.next.departs}`}
        </p>
      )}

      {rows !== null && (
        <div className="mt-4 rounded-2xl border-2 border-border bg-background p-3">
          {rows.length === 0 ? (
            <p className="text-[13px] font-medium text-muted-foreground">Nothing planned today.</p>
          ) : (
            <>
              {dayTitle && (
                <p className="font-display text-base font-extrabold">
                  {todayLink ? (
                    <a href={todayLink.href} className="underline-offset-2 hover:underline">
                      {dayTitle}
                    </a>
                  ) : (
                    dayTitle
                  )}
                </p>
              )}
              <RightNowRows
                rows={rows.map(({ day, ...row }) => (day ? { ...row, time: `${day} · ${row.time}` } : row))}
                limit={ROW_LIMIT}
                trailing={
                  todayLink && (
                    <a href={todayLink.href} className="text-[13px] font-bold underline-offset-2 hover:underline">
                      {`${todayLink.label} ↓`}
                    </a>
                  )
                }
              />
            </>
          )}
        </div>
      )}

      {tonight && (
        <div className="mt-3 flex items-center gap-2.5 rounded-[14px] border-2 border-border bg-sun px-3.5 py-2.5">
          <Moon aria-hidden className="size-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold">Tonight</p>
            <p className="truncate text-sm font-extrabold">{tonight}</p>
          </div>
        </div>
      )}
    </section>
  );
}

export function NextRow({
  next,
}: {
  next: { name: string; dotClass: string; right: { mode: string | null; label: string } };
}) {
  const Icon = next.right.mode ? MODE_ICONS[next.right.mode] ?? null : null;
  return (
    <div
      data-slot="share-next"
      className="flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-border bg-card px-4 py-3"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 whitespace-nowrap text-[11px] font-extrabold uppercase tracking-[0.08em]">Next</span>
        <span aria-hidden className={cn("size-3 rounded-full border-2 border-border", next.dotClass)} />
        <span className="truncate font-display text-base font-extrabold">{next.name}</span>
      </div>
      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[13px] font-bold tabular-nums">
        {Icon && <Icon aria-hidden className="size-3.5" />}
        {next.right.label}
      </span>
    </div>
  );
}
