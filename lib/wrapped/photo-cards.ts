import {
  formatDayLabel,
  formatDayMonth,
  formatDayRange,
  formatMonthYear,
  formatWeekdayLong,
  nightsBetween,
  parseISODate,
} from "@/lib/dates";
import { COPY } from "./copy";
import { stopForDate } from "./people";
import type { Polaroid, WrappedCard, WrappedEntry, WrappedInput, WrappedPerson } from "./types";

type Card<K extends WrappedCard["key"]> = Extract<WrappedCard, { key: K }>;

const OPENING_PHOTOS = 12;
const JOURNAL_MIN = 8;

export function entriesInOrder(input: WrappedInput, people: readonly WrappedPerson[]): WrappedEntry[] {
  const order = new Map(people.map((p, i) => [p.id, i]));
  return input.journal
    .filter((e) => order.has(e.authorId))
    .sort((x, y) => x.date.localeCompare(y.date) || order.get(x.authorId)! - order.get(y.authorId)!);
}

function polaroid(
  entry: WrappedEntry,
  input: WrappedInput,
  people: readonly WrappedPerson[],
  caption: string | null = null,
): Polaroid {
  const name = people.find((p) => p.id === entry.authorId)!.name;
  return {
    photo: entry.photo,
    tone: stopForDate(entry.date, input.stops)?.tone ?? null,
    caption,
    alt: `${name}, ${formatDayMonth(entry.date)}`,
  };
}

export function openingCard(
  input: WrappedInput,
  people: readonly WrappedPerson[],
  argument: string | null,
): Card<"opening"> {
  const { name, startDate, endDate } = input.trip;
  const entries = entriesInOrder(input, people);
  const sampled =
    entries.length > OPENING_PHOTOS
      ? Array.from({ length: OPENING_PHOTOS }, (_, i) => entries[Math.floor((i * entries.length) / OPENING_PHOTOS)])
      : entries;
  return {
    key: "opening",
    tone: "coral",
    title: name,
    byline: [COPY.names(people.map((p) => p.name)), formatDayRange(startDate, endDate)].filter(Boolean).join(" · "),
    line: COPY.openingLine(nightsBetween(startDate, endDate), input.stops.length, argument),
    photos: sampled.map((e) => polaroid(e, input, people)),
    fallbackTones: input.stops.map((s) => s.tone),
  };
}

export function journalCard(input: WrappedInput, people: readonly WrappedPerson[]): Card<"journal"> | null {
  const entries = entriesInOrder(input, people);
  if (entries.length < JOURNAL_MIN) return null;
  return {
    key: "journal",
    tone: "ink",
    photos: entries.map((e) => polaroid(e, input, people)),
    legend: input.stops.map(({ name, tone }) => ({ name, tone })),
    foot: COPY.journal.foot(entries.length, new Set(entries.map((e) => e.date)).size),
  };
}

const captionLength = (entries: readonly WrappedEntry[]) => entries.reduce((sum, e) => sum + e.caption.length, 0);

const longDate = (date: string) =>
  `${formatWeekdayLong(date)} ${parseISODate(date).getUTCDate()} ${formatMonthYear(date).split(" ")[0]}`;

export function sameDayCard(input: WrappedInput, people: readonly WrappedPerson[]): Card<"same-day"> | null {
  const days = Map.groupBy(entriesInOrder(input, people), (e) => e.date);
  const best = [...days]
    .filter(([, entries]) => entries.length >= 2)
    .sort(
      ([dateX, x], [dateY, y]) =>
        y.length - x.length || captionLength(y) - captionLength(x) || dateY.localeCompare(dateX),
    )[0];
  if (!best) return null;
  const [date, entries] = best;
  const shown = [...entries].sort((x, y) => y.caption.length - x.caption.length).slice(0, 2);
  const stop = stopForDate(date, input.stops);
  return {
    key: "same-day",
    tone: stop?.tone ?? "coral",
    heading: COPY.sameDay.heading(longDate(date), stop?.name ?? null),
    views: entries
      .filter((e) => shown.includes(e))
      .map((e) => ({ person: people.find((p) => p.id === e.authorId)!, photo: e.photo, caption: e.caption })),
    foot: COPY.sameDay.foot(people.length),
  };
}

export function closingCard(input: WrappedInput, people: readonly WrappedPerson[]): Card<"closing"> {
  const entries = entriesInOrder(input, people);
  const polaroids = people
    .flatMap((person) => {
      const last = entries.findLast((e) => e.authorId === person.id);
      return last ? [polaroid(last, input, people, `${person.name} · ${formatDayLabel(last.date)}`)] : [];
    })
    .slice(0, 3);
  return {
    key: "closing",
    tone: "ink",
    line: polaroids.length ? COPY.closing.line(polaroids.length) : null,
    polaroids,
    photoCount: entries.length,
  };
}
