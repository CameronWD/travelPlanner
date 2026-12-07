import Link from "next/link";
import type { Route } from "next";
import type { ReactNode } from "react";
import { Check, House } from "lucide-react";
import { cn } from "@/lib/cn";
import { HUE_CLASSES } from "@/lib/hues";
import { stopDotClass, stopHue } from "@/lib/stop-colours";
import { formatDateRangeCompact, formatDayLabel, formatNights } from "@/lib/dates";
import type { StopStatus } from "@/lib/share/view";
import { ShareRows, type ShareRowModel } from "./share-rows";
import type { ShareLegStack } from "./share-leg";
import { ShareTravelRow } from "./share-travel-row";
import { JournalPolaroidCard, type JournalCard } from "./journal-polaroids";
import { DayByDayProvider, HideStop, RouteFold, StopBlock, StopIndex, StopPicker } from "./day-by-day-client";
import { EARLIER_FOLD, earlierDaysFold, routeFolds, routeFromToday, type RouteFromToday } from "./route-from-today";

export interface StopThumb {
  key: string;
  photoUrl: string;
  href: string;
  alt: string;
  label: string;
}

export function stopThumbs(cards: readonly JournalCard[]): StopThumb[] {
  return [...cards]
    .sort((a, b) => b.dateISO.localeCompare(a.dateISO) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3)
    .map((c) => ({
      key: c.key,
      photoUrl: c.thumbUrl,
      href: c.href,
      alt: `Photo from ${c.author.firstName}`,
      label: `Open ${c.author.firstName}’s photo from ${formatDayLabel(c.dateISO)}`,
    }));
}

interface DayByDayDay {
  dateISO: string;
  isToday: boolean;
  /** null when includeDailyPlans is off or the day has no title. */
  title: string | null;
  rows: ShareRowModel[];
  /** Its only rows were Transport shown as cards between Stops, so it is not a free day. */
  travelOnly?: boolean;
  polaroids: JournalCard[];
}

export interface DayByDayStop {
  id: string;
  name: string;
  number: number;
  sortOrder: number;
  arriveDate: string;
  departDate: string;
  nights: number;
  country?: string | null;
  /** The closed card's line under the name, built on the server from this link's switches. */
  summary: string | null;
  status: StopStatus;
  days: DayByDayDay[];
  thumbs: StopThumb[];
  /** Transport from this stop to the next, one leg or a journey of several; null when includeTransport is off or none. */
  legAfter: ShareLegStack | null;
}

/** A Stop with no dates yet: listed at the end, plain, with nothing to open. */
export interface RoughStop {
  id: string;
  name: string;
  country: string | null;
  nights: number | null;
}

/**
 * SHARE.md §7 — The route. Server-rendered; only the fold / picker state is
 * client-side, and the client pieces receive view models, never rows.
 * `initialOpenId` is computed on the server (current stop during, first
 * before, none after) so the first client render matches.
 */
