import { formatDayLabel } from "@/lib/dates";
import { MODE_LABELS, type ShareRowModel } from "./share-rows";

export interface TransitLeg {
  id: string;
  mode: string;
  toName: string | null;
  toHome: boolean;
  depAt: Date | null;
  arrAt: Date | null;
  depHHMM: string | null;
  arrHHMM: string | null;
  depDateISO: string | null;
  arrDateISO: string | null;
}

export type TransitRow = ShareRowModel & { day?: string };

const COUNTDOWN_MINUTES = 6 * 60;

function status(leg: TransitLeg, now: Date): string | null {
  const flight = leg.mode === "FLIGHT";
  if (leg.arrAt && leg.arrAt <= now) return `${flight ? "landed" : "arrived"} ${leg.arrHHMM}`;
  if (!leg.depAt) return null;
  if (leg.depAt <= now) return flight ? "in the air" : "under way";
  const minutes = Math.ceil((leg.depAt.getTime() - now.getTime()) / 60_000);
  if (minutes >= COUNTDOWN_MINUTES) return `departs ${leg.depHHMM}`;
  const h = Math.floor(minutes / 60);
  return `departs in ${h ? `${h}h ${minutes % 60}m` : `${minutes}m`}`;
}

const destination = (leg: TransitLeg) => (leg.toHome ? " home" : leg.toName ? ` to ${leg.toName}` : "");

function closing(last: TransitLeg): string {
  if (last.toHome) return "Home";
  const verb = last.mode === "FLIGHT" ? "Lands" : "Arrives";
  return last.toName ? `${verb} ${last.toName}` : verb;
}

export function transitRows(legs: TransitLeg[], now: Date): TransitRow[] {
  const last = legs.at(-1);
  if (!last) return [];
  const rows: (ShareRowModel & { dateISO: string | null })[] = [
    ...legs.map((leg) => ({
      key: `transit-${leg.id}`,
      time: leg.depHHMM,
      title: `${MODE_LABELS[leg.mode] ?? "Transport"}${destination(leg)}`,
      sub: status(leg, now),
      kind: "transport" as const,
      category: null,
      mode: leg.mode,
      dateISO: leg.depDateISO,
    })),
    {
      key: "transit-lands",
      time: last.arrHHMM,
      title: closing(last),
      sub: null,
      kind: "transport",
      category: null,
      mode: last.mode,
      dateISO: last.arrDateISO,
    },
  ];
  let previous: string | null = null;
  return rows.map(({ dateISO, ...row }) => {
    const day = dateISO && previous && dateISO !== previous ? formatDayLabel(dateISO) : undefined;
    if (dateISO) previous = dateISO;
    return day ? { ...row, day } : row;
  });
}
