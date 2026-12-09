import { Plane, TrainFront, Bus, Car, Ship, Footprints, ArrowRight, BedDouble, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { categoryDotClass } from "@/components/trip/category-dot";
import { checkInWasMoved, orderDayEntries, type DayPlan, type ItineraryTransport } from "@/lib/itinerary";
import { shareArrivalName } from "@/lib/share/place-name";

// ---------------------------------------------------------------------------
// Pure row builder + row renderer for the share page's "today" lists (the
// Right now card and, later, the day-by-day). No "use client" here — the
// builder is plain data shaping and ShareRow is a Server Component; only the
// clock needs the client (viewer-time.tsx).
// ---------------------------------------------------------------------------

export const MODE_LABELS: Record<string, string> = {
  FLIGHT: "Flight",
  TRAIN: "Train",
  BUS: "Bus",
  CAR: "Car",
  FERRY: "Ferry",
  WALK: "Walk",
  OTHER: "Transport",
};

export const MODE_ICONS: Record<string, LucideIcon> = {
  FLIGHT: Plane,
  TRAIN: TrainFront,
  BUS: Bus,
  CAR: Car,
  FERRY: Ship,
  WALK: Footprints,
  OTHER: ArrowRight,
};

export interface ShareRowModel {
  key: string;
  time: string | null;
  title: string;
  /** An item's or a check-in's address (day by day only). */
  sub: string | null;
  kind: "item" | "transport" | "stay" | "divider";
  /** kind "item" only. */
  category: string | null;
  /** kind "transport" only. */
  mode: string | null;
  skipped?: boolean;
}

/**
 * Flatten a DayPlan into the share page's row shape, in `orderDayEntries`
 * order (anytime items last). Reads only the fields ADR 0051 allows off a
 * share link — never a reference, confirmation or booking field.
 */
export function buildShareRows(
  day: DayPlan,
  opts: { withAddress: boolean; stopNames?: ReadonlyMap<string, string>; anytimeDivider?: boolean; carded?: ReadonlySet<string> },
): ShareRowModel[] {
  const { withAddress, stopNames, anytimeDivider, carded } = opts;
  const arrivalName = (t: ItineraryTransport) => shareArrivalName(t, t.toStopId ? stopNames?.get(t.toStopId) : undefined);
  const { entries, anytime } = orderDayEntries(day);
  const listed = entries.filter((e) => !((e.kind === "transport-departure" || e.kind === "transport-arrival") && carded?.has(e.transport.id)));

  const rows: ShareRowModel[] = listed.map((entry): ShareRowModel => {
    switch (entry.kind) {
      case "item": {
        const { item } = entry;
        return {
          key: `item-${item.id}`,
          time: item.startTime ?? null,
          title: item.title,
          sub: withAddress ? item.address ?? null : null,
          kind: "item",
          category: item.category,
          mode: null,
          ...(item.skipped && { skipped: true }),
        };
      }
      case "transport-departure": {
        const { transport, depTimeLabel } = entry;
        const to = arrivalName(transport);
        return {
          key: `transport-departure-${transport.id}`,
          time: depTimeLabel ?? null,
          title: transport.arrIsHome
            ? `${MODE_LABELS[transport.mode] ?? "Transport"} home`
            : `${MODE_LABELS[transport.mode] ?? "Transport"}${to ? ` to ${to}` : ""}`,
          sub: null,
          kind: "transport",
          category: null,
          mode: transport.mode,
        };
      }
      case "transport-arrival": {
        const { transport, arrTimeLabel } = entry;
        const at = arrivalName(transport);
        return {
          key: `transport-arrival-${transport.id}`,
          time: arrTimeLabel ?? null,
          title: `${MODE_LABELS[transport.mode] ?? "Transport"} ${transport.mode === "FLIGHT" ? "lands" : "arrives"}${at ? ` at ${at}` : ""}`,
          sub: null,
          kind: "transport",
          category: null,
          mode: transport.mode,
        };
      }
      case "accommodation-checkin": {
        const { accommodation } = entry;
        const moved = checkInWasMoved(day, entry);
        return {
          key: `accommodation-checkin-${accommodation.id}`,
          time: moved ? null : accommodation.checkInTime ?? null,
          title: moved ? `Check in from ${accommodation.checkInTime}, ${accommodation.name}` : `Check in, ${accommodation.name}`,
          sub: withAddress ? accommodation.address ?? null : null,
          kind: "stay",
          category: null,
          mode: null,
        };
      }
      case "accommodation-checkout": {
        const { accommodation } = entry;
        return {
          key: `accommodation-checkout-${accommodation.id}`,
          time: accommodation.checkOutTime ?? null,
          title: `Check out, ${accommodation.name}`,
          sub: null,
          kind: "stay",
          category: null,
          mode: null,
        };
      }
    }
  });

  const anytimeRows: ShareRowModel[] = anytime.map((entry) => ({
    key: `item-${entry.item.id}`,
    time: null,
    title: entry.item.title,
    sub: withAddress ? entry.item.address ?? null : null,
    kind: "item",
    category: entry.item.category,
    mode: null,
    ...(entry.item.skipped && { skipped: true }),
  }));

  const divider: ShareRowModel[] = anytimeDivider && anytimeRows.length
    ? [{ key: "anytime-divider", time: null, title: "Any time", sub: null, kind: "divider", category: null, mode: null }]
    : [];
  const ordered = [...rows, ...divider, ...anytimeRows];

  let lastAddress: string | null = null;
  return ordered.map((row) => {
    if (row.kind === "divider") lastAddress = null;
    if (!row.sub) return row;
    const repeat = row.sub === lastAddress;
    lastAddress = row.sub;
    return repeat ? { ...row, sub: null } : row;
  });
}

export function ShareRows({ rows, dense }: { rows: ShareRowModel[]; dense?: boolean }) {
  return rows.map((row) => <ShareRow key={row.key} row={row} dense={dense} />);
}

export function ShareRow({ row, dense }: { row: ShareRowModel; dense?: boolean }) {
  if (row.kind === "divider") return <p className="pt-1 text-label text-muted-foreground">{row.title}</p>;
  const Icon = row.kind === "transport" ? MODE_ICONS[row.mode ?? "OTHER"] ?? ArrowRight : null;
  return (
    <div className={cn("grid grid-cols-[44px_12px_minmax(0,1fr)] items-baseline gap-2.5", dense ? "py-1.5" : "py-1")}>
      <span className="text-meta font-bold tabular-nums text-muted-foreground">{row.time}</span>
      {row.kind === "item" && (
        <span aria-hidden className={cn("size-3 translate-y-0.5 rounded-full", categoryDotClass(row.category ?? "OTHER"))} />
      )}
      {row.kind === "transport" && Icon && <Icon aria-hidden className="size-3" />}
      {row.kind === "stay" && <BedDouble aria-hidden className="size-3" />}
      <span className={cn("min-w-0 break-words text-body font-bold", row.skipped && "line-through text-muted-foreground")}>{row.title}</span>
      {row.sub && (
        <span className="col-start-3 break-words text-meta font-semibold text-muted-foreground">{row.sub}</span>
      )}
    </div>
  );
}
