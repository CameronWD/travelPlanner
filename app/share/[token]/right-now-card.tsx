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
  // A Stop's or a landing place's own zone, never Home's (ADR 0051): used to compute, never rendered.
  clock: { timeZone: string; initial: string; localDateISO: string; placeName: string; lead: "plain" | "its" | "time" | "land" | "here"; sleepCue: boolean } | null;
  place: RightNowPlace;
  /** null when includeDailyPlans is off (the list is skipped entirely). */
  rows: TransitRow[] | null;
  dayTitle: string | null;
  tonight: string | null;
  todayLink?: { href: string; label: string } | null;
  weather?: ReactNode;
}

export interface RightNowNext {
  lead: "Next" | "After that";
  name: string;
  dotClass: string;
  when: string;
  leg: { mode: string; title: string; when: string | null } | null;
}

const ROW_LIMIT = 5;
const PANEL_PLANS = 3;

function headline(place: RightNowPlace): string {
  switch (place.kind) {
    case "stop":
      return `In ${place.name}`;
    case "leg":
      return place.toHome ? "Travelling home" : `Travelling to ${place.toName}`;
    case "leaving":
      return "Leaving today";
    case "layover":
      return place.toHome ? "On the way home" : place.toName ? `On the way to ${place.toName}` : "On the way";
    case "home":
      return "Home again";
    case "none":
      return "On the move";
  }
}

function ClockLine({ clock, className }: { clock: NonNullable<RightNowProps["clock"]>; className: string }) {
  return (
    <p className={className}>
      <PlaceTime key={clock.timeZone} {...clock} />
    </p>
  );
}

function TravelLine({ place, className }: { place: RightNowPlace; className: string }) {
  if (place.kind === "leg") {
    const LegIcon = MODE_ICONS[place.mode] ?? MODE_ICONS.OTHER;
    return (
      <p className={cn("flex items-center gap-1.5", className)}>
        <LegIcon aria-hidden className="size-4 shrink-0" />
        <span>
          {MODE_LABELS[place.mode] ?? place.mode}
          {place.landsAt ? ` · ${place.mode === "FLIGHT" ? "lands" : "arrives"} ${place.landsAt} local` : ""}
        </span>
      </p>
    );
  }
  if (place.kind === "leaving" && place.next) {
    return (
      <p data-slot="right-now-sub" className={className}>
        {`${MODE_LABELS[place.next.mode] ?? place.next.mode}${place.next.toName ? ` to ${place.next.toName}` : ""} · departs ${place.next.departs}`}
      </p>
    );
  }
  if (place.kind === "layover" && place.next) {
    return (
      <p data-slot="right-now-sub" className={className}>
        {`Next ${(MODE_LABELS[place.next.mode] ?? place.next.mode).toLowerCase()} departs ${place.next.departs}`}
      </p>
    );
  }
  return null;
}

function TodayLink({ link }: { link: { href: string; label: string } }) {
  return (
    <a href={link.href} className="text-meta font-bold underline-offset-2 hover:underline">
      {`${link.label} ↓`}
    </a>
  );
}

const NOTHING_PLANNED = <p className="text-meta font-semibold text-muted-foreground">Nothing planned today.</p>;

function NextBlock({ lead, name, dotClass, when, leg }: RightNowNext) {
  const LegIcon = leg ? (MODE_ICONS[leg.mode] ?? MODE_ICONS.OTHER) : null;
  return (
    <div data-slot="right-now-next" className="rounded-xl border-2 border-dashed border-border bg-background p-4">
      <p className="text-caption font-extrabold uppercase tracking-[0.08em]">{lead}</p>
      <p className="mt-1 flex items-center gap-2 font-display text-section font-extrabold leading-tight">
        <span aria-hidden className={cn("size-3.5 shrink-0 rounded-full border-2 border-border", dotClass)} />
        <span>{name}</span>
      </p>
      <p className="mt-0.5 text-body font-semibold text-muted-foreground">{when}</p>
      {leg && LegIcon && (
        <p className="mt-2 flex items-center gap-1.5 text-body font-bold">
          <LegIcon aria-hidden className="size-4 shrink-0" />
          <span>{leg.when ? `${leg.title} · ${leg.when}` : leg.title}</span>
        </p>
      )}
    </div>
  );
}

