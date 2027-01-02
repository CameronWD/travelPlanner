import { CATEGORY_VALUES, categoryLabel, type Category } from "@/lib/categories";
import { formatMonthYear, formatWeekdayLong, nightsBetween, parseISODate } from "@/lib/dates";
import { haversineKm } from "@/lib/geo";
import { COPY } from "./copy";
import { stopForDate } from "./people";
import {
  STOP_TONES,
  type NumberTile,
  type RouteRow,
  type StopTone,
  type WrappedCard,
  type WrappedEntry,
  type WrappedInput,
  type WrappedItem,
  type WrappedLeg,
  type WrappedPerson,
} from "./types";

export const SPEED_KMH: Record<string, number> = { FLIGHT: 800, TRAIN: 110, BUS: 60, CAR: 70, FERRY: 6, WALK: 5 };
export const EARTH_KM = 40075;

type Measured = WrappedLeg & { km: number };

const measure = (legs: readonly WrappedLeg[]): Measured[] =>
  legs.flatMap((leg) =>
    leg.from && leg.to ? [{ ...leg, km: Math.round(haversineKm(leg.from, leg.to)) }] : [],
  );

const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0);

function groupBy<T>(values: readonly T[], key: (value: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const value of values) {
    const group = groups.get(key(value));
    if (group) group.push(value);
    else groups.set(key(value), [value]);
  }
  return groups;
}

function entriesByPeople(journal: readonly WrappedEntry[], people: readonly WrappedPerson[]) {
  return people.flatMap((person) =>
    journal.filter((e) => e.authorId === person.id).map((entry) => ({ entry, person })),
  );
}