export function DayByDay({
  stops,
  initialOpenId,
  homeOut = null,
  homeBack = null,
  homeName = null,
  roughStops = [],
  startAtToday = null,
}: {
  stops: DayByDayStop[];
  initialOpenId: string | null;
  homeOut?: ShareLegStack | null;
  homeBack?: ShareLegStack | null;
  /** The Home base's name, only when the page already shows it on the map; no name, no Home card. */
  homeName?: string | null;
  roughStops?: RoughStop[];
  /** During the trip with daily plans shared (R3): where they are, or are travelling from. */
  startAtToday?: { hereId: string | null } | null;
}) {
  const route = startAtToday ? routeFromToday(stops, startAtToday.hereId) : null;
  const { initialOpenIds, stopFolds, dayFolds } = routeFolds(stops, route, initialOpenId);
  const currentId = stops.find((s) => s.status === "current")?.id ?? initialOpenId;
  return (
    <section data-share-section-inner="days" aria-labelledby="route-heading">
      <DayByDayProvider initialOpenIds={initialOpenIds} currentId={currentId} stopFolds={stopFolds} dayFolds={dayFolds} followProposals={route !== null}>
        <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div className="lg:sticky lg:top-6">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="route-heading"
                className="font-display text-2xl font-extrabold tracking-[-0.03em] lg:text-[28px]"
              >
                The route
              </h2>
              <StopPicker className="lg:hidden" stops={stops.map((s) => ({ id: s.id, name: s.name }))} />
            </div>
            <StopIndex
              className="mt-3 hidden lg:flex"
              stops={stops.map((s) => ({
                id: s.id,
                name: s.name,
                dotClass: stopDotClass(s.sortOrder),
                dates: formatDateRangeCompact(s.arriveDate, s.departDate),
              }))}
            />
          </div>
          {route ? (
            <RouteFromTodayList stops={stops} route={route} homeOut={homeOut} homeBack={homeBack} homeName={homeName} roughStops={roughStops} />
          ) : (
          <ol className="mt-3 flex flex-col lg:mt-0">
            {homeOut && (
              <>
                {homeName && (
                  <li>
                    <HomeCard name={homeName} />
                  </li>
                )}
                <li>
                  <ShareTravelRow {...homeOut} />
                </li>
              </>
            )}
            {stops.map((s, i) => (
              <li
                key={s.id}
                id={`share-stop-${s.id}`}
                data-share-stop={s.id}
                // The gap between Stops lives here, not on the list, so a leg's connector runs unbroken from card to card.
                className={cn("relative scroll-mt-6", !s.legAfter && i < stops.length - 1 && "mb-3")}
              >
                <StopBlock
                  stopId={s.id}
                  name={s.name}
                  dashed={s.status === "past"}
                  folded={<FoldedStop s={s} />}
                  open={<OpenStop s={s} />}
                />
                {s.legAfter && <ShareTravelRow {...s.legAfter} />}
              </li>
            ))}
            {homeBack && (
              <>
                <li>
                  <ShareTravelRow {...homeBack} />
                </li>
                {homeName && (
                  <li>
                    <HomeCard name={homeName} />
                  </li>
                )}
              </>
            )}
            {roughStops.map((r) => (
              <li key={r.id} data-share-rough={r.id} className="mt-3">
                <RoughCard stop={r} />
              </li>
            ))}
          </ol>
          )}
        </div>
      </DayByDayProvider>
    </section>
  );
}

function HomeOut({ name, leg }: { name: string | null; leg: ShareLegStack }) {
  return (
    <>
      {name && (
        <li>
          <HomeCard name={name} />
        </li>
      )}
      <li>
        <ShareTravelRow {...leg} />
      </li>
    </>
  );
}

function StopItem({ s, open, leg = true, gap }: { s: DayByDayStop; open?: ReactNode; leg?: boolean; gap: boolean }) {
  return (
    <li id={`share-stop-${s.id}`} data-share-stop={s.id} className={cn("relative scroll-mt-6", gap && "mb-3")}>
      <StopBlock
        stopId={s.id}
        name={s.name}
        dashed={s.status === "past"}
        folded={<FoldedStop s={s} />}
        open={open ?? <OpenStop s={s} />}
      />
      {leg && s.legAfter && <ShareTravelRow {...s.legAfter} />}
    </li>
  );
}

// R3: finished Stops fold into Earlier, the Stop holding today opens at today, and on a travel day
// the Stop being left opens too, with a Today label between them. Each Transport is its card only.
function RouteFromTodayList({
  stops,
  route,
  homeOut,
  homeBack,
  homeName,
  roughStops,
}: {
  stops: DayByDayStop[];
  route: RouteFromToday;
  homeOut: ShareLegStack | null;
  homeBack: ShareLegStack | null;
  homeName: string | null;
  roughStops: RoughStop[];
}) {
  const earlier = stops.filter((s) => route.earlierIds.includes(s.id));
  const left = stops.find((s) => s.id === route.leftId) ?? null;
  const at = stops.findIndex((s) => s.id === route.todayId);
  const reached = stops[at];
  const later = stops.slice(at + 1);
  return (
    <ol className="mt-3 flex flex-col lg:mt-0">
      {earlier.length > 0 ? (
        <li className="mb-3">
          <RouteFold
            foldKey={EARLIER_FOLD}
            kind="earlier"
            name="earlier Stops"
            probeId={earlier.at(-1)!.id}
            label={
              <>
                <span className="text-muted-foreground">Earlier: </span>
                {earlier.map((s) => s.name).join(", ")}
              </>
            }
          >
            <ol className="flex flex-col pt-3">
              {homeOut && <HomeOut name={homeName} leg={homeOut} />}
              {earlier.map((s, i) => (
                <StopItem key={s.id} s={s} gap={!s.legAfter && i < earlier.length - 1} />
              ))}
            </ol>
          </RouteFold>
        </li>
      ) : (
        homeOut && <HomeOut name={homeName} leg={homeOut} />
      )}
      {left && (
        <>
          <StopItem s={left} open={<OpenStop s={left} todayISO={route.todayISO} />} leg={false} gap={false} />
          <li data-route-today-label className={cn("flex items-center gap-2 pl-[18px] pt-3", !left.legAfter && "pb-3")}>
            <TodayChip className="" />
            <span className="text-[13px] font-bold text-muted-foreground">{`Leaving ${left.name}`}</span>
          </li>
          {left.legAfter && (
            <li>
              <ShareTravelRow {...left.legAfter} />
            </li>
          )}
        </>
      )}
      <StopItem s={reached} open={<OpenStop s={reached} todayISO={route.todayISO} />} gap={!reached.legAfter && later.length > 0} />
      {later.map((s, i) => (
        <StopItem key={s.id} s={s} gap={!s.legAfter && i < later.length - 1} />
      ))}
      {homeBack && (
        <>
          <li>
            <ShareTravelRow {...homeBack} />
          </li>
          {homeName && (
            <li>
              <HomeCard name={homeName} />
            </li>
          )}
        </>
      )}
      {roughStops.map((r) => (
        <li key={r.id} data-share-rough={r.id} className="mt-3">
          <RoughCard stop={r} />
        </li>
      ))}
    </ol>
  );
}

