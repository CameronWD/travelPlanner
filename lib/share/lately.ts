import { addDays, formatDayLabel } from "@/lib/dates";
import { sharePlaceName } from "./place-name";

export interface LatelyRow {
  kind: string;
  sub: string | null;
  skipped?: boolean;
}

export interface LatelyDayInput<R extends LatelyRow> {
  dateISO: string;
  stopName: string;
  title: string | null;
  rows: readonly R[];
}

export interface LatelyLegInput {
  mode: string;
  depPlace: string | null;
  arrPlace: string | null;
  fromStopName: string | null | undefined;
  toStopName: string | null | undefined;
  depIsHome: boolean | null;
  arrIsHome: boolean | null;
  arrAt: Date | string | null;
  // Already read in the arrival end's zone by the caller: this module never sees a zone.
  arrDateISO: string | null;
  arrHHMM: string | null;
}

export interface Lately<R extends LatelyRow> {
  yesterday: { dateISO: string; stopName: string; title: string | null; plans: R[]; more: number } | null;
  lastLeg: { mode: string; label: string; when: string } | null;
}

const MAX_PLANS = 3;

function endName(mode: string, place: string | null, stopName: string | null | undefined): string {
  const tidy = sharePlaceName(place);
  return (mode === "FLIGHT" ? tidy || stopName : stopName || tidy) || "";
}

function legLine(t: LatelyLegInput, modeLabels: Readonly<Record<string, string>>): { mode: string; label: string; when: string } {
  const word = modeLabels[t.mode] ?? modeLabels.OTHER ?? "Transport";
  const from = t.depIsHome ? "" : endName(t.mode, t.depPlace, t.fromStopName);
  const to = endName(t.mode, t.arrPlace, t.toStopName);
  const label = t.arrIsHome
    ? `${word} home`
    : from && to
      ? `${word} ${from} to ${to}`
      : to
        ? `${word} to ${to}`
        : from
          ? `${word} from ${from}`
          : word;
  const verb = t.mode === "FLIGHT" ? "landed" : "arrived";
  const when = [verb, t.arrDateISO ? formatDayLabel(t.arrDateISO) : null, t.arrHHMM].filter(Boolean).join(" ");
  return { mode: t.mode, label, when };
}

export function buildLately<R extends LatelyRow>(i: {
  cardDayISO: string;
  startDate: string;
  dailyPlans: boolean;
  transport: boolean;
  days: readonly LatelyDayInput<R>[];
  legs: readonly LatelyLegInput[];
  now: Date;
  modeLabels: Readonly<Record<string, string>>;
}): Lately<R> | null {
  const yesterdayISO = addDays(i.cardDayISO, -1);
  if (yesterdayISO < i.startDate) return null;

  const day = i.dailyPlans ? i.days.find((d) => d.dateISO === yesterdayISO) : undefined;
  const items = (day?.rows ?? []).filter((r) => r.kind === "item" && !r.skipped);
  const plans = items.slice(0, MAX_PLANS).map((r) => ({ ...r, sub: null }));
  const yesterday =
    day && (day.title || plans.length > 0)
      ? { dateISO: day.dateISO, stopName: day.stopName, title: day.title, plans, more: items.length - plans.length }
      : null;

  const arrived = (t: LatelyLegInput) => (t.arrAt ? new Date(t.arrAt).getTime() : NaN);
  const last = i.transport
    ? i.legs.filter((t) => arrived(t) <= i.now.getTime()).sort((a, b) => arrived(b) - arrived(a))[0]
    : undefined;
  const lastLeg = last ? legLine(last, i.modeLabels) : null;

  return yesterday || lastLeg ? { yesterday, lastLeg } : null;
}
