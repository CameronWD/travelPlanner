import * as React from "react";
import {
  ArrowRight,
  LogIn,
  LogOut,
  Hash,
  Navigation,
  CalendarDays,
  EyeOff,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { UsageAnchor } from "@/components/usage/usage-anchor";
import { CATEGORY_ICON } from "@/lib/category-icons";
import { CategoryPill } from "./category-pill";
import { CATEGORIES, categoryClasses, type Category } from "@/lib/categories";
import { groupByCategory } from "@/lib/group-by-category";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { TRANSPORT_MODE_META } from "@/lib/transport";
import { transportDetailsLine } from "@/lib/transport-details";
import {
  dayHasEntries,
  orderDayEntries,
  type DayPlan,
  type TransportDepartureEntry,
  type TransportArrivalEntry,
  type AccommodationCheckinEntry,
  type AccommodationCheckoutEntry,
  type ItemEntry,
} from "@/lib/itinerary";
import { formatDayLabel } from "@/lib/dates";
import { endpointLabel } from "@/lib/home-base";
import type { TransportMode } from "@/lib/enum-values";
import { AttachmentLinks } from "@/components/trip/attachment-links";
import type { AttachmentView } from "@/components/trip/attachment-list";
import { UnscheduleItemButton } from "@/components/trip/unschedule-item-button";
import { DayEntryLink, type DayEntryEditor, type DayEntryTarget } from "@/components/trip/day-entry-link";
import { ItemPhotoThumb } from "@/components/trip/item-photo-thumb";
import { SurpriseBadge } from "@/components/plan/surprise-badge";
import { BookingStateBadge } from "@/components/trip/booking-state-badge";
import { SlotFacts } from "@/components/trip/slot-facts";
import { OpeningHoursLine } from "@/components/trip/opening-hours-line";
import { TryListTicks } from "@/components/trip/try-list-ticks";
import { triedLabel } from "@/lib/try-list";
import type { ItemDirections } from "@/lib/day-map";
import type { DayHopsView } from "@/lib/day-hops-view";
import { placeHopConnectors } from "@/lib/hop-connectors";
import { HopConnector } from "@/components/trip/hop-connector";
import { DayFlagLines } from "@/components/trip/day/day-flags";
import type { DayFlag } from "@/lib/day-view-loader";
import { Tile, NEUTRAL_TILE, TRANSPORT_TILE_LARGE } from "@/components/trip/timeline-tile";

export { Tile, NEUTRAL_TILE, TRANSPORT_TILE_LARGE };

const CATEGORIES_BY_VALUE = new Map<string, (typeof CATEGORIES)[number]>(CATEGORIES.map((c) => [c.value, c]));

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface TimelineProps {
  day: DayPlan;
  /**
   * Both variants render the kit Days rows (time · 28px tile · body).
   * "agenda" — the calendar overview: read-only (no Unschedule), and an
   *            empty day is a one-line "Nothing planned."
   * "day"    — the Day page: Unschedule when `showUnschedule`, and an empty
   *            day is the kit EmptyState.
   */
  variant?: "agenda" | "day";
  /**
   * Row scale. "regular" (default) — the kit rows (44px 11px time column,
   * 28px tile, 2px dotted rule): the calendar agenda and Home's Today plan.
   * "large" — the Day view (spec 2026-09-27 §C, DAY_VIEW §2): 46px time
   * column at 13px/800, 40px radius-12 tile, 2px solid rule.
   */
  size?: "regular" | "large";
  /**
   * Optional per-item directions URLs keyed by item id.
   * When present and at least one url is non-null, a small "Directions" link
   * is rendered next to that item. When absent or both urls null, nothing is
   * rendered for that item.
   */
  itemDirections?: Record<string, ItemDirections>;
  /**
   * Optional attachments keyed by entity id (transport, accommodation, item).
   * When present, each row renders its associated attachments as paperclip links.
   * Absent in the agenda variant — the prop is optional so calendar stays unaffected.
   */
  attachmentsByTarget?: Record<string, AttachmentView[]>;
  /**
   * When true (and variant="day"), renders the Unschedule control on each
   * scheduled item row. Absent/false in the agenda variant keeps the
   * calendar overview read-only.
   */
  showUnschedule?: boolean;
  /**
   * The day page's edit context. When present, each row whose entity is in
   * the matching map gets its title wrapped in DayEntryLink (opens that
   * entity's edit dialog in place). Absent on the Agenda and the share page,
   * which stay read-only.
   */
  editor?: DayEntryEditor;
  /** The trip's today (Stop-local). A row on that date says "Open … today". */
  todayISO?: string;
  /** The day's hops, drawn as connectors between the timed rows. Day variant only; the Agenda never passes it. */
  hops?: { tripId: string; view: DayHopsView };
  /** The Day view's Flags about its Items, keyed by Item id, each a line inside that Item's row. Only the Day view passes it. */
  itemFlags?: Record<string, DayFlag[]>;
}

// ---------------------------------------------------------------------------
// Timeline component
// ---------------------------------------------------------------------------

/** Timeline's "anything to show?" check — lives in lib/itinerary.ts so pure callers can share it. */
export { dayHasEntries };

export function Timeline({
  day,
  variant = "agenda",
  size = "regular",
  itemDirections,
  attachmentsByTarget,
  showUnschedule,
  editor,
  todayISO,
  hops,
  itemFlags,
}: TimelineProps) {
  const isDay = variant === "day";
  const large = size === "large";
  const today = todayISO !== undefined && todayISO === day.dateISO;

  if (!dayHasEntries(day)) {
    // Day variant: the kit empty treatment. Agenda (one card per day on the
    // calendar) keeps a quiet one-liner — a full EmptyState per day is too loud.
    return isDay ? (
      <EmptyState
        icon={CalendarDays}
        tone="sun"
        title="Nothing planned"
        description="Nothing is scheduled for this day yet."
        className="py-5"
      />
    ) : (
      <p className="text-meta font-semibold text-muted-foreground">Nothing planned.</p>
    );
  }

  const { entries, anytime } = orderDayEntries(day);
  // The agenda variant is a read-only overview: same kit rows, no Unschedule.
  const unschedule = isDay && showUnschedule;
  const connectors = isDay && hops ? placeHopConnectors(entries.map((e) => (e.kind === "item" ? e.item.id : null)), hops.view) : null;

  const renderEntry = (entry: (typeof entries)[number]) => {
    switch (entry.kind) {
      case "accommodation-checkout":
        return (
          <AccomCheckoutRow
            large={large}
            entry={entry}
            attachments={attachmentsByTarget?.[entry.accommodation.id] ?? []}
            editor={editor}
          />
        );
      case "accommodation-checkin":
        return (
          <AccomCheckinRow
            large={large}
            entry={entry}
            attachments={attachmentsByTarget?.[entry.accommodation.id] ?? []}
            editor={editor}
          />
        );
      case "transport-departure":
      case "transport-arrival":
        return (
          <TransportRow
            large={large}
            entry={entry}
            attachments={attachmentsByTarget?.[entry.transport.id] ?? []}
            editor={editor}
          />
        );
      case "item":
        return (
          <TimedItemRow
            large={large}
            entry={entry}
            directions={itemDirections?.[entry.item.id]}
            attachments={attachmentsByTarget?.[entry.item.id] ?? []}
            showUnschedule={unschedule}
            editor={editor}
            today={today}
            tickable={isDay}
            flags={itemFlags?.[entry.item.id]}
          />
        );
      default:
        return null;
    }
  };

  return (
    // Kit Days timeline (both variants) — rows split by a 2px dotted rule
    // (Days.jsx / DDays.jsx day panel), no gap between rows.
    // A connector stands in for the rule between two rows, so the row under one draws none.
    <div className="flex flex-col [&>[data-slot=hop-connector]+[data-timeline-row]]:border-t-0">
      {entries.map((entry) => {
        const rowConnectors = connectors && entry.kind === "item" ? (connectors.get(entry.item.id) ?? []) : [];
        return (
          <React.Fragment key={entryKey(entry)}>
            {hops ? rowConnectors.map((c, j) => <HopConnector key={j} tripId={hops.tripId} model={c} large={large} />) : null}
            {renderEntry(entry)}
          </React.Fragment>
        );
      })}

      {/* Untimed items, grouped by Category */}
      {anytime.length > 0 && (
        <div className={cn("flex flex-col border-t-2 border-border-soft pt-2.5 first:border-t-0 first:pt-0", !large && "border-dotted")}>
          {entries.length > 0 && <p className="text-label text-muted-foreground">Any time</p>}
          {groupByCategory(anytime.map((e) => e.item)).map((group) => (
            <div key={group.category} className="flex flex-col pt-4 first-of-type:pt-1 [&>h4+*]:border-t-0 [&>h4+*]:pt-1.5">
              <h4 className="text-label text-muted-foreground">
                {group.label}
              </h4>
              {group.items.map((it) => (
                <UntimedItemRow
                  large={large}
                  key={`ui-${it.id}`}
                  entry={{ kind: "item", item: it }}
                  directions={itemDirections?.[it.id]}
                  attachments={attachmentsByTarget?.[it.id] ?? []}
                  showUnschedule={unschedule}
                  editor={editor}
                  today={today}
                  tickable={isDay}
                  flags={itemFlags?.[it.id]}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function entryKey(entry: ReturnType<typeof orderDayEntries>["entries"][number]): string {
  switch (entry.kind) {
    case "accommodation-checkout":
      return `co-${entry.accommodation.id}`;
    case "accommodation-checkin":
      return `ci-${entry.accommodation.id}`;
    case "transport-departure":
    case "transport-arrival":
      return `tr-${entry.transport.id}-${entry.kind}`;
    case "item":
      return `ti-${entry.item.id}`;
  }
}

// ---------------------------------------------------------------------------
// Directions link helper
// ---------------------------------------------------------------------------

function DirectionsLink({
  directions,
  label,
}: {
  directions: ItemDirections | undefined;
  label: string;
}) {
  if (!directions) return null;
  const href = directions.google ?? directions.apple;
  if (!href) return null;

  return (
    <UsageAnchor
      action="directions-tapped"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Directions to ${label}`}
      className="inline-flex size-7 pointer-coarse:size-auto pointer-coarse:min-h-11 pointer-coarse:min-w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Navigation className="size-3.5 shrink-0" aria-hidden="true" />
    </UsageAnchor>
  );
}

// ---------------------------------------------------------------------------
// Row sub-components
// ---------------------------------------------------------------------------

function TimeGutter({ time, large }: { time?: string | null; large?: boolean }) {
  // Kit Days.jsx: a 44px `--type-label` column in muted ink. Large (Day
  // view): a 46px 13px/800 column in ink, centred on the 40px tile.
  return (
    <span
      className={cn(
        "shrink-0 tabular-nums",
        large
          ? "w-[46px] text-meta leading-10 font-extrabold text-foreground max-md:w-[38px]"
          : "w-11 text-caption leading-7 font-bold text-muted-foreground",
      )}
    >
      {time ?? ""}
    </span>
  );
}

/** Kit day-timeline row: time · 28px tile · body. Rows are split by a 2px dotted rule. */
function DayRow({
  time,
  tile,
  large,
  gutter = true,
  alignTop,
  itemId,
  children,
}: {
  time?: string | null;
  tile: React.ReactNode;
  large?: boolean;
  gutter?: boolean;
  /** An Item row names its Item, so a Flag's `?item=` link can land on it (components/trip/day/focus-day-item.tsx). */
  itemId?: string;
  /** Large rows only: the time and tile sit beside the title instead of centring on a tall body. */
  alignTop?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      data-timeline-row=""
      data-day-item={itemId}
      className={cn(
        "flex border-t-2 border-border-soft first:border-t-0 first:pt-0 last:pb-0",
        "data-[focused]:rounded-xl data-[focused]:bg-sun/25 data-[focused]:ring-2 data-[focused]:ring-ring",
        // Large (Day view): the time, the 40px tile and the title block share
        // one centre line, as in the handoff's rows.
        large ? cn("gap-3 py-3 max-md:gap-2", alignTop ? "items-start" : "items-center") : "items-start gap-2.5 border-dotted py-2.5",
      )}
    >
      {large && alignTop ? (
        <div className="flex shrink-0 items-center gap-3 self-start max-md:gap-2">
          {gutter && <TimeGutter time={time} large={large} />}
          {tile}
        </div>
      ) : (
        <>
          {gutter && <TimeGutter time={time} large={large} />}
          {tile}
        </>
      )}
      {/* min-w-0 lets the body shrink in its flex track so titles truncate instead of overflowing at narrow widths. */}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const STAY_TILE_LARGE = "island bg-lilac text-on-accent";

function ItemTile({ category, large }: { category: Category; large?: boolean }) {
  const meta = CATEGORIES_BY_VALUE.get(category) ?? CATEGORIES_BY_VALUE.get("OTHER")!;
  return <Tile large={large} icon={CATEGORY_ICON[meta.icon]} className={cn(categoryClasses(category).fill, "text-on-accent")} />;
}

/**
 * A row's title: wrapped in DayEntryLink (opens its edit dialog) when the day
 * page supplied an editor that knows this entity; otherwise the title as-is.
 */
function EntryTitle({
  editor,
  target,
  attachments,
  className,
  children,
}: {
  editor: DayEntryEditor | undefined;
  target: DayEntryTarget | undefined;
  attachments: AttachmentView[];
  className?: string;
  children: React.ReactNode;
}) {
  if (!editor || !target) return <>{children}</>;
  return (
    <DayEntryLink target={target} editor={editor} attachments={attachments} className={className}>
      {children}
    </DayEntryLink>
  );
}

function TransportRow({
  entry,
  large,
  attachments,
  editor,
}: {
  entry: TransportDepartureEntry | TransportArrivalEntry;
  large?: boolean;
  attachments: AttachmentView[];
  editor?: DayEntryEditor;
}) {
  const t = entry.transport;
  const meta = TRANSPORT_MODE_META[t.mode as TransportMode];
  const tx = editor?.transports[t.id];
  const Icon = meta?.icon;

  const isDep = entry.kind === "transport-departure";
  const travelDetails = isDep ? transportDetailsLine(t.mode as TransportMode, t) : "";
  const depEntry = isDep ? (entry as TransportDepartureEntry) : null;
  const arrEntry = !isDep ? (entry as TransportArrivalEntry) : null;

  const fromLabel = t.depIsHome
    ? (editor?.homeBaseName ?? "Home")
    : endpointLabel(tx?.fromStopName, t.depPlace);
  const toLabel = t.arrIsHome
    ? (editor?.homeBaseName ?? "Home")
    : endpointLabel(tx?.toStopName, t.arrPlace);

  // Time to show in the gutter: departure time for dep rows, arrival time for arr rows
  const gutterTime = isDep
    ? (depEntry?.depTimeLabel ?? null)
    : (arrEntry?.arrTimeLabel ?? null);

  // For same-day trips, show "dep → arr" inline
  const sameDayLabels =
    depEntry && depEntry.arrivesSameDay && depEntry.arrTimeLabel
      ? { dep: depEntry.depTimeLabel, arr: depEntry.arrTimeLabel }
      : null;

  return (
    <DayRow large={large} alignTop={large} time={gutterTime} tile={<Tile large={large} icon={Icon} className={large ? TRANSPORT_TILE_LARGE : NEUTRAL_TILE} />}>
      <div className={cn("flex min-w-0 flex-wrap items-center gap-1.5 text-body leading-tight", large ? "min-h-10 max-md:min-h-8" : "min-h-7")}>
        <EntryTitle
          editor={editor}
          target={tx ? { kind: "transport", transport: tx } : undefined}
          attachments={attachments}
        >
          <span className="font-semibold text-foreground">
            {isDep ? "Departs" : "Arrives"}: {meta?.label ?? t.mode}
          </span>
        </EntryTitle>
        {t.reference && (
          <span className="rounded-full border-2 border-border bg-card px-1.5 text-caption font-extrabold leading-4 text-foreground lg:text-meta">
            {t.reference}
          </span>
        )}
        <BookingStateBadge state={t.bookingState} bookBy={t.bookBy} compact />
        {sameDayLabels && (
          <span className="text-meta font-semibold tabular-nums text-muted-foreground">
            {sameDayLabels.dep} → {sameDayLabels.arr}
          </span>
        )}
      </div>
      {(fromLabel || toLabel) && (
        <div className="mt-0.5 flex min-w-0 items-center gap-1 text-meta font-semibold text-muted-foreground">
          {fromLabel && <span className="min-w-0 break-words">{fromLabel}</span>}
          {fromLabel && toLabel && <ArrowRight className="size-3 shrink-0" aria-hidden="true" />}
          {toLabel && <span className="min-w-0 break-words">{toLabel}</span>}
        </div>
      )}
      {isDep && travelDetails && (
        <p data-travel-details className="mt-0.5 text-meta font-semibold text-muted-foreground break-words">{travelDetails}</p>
      )}
      {isDep && depEntry && !depEntry.arrivesSameDay && depEntry.arrivalDateISO && (
        <p className="mt-0.5 text-meta font-semibold text-sun-text">Arrives {formatDayLabel(depEntry.arrivalDateISO)}</p>
      )}
      {entry.connection && (
        <p data-connection className="mt-0.5 text-meta font-semibold text-muted-foreground break-words">{entry.connection}</p>
      )}
      <AttachmentLinks attachments={attachments} />
    </DayRow>
  );
}

function TimedItemRow({
  entry,
  large,
  directions,
  attachments,
  showUnschedule,
  editor,
  today,
  tickable,
  flags,
}: {
  entry: ItemEntry;
  large?: boolean;
  directions?: ItemDirections;
  attachments: AttachmentView[];
  showUnschedule?: boolean;
  editor?: DayEntryEditor;
  today?: boolean;
  tickable?: boolean;
  flags?: DayFlag[];
}) {
  const { item } = entry;
  const timeLabel = item.endTime
    ? `${item.startTime} – ${item.endTime}`
    : item.startTime;

  return (
    <DayRow large={large} alignTop={!!flags?.length} itemId={item.id} time={item.startTime} tile={<ItemTile large={large} category={item.category as Category} />}>
      <DayItemBody
        item={item}
        timeLabel={item.endTime ? timeLabel : null}
        directions={directions}
        attachments={attachments}
        showUnschedule={showUnschedule}
        editor={editor}
        today={today}
        tickable={tickable}
      />
      <DayFlagLines flags={flags} className="mt-2" />
    </DayRow>
  );
}

function UntimedItemRow({
  entry,
  large,
  directions,
  attachments,
  showUnschedule,
  editor,
  today,
  tickable,
  flags,
}: {
  entry: ItemEntry;
  large?: boolean;
  directions?: ItemDirections;
  attachments: AttachmentView[];
  showUnschedule?: boolean;
  editor?: DayEntryEditor;
  today?: boolean;
  tickable?: boolean;
  flags?: DayFlag[];
}) {
  const { item } = entry;

  return (
    <DayRow large={large} alignTop={!!flags?.length} itemId={item.id} time={null} tile={<ItemTile large={large} category={item.category as Category} />}>
      <DayItemBody
        item={item}
        timeLabel={null}
        directions={directions}
        attachments={attachments}
        showUnschedule={showUnschedule}
        editor={editor}
        today={today}
        tickable={tickable}
      />
      <DayFlagLines flags={flags} className="mt-2" />
    </DayRow>
  );
}

function AccomCheckinRow({
  entry,
  large,
  attachments,
  editor,
}: {
  entry: AccommodationCheckinEntry;
  large?: boolean;
  attachments: AttachmentView[];
  editor?: DayEntryEditor;
}) {
  const { accommodation: a } = entry;
  const accom = editor?.accommodations[a.id];
  const title = (
    <EntryTitle
      editor={editor}
      target={accom ? { kind: "accommodation", ...accom } : undefined}
      attachments={attachments}
      className="block"
    >
      {large ? (
        <span className="block min-w-0 break-words text-body font-semibold leading-tight text-foreground">Check in · {a.name}</span>
      ) : (
        <span className="block break-words py-1 text-body font-semibold leading-5 text-foreground">Check-in: {a.name}</span>
      )}
    </EntryTitle>
  );
  // On the Day view the booking reference lives on Tonight's card, not here.
  const details = (
    <>
      {!large && a.confirmation && (
        <p className="mt-0.5 flex items-center gap-1 text-meta font-semibold text-muted-foreground">
          <Hash className="size-3 shrink-0" aria-hidden="true" />
          {a.confirmation}
        </p>
      )}
      {a.bookingState === "TO_BOOK" && (
        <p className="mt-1 flex"><BookingStateBadge state={a.bookingState} bookBy={a.bookBy} compact /></p>
      )}
      <AttachmentLinks attachments={attachments} />
    </>
  );
  return (
    <DayRow large={large} time={a.checkInTime ?? null} tile={<Tile large={large} icon={LogIn} className={large ? STAY_TILE_LARGE : NEUTRAL_TILE} />}>
      {title}
      {details}
    </DayRow>
  );
}

function AccomCheckoutRow({
  entry,
  large,
  attachments,
  editor,
}: {
  entry: AccommodationCheckoutEntry;
  large?: boolean;
  attachments: AttachmentView[];
  editor?: DayEntryEditor;
}) {
  const { accommodation: a } = entry;
  const accom = editor?.accommodations[a.id];
  return (
    <DayRow large={large} time={a.checkOutTime ?? null} tile={<Tile large={large} icon={LogOut} className={large ? STAY_TILE_LARGE : NEUTRAL_TILE} />}>
      <EntryTitle
        editor={editor}
        target={accom ? { kind: "accommodation", ...accom } : undefined}
        attachments={attachments}
        className="block"
      >
        {large ? (
          <span className="block min-w-0 break-words text-body font-semibold leading-tight text-foreground">Check out · {a.name}</span>
        ) : (
          <span className="block break-words py-1 text-body font-semibold leading-5 text-foreground">Check-out: {a.name}</span>
        )}
      </EntryTitle>
      <AttachmentLinks attachments={attachments} />
    </DayRow>
  );
}

/** Title + actions, then category · time range · address — shared by timed and untimed day rows. */
function DayItemBody({
  item,
  timeLabel,
  directions,
  attachments,
  showUnschedule,
  editor,
  today,
  tickable,
}: {
  item: ItemEntry["item"];
  timeLabel: string | null | undefined;
  directions?: ItemDirections;
  attachments: AttachmentView[];
  showUnschedule?: boolean;
  editor?: DayEntryEditor;
  today?: boolean;
  tickable?: boolean;
}) {
  // CONTEXT.md Surprise: a placeholder shows only that something is planned. Nothing to open or move.
  const placeholder = item.surprise?.youAreSurprised ?? false;
  const editable = placeholder ? undefined : editor?.items[item.id];
  // CONTEXT.md "Try list": the count everywhere; the Day view and Today tick it.
  const tryList = placeholder ? null : (item.tryList ?? null);
  const tryCount = triedLabel(tryList);
  return (
    <>
      <div className="flex min-h-7 min-w-0 items-center gap-1.5">
        <EntryTitle
          editor={editor}
          target={editable ? { kind: "item", item: editable } : undefined}
          attachments={attachments}
          className="flex-1"
        >
          <span
            className={cn(
              "min-w-0 flex-1 break-words text-body font-semibold leading-tight",
              item.skipped ? "text-muted-foreground line-through" : "text-foreground",
            )}
          >
            {item.title}
            {item.skipped && <span className="sr-only"> (skipped)</span>}
          </span>
        </EntryTitle>
        <DirectionsLink directions={directions} label={item.title} />
        {showUnschedule && !placeholder && item.date && (
          <UnscheduleItemButton
            itemId={item.id}
            itemTitle={item.title}
            date={item.date}
            startTime={item.startTime ?? null}
            endTime={item.endTime ?? null}
            hadStop={item.stopId != null}
          />
        )}
      </div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta font-semibold text-muted-foreground">
        <CategoryPill category={item.category as Category} size="sm" />
        {item.unplanned && <Badge variant="muted" className="shrink-0">Unplanned</Badge>}
        {timeLabel && <span className="tabular-nums">{timeLabel}</span>}
        <SlotFacts item={item} />
        {item.address && <span className="min-w-0 break-words">{item.address}</span>}
        <OpeningHoursLine hours={item.openingHours} dateISO={item.date} today={today} />
        {tryCount && !tickable && <span className="tabular-nums">{tryCount}</span>}
        {item.hiddenFromShares && (
          <span role="img" aria-label="Hidden from shares" title="Hidden from shares" className="shrink-0">
            <EyeOff className="size-3.5" aria-hidden="true" />
          </span>
        )}
        {item.surprise && <SurpriseBadge view={item.surprise} size="sm" className="shrink-0 text-foreground" />}
        {!(item.skipped && item.bookingState === "TO_BOOK") && <BookingStateBadge state={item.bookingState} bookBy={item.bookBy} compact />}
      </div>
      {item.photoUrl && (
        <div className="mt-1.5">
          <ItemPhotoThumb src={item.photoUrl} alt={item.title} size="lg" />
        </div>
      )}
      {tryCount && tickable && tryList && <TryListTicks itemId={item.id} itemTitle={item.title} list={tryList} />}
      <AttachmentLinks attachments={attachments} />
    </>
  );
}