// Laid out like a closed Stop card (px-4 + border 2 puts the 28px circle at x=18..46), so the leg's
// connector (centre x=32) runs through the centre of the house circle as it does through a Stop's number.
function HomeCard({ name }: { name: string }) {
  return (
    <div data-share-home className="flex items-center gap-3 rounded-[18px] border-2 border-border bg-card px-4 py-3">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-border bg-background">
        <House className="size-3.5" />
      </span>
      <span className="min-w-0 truncate font-display text-[17px] font-extrabold leading-tight">{name}</span>
      <span className="shrink-0 text-[13px] font-semibold text-muted-foreground">Home</span>
    </div>
  );
}

function RoughCard({ stop }: { stop: RoughStop }) {
  const sub = [stop.country, stop.nights != null ? formatNights(stop.nights) : null].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[18px] border-2 border-border bg-card px-4 py-3 sm:flex-nowrap">
      <div className="min-w-0 flex-1">
        <p className="break-words font-display text-[17px] font-extrabold leading-tight">{stop.name}</p>
        {sub && <p className="text-[13px] font-semibold text-muted-foreground">{sub}</p>}
      </div>
      <span className="shrink-0 whitespace-nowrap text-[13px] font-bold">Dates to come</span>
    </div>
  );
}

// Below sm the StopBlock grid is [circle][name][Show] over a summary row and a dates-and-chip row
// that start under the name; from sm up the same children sit in one flex row.
function FoldedStop({ s }: { s: DayByDayStop }) {
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-border text-xs font-extrabold text-on-accent",
          HUE_CLASSES[stopHue(s.sortOrder)].fill,
        )}
      >
        {s.number}
      </span>
      <span className="contents sm:flex sm:min-w-0 sm:flex-1 sm:flex-col">
        <span className="min-w-0 overflow-hidden text-ellipsis font-display text-[17px] font-extrabold leading-tight">{s.name}</span>
        {s.summary && (
          <span data-stop-summary className="col-span-2 col-start-2 line-clamp-2 min-w-0 text-[13px] font-semibold text-muted-foreground sm:col-auto">
            {s.summary}
          </span>
        )}
      </span>
      <span className="col-span-2 col-start-2 flex flex-wrap items-center gap-3 sm:col-auto sm:shrink-0">
        {s.status === "past" &&
          s.thumbs.slice(0, 3).map((t) => (
            <Link key={t.key} href={t.href as Route} aria-label={t.label} data-slot="stop-thumb" className="tap-target shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={t.photoUrl} alt={t.alt} loading="lazy" decoding="async" width={32} height={32} className="size-8 rounded-md border-2 border-border object-cover" />
            </Link>
          ))}
        {s.status === "past" ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-bold text-teal-text">
            <Check aria-hidden className="size-3.5" />
            Done
          </span>
        ) : (
          <span className="whitespace-nowrap text-[13px] font-bold tabular-nums">{formatDateRangeCompact(s.arriveDate, s.departDate)}</span>
        )}
        {s.nights > 0 && (
          <span
            className={cn(
              "whitespace-nowrap rounded-full border-2 border-border px-2 text-xs font-extrabold tabular-nums text-on-accent",
              HUE_CLASSES[stopHue(s.sortOrder)].fill,
            )}
          >
            {`${s.nights}n`}
          </span>
        )}
      </span>
    </>
  );
}

