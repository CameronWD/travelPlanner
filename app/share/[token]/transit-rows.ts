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
}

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

export function transitRows(legs: TransitLeg[], now: Date): ShareRowModel[] {
  const last = legs.at(-1);
  if (!last) return [];
  return [
    ...legs.map((leg) => ({
      key: `transit-${leg.id}`,
      time: leg.depHHMM,
      title: `${MODE_LABELS[leg.mode] ?? "Transport"}${destination(leg)}`,
      sub: status(leg, now),
      kind: "transport" as const,
      category: null,
      mode: leg.mode,
    })),
    {
      key: "transit-lands",
      time: last.arrHHMM,
      title: last.toHome ? "Lands home" : last.toName ? `Lands ${last.toName}` : "Lands",
      sub: null,
      kind: "transport",
      category: null,
      mode: last.mode,
    },
  ];
}