// R6: on desktop the card stretches to the trip card's height; what is next sits at its foot, taking
// whatever room the card's own content leaves.
export function RightNowCard({ clock, place, rows, dayTitle, tonight, todayLink = null, weather, next = null }: RightNowProps & { next?: RightNowNext | null }) {
  return (
    <section
      data-slot="right-now"
      aria-labelledby="right-now-heading"
      className={cn("rounded-xl border-2 border-border bg-card p-5 shadow-hard-4 lg:h-full lg:rounded-xl lg:p-6", next && "lg:flex lg:flex-col")}
    >
      <p className="text-caption font-extrabold uppercase tracking-[0.08em]">Right now</p>
      {clock && <ClockLine clock={clock} className="mt-1.5 text-body font-bold" />}

      <h2
        id="right-now-heading"
        className="mt-2 font-display text-display font-extrabold leading-none tracking-[-0.04em] lg:text-display"
      >
        {headline(place)}
      </h2>

      {place.kind === "stop" && (
        <p className="mt-1 text-body font-semibold text-muted-foreground">
          {[
            place.country,
            place.leaving ?? `Night ${place.night} of ${place.nights}`,
            place.next ? `then ${place.next.name} ${place.next.when}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      {weather && <div className="mt-3">{weather}</div>}

      <TravelLine place={place} className="mt-1 text-body font-semibold text-muted-foreground" />

      {rows !== null && (
        <div className="mt-4 rounded-xl border-2 border-border bg-background p-3">
          {rows.length === 0 ? (
            NOTHING_PLANNED
          ) : (
            <>
              {dayTitle && (
                <p className="font-display text-body font-extrabold">
                  {todayLink ? (
                    <a href={todayLink.href} className="underline-offset-2 hover:underline">
                      {dayTitle}
                    </a>
                  ) : (
                    dayTitle
                  )}
                </p>
              )}
              <RightNowRows rows={rows} limit={ROW_LIMIT} trailing={todayLink && <TodayLink link={todayLink} />} />
            </>
          )}
        </div>
      )}

      {tonight && (
        <div className="mt-3 flex items-center gap-2.5 rounded-md border-2 border-border bg-sun px-3.5 py-2.5">
          <Moon aria-hidden className="size-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-meta font-semibold">Tonight</p>
            <p className="break-words text-body font-extrabold">{tonight}</p>
          </div>
        </div>
      )}

      {next && (
        <div className="pt-4 lg:mt-auto">
          <NextBlock {...next} />
        </div>
      )}
    </section>
  );
}

// R1: below lg, Right now rides inside the trip card as a paper panel. The journey line already
// says where they are and for how many nights, so a Stop has no headline here; a travel day keeps
// its heading and its travel rows. Today's plans stop at three, linking down to today in the route.
export function RightNowPanel({ clock, place, rows, dayTitle, tonight, todayLink = null, weather, todayHref }: RightNowProps & { todayHref?: string }) {
  const travel = place.kind === "leg" || place.kind === "layover";
  const heading = place.kind === "stop" ? null : headline(place);
  return (
    <section data-slot="right-now-panel" aria-label="Right now" className="flex flex-col gap-2.5 rounded-xl border-2 border-border bg-card p-3.5">
      <p className="text-caption font-extrabold uppercase tracking-[0.08em]">Right now</p>
      {clock && <ClockLine clock={clock} className="-mt-1 text-body font-bold" />}
      {heading && <h2 className="font-display text-section font-extrabold leading-tight tracking-[-0.03em]">{heading}</h2>}
      {place.kind === "stop" && place.leaving && (
        <p data-slot="right-now-sub" className="-mt-1.5 text-body font-semibold text-muted-foreground">
          {place.leaving}
        </p>
      )}
      <TravelLine place={place} className="-mt-1.5 text-body font-semibold text-muted-foreground" />
      {weather && <div>{weather}</div>}
      {rows !== null &&
        (rows.length === 0 ? (
          NOTHING_PLANNED
        ) : (
          <div>
            {dayTitle && <p className="font-display text-body font-extrabold">{dayTitle}</p>}
            {travel ? (
              <RightNowRows rows={rows} limit={ROW_LIMIT} />
            ) : (
              <RightNowRows
                rows={rows}
                limit={PANEL_PLANS}
                moreHref={todayHref}
                trailing={rows.length <= PANEL_PLANS && todayLink ? <TodayLink link={todayLink} /> : undefined}
              />
            )}
          </div>
        ))}
      {tonight && (
        <p className="break-words text-body font-semibold">
          Tonight · <span className="font-extrabold">{tonight}</span>
        </p>
      )}
    </section>
  );
}