function modeLine(legs: readonly WrappedLeg[]): string | null {
  const parts = [...groupBy(legs, (l) => l.mode)]
    .sort(([, a], [, b]) => b.length - a.length)
    .flatMap(([mode, group]) => {
      const unit = COPY.numbers.modeUnit(mode);
      return unit ? [COPY.count(group.length, unit)] : [];
    });
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function routeCard(
  input: WrappedInput,
  people: readonly WrappedPerson[],
): Extract<WrappedCard, { key: "route" }> {
  const legs = input.legs ?? [];
  const byDate = entriesByPeople(input.journal, people).sort((a, b) => a.entry.date.localeCompare(b.entry.date));
  const rows = input.stops.flatMap((stop, i): RouteRow[] => {
    const row: RouteRow = {
      kind: "stop",
      name: stop.name,
      nights: nightsBetween(stop.arriveDate, stop.departDate),
      tone: stop.tone,
      photo: byDate.find(({ entry }) => stopForDate(entry.date, input.stops)?.id === stop.id)?.entry.photo ?? null,
    };
    const previous = input.stops[i - 1];
    if (!previous) return [row];
    const joining = legs.filter((l) => l.fromStopId === previous.id && l.toStopId === stop.id);
    const [only] = joining.length === 1 ? measure(joining) : [];
    return only ? [{ kind: "leg", label: COPY.route.leg(only.mode, only.km) }, row] : [row];
  });
  return { key: "route", tone: "cream", rows, modeLine: modeLine(legs) };
}

function legMinutes(leg: Measured): { minutes: number; estimated: boolean } {
  const real = leg.depAt && leg.arrAt ? (leg.arrAt.getTime() - leg.depAt.getTime()) / 60_000 : 0;
  return real > 0
    ? { minutes: real, estimated: false }
    : { minutes: (leg.km / SPEED_KMH[leg.mode]) * 60, estimated: true };
}

function modeTiles(legs: readonly Measured[]) {
  return [...groupBy(legs, (l) => l.mode)]
    .flatMap(([mode, group]) => {
      const label = COPY.numbers.modeLabel(mode);
      const unit = COPY.numbers.modeUnit(mode);
      return label && unit ? [{ label, unit, group, km: sum(group.map((l) => l.km)) }] : [];
    })
    .sort((a, b) => b.km - a.km)
    .slice(0, 4)
    .map(({ label, unit, group, km }, i) => {
      const times = group.map(legMinutes);
      const approx = times.some((t) => t.estimated);
      const tile: NumberTile = {
        big: COPY.numbers.hours(sum(times.map((t) => t.minutes)), approx),
        label,
        small: `${COPY.count(group.length, unit)}, ${COPY.thousands(km)} km`,
        tone: STOP_TONES[i],
      };
      return { tile, approx };
    });
}

function extremeTiles(
  legs: readonly Measured[],
  input: WrappedInput,
  used: readonly NumberTile["tone"][],
): NumberTile[] {
  const names = new Map(input.stops.map((s) => [s.id, s.name]));
  const between = legs
    .flatMap((leg) => {
      const from = names.get(leg.fromStopId ?? "");
      const to = names.get(leg.toStopId ?? "");
      return from && to && leg.fromStopId !== leg.toStopId ? [{ km: leg.km, from, to }] : [];
    })
    .sort((a, b) => b.km - a.km);
  const picks = between.slice(0, 1).map((leg) => ({ leg, label: COPY.numbers.longest, preferred: "lilac" }));
  if (between.length > 1) {
    picks.push({ leg: between[between.length - 1], label: COPY.numbers.shortest, preferred: "pink" });
  }
  const taken = new Set(used);
  return picks.map(({ leg, label, preferred }) => {
    const free = STOP_TONES.filter((t) => !taken.has(t));
    const tone: StopTone = free.find((t) => t === preferred) ?? free[0];
    taken.add(tone);
    return { big: COPY.numbers.km(leg.km), label, small: COPY.numbers.fromTo(leg.from, leg.to), tone };
  });
}

export function numbersCard(input: WrappedInput): Extract<WrappedCard, { key: "numbers" }> | null {
  const legs = measure(input.legs ?? []);
  if (legs.length < 2) return null;
  const total = sum(legs.map((l) => l.km));
  const ratio = total / EARTH_KM;
  const modes = modeTiles(legs);
  const tiles = modes.map((m) => m.tile);
  return {
    key: "numbers",
    tone: "cream",
    total: COPY.numbers.km(total),
    earthLine: COPY.numbers.earth(ratio),
    earthPct: Math.min(100, Math.round(ratio * 100)),
    homeName: input.trip.homeName,
    tiles: [...tiles, ...extremeTiles(legs, input, tiles.map((t) => t.tone))],
    footnote: modes.some((m) => m.approx) ? COPY.numbers.footnote : null,
  };
}

const isCategory = (value: string): value is Category => (CATEGORY_VALUES as string[]).includes(value);

const longDate = (date: string) =>
  `${formatWeekdayLong(date)} ${parseISODate(date).getUTCDate()} ${formatMonthYear(date).split(" ")[0]}`;

const byStartTime = (a: WrappedItem, b: WrappedItem) => {
  if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
  return Number(!a.startTime) - Number(!b.startTime);
};

export function busiestCard(
  input: WrappedInput,
  people: readonly WrappedPerson[],
): Extract<WrappedCard, { key: "busiest" }> | null {
  const [busiest] = [...groupBy(input.items ?? [], (i) => i.date)]
    .filter(([, items]) => items.length >= 3)
    .sort(([dateA, a], [dateB, b]) => b.length - a.length || dateA.localeCompare(dateB));
  if (!busiest) return null;
  const [date, items] = busiest;
  const stop = stopForDate(date, input.stops);
  const shown = items.length > 9 ? 8 : items.length;
  return {
    key: "busiest",
    tone: stop?.tone ?? "coral",
    heading: COPY.busiest.heading(longDate(date), stop?.name ?? null, items.length),
    polaroids: entriesByPeople(input.journal, people)
      .filter(({ entry }) => entry.date === date)
      .map(({ entry, person }) => ({
        photo: entry.photo,
        tone: stop?.tone ?? null,
        caption: person.name,
        alt: entry.caption || person.name,
      })),
    rows: [...items]
      .sort(byStartTime)
      .slice(0, shown)
      .map(({ startTime, title, category }) => ({
        time: startTime,
        title,
        category: isCategory(category) ? categoryLabel(category) : category,
      })),
    more: items.length > shown ? COPY.busiest.more(items.length - shown) : null,
  };
}