function OpenStop({ s, todayISO = null }: { s: DayByDayStop; todayISO?: string | null }) {
  const before = todayISO ? s.days.filter((d) => d.dateISO < todayISO) : [];
  const rest = todayISO ? s.days.filter((d) => d.dateISO >= todayISO) : s.days;
  const dayWord = before.length === 1 ? "day" : "days";
  const beforeLabel = `${before.length} ${rest.length ? "earlier " : ""}${dayWord} in ${s.name}`;
  return (
    <>
      <div
        data-stop-head
        className={cn(
          "flex items-center gap-3 border-b-2 border-border px-4 py-3",
          HUE_CLASSES[stopHue(s.sortOrder)].fill,
        )}
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-border bg-card text-xs font-extrabold">
          {s.number}
        </span>
        <div className="flex min-w-0 flex-1 flex-col sm:contents">
          <h3 className="break-words font-display text-[22px] font-extrabold sm:min-w-0 sm:flex-1">{s.name}</h3>
          <span className="text-[13px] font-semibold tabular-nums text-muted-foreground sm:shrink-0 sm:whitespace-nowrap sm:font-bold sm:text-foreground">
            {formatDayLabel(s.arriveDate)} – {formatDayLabel(s.departDate)} · {formatNights(s.nights)}
            {s.country ? ` · ${s.country}` : ""}
          </span>
        </div>
        <HideStop stopId={s.id} name={s.name} />
      </div>
      {before.length > 0 && (
        <RouteFold foldKey={earlierDaysFold(s.id)} kind="days" name={beforeLabel} label={beforeLabel}>
          <ol>
            {before.map((d) => (
              <DayItem key={d.dateISO} d={d} />
            ))}
          </ol>
        </RouteFold>
      )}
      {rest.length > 0 && (
        <ol>
          {rest.map((d) => (
            <DayItem key={d.dateISO} d={d} />
          ))}
        </ol>
      )}
    </>
  );
}

function TodayChip({ className = "mt-1" }: { className?: string }) {
  return (
    <span className={cn(className, "inline-flex shrink-0 whitespace-nowrap rounded-full border-2 border-border bg-coral px-2 py-px text-[10px] font-extrabold uppercase tracking-[0.08em] text-on-accent")}>
      Today
    </span>
  );
}

function DayItem({ d }: { d: DayByDayDay }) {
  return (
    <li
      id={`share-day-${d.dateISO}`}
      data-testid="share-day"
      aria-current={d.isToday ? "date" : undefined}
      className={cn(
        "scroll-mt-6 grid grid-cols-[minmax(0,1fr)] gap-1 border-b-2 border-muted px-4 py-3 last:border-b-0 lg:grid-cols-[110px_minmax(0,1fr)] lg:gap-4",
        d.isToday && "bg-sun/15",
      )}
    >
      <div className="min-w-0">
        <p className="break-words text-base font-extrabold">{formatDayLabel(d.dateISO)}</p>
        {d.isToday && <TodayChip />}
      </div>
      <div className="min-w-0">
        {d.title && <p className="break-words font-display text-[17px] font-extrabold">{d.title}</p>}
        {d.rows.length ? (
          <ShareRows rows={d.rows} />
        ) : (
          !d.travelOnly && <p className="text-sm font-medium text-muted-foreground">Free day</p>
        )}
        {d.polaroids.length > 0 && (
          <div data-slot="share-day-polaroids" className="mt-2 flex flex-nowrap justify-center lg:gap-3">
            {d.polaroids.map((c, i) => (
              <div
                key={c.key}
                className={cn(
                  "min-w-0 flex-1 basis-0 lg:max-w-none lg:flex-none lg:basis-auto",
                  d.polaroids.length === 1 ? "max-w-[240px]" : "max-w-[160px]",
                  i % 2 === 0 ? "max-lg:-rotate-2" : "max-lg:rotate-2",
                  i > 0 && (d.polaroids.length === 2 ? "max-lg:-ml-3" : "max-lg:-ml-8"),
                )}
              >
                <JournalPolaroidCard card={c} compact />
              </div>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}
