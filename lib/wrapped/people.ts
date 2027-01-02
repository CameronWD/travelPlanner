import { formatMonthYear, formatWeekdayLong, parseISODate } from "@/lib/dates";
import { combinedOf } from "@/lib/snacks";
import type { CountedSnack, WrappedInput, WrappedPerson, WrappedStop } from "./types";

export function participants(input: WrappedInput): WrappedPerson[] {
  return input.people.filter(
    ({ id }) =>
      input.journal.some((e) => e.authorId === id) ||
      input.snacks.some((s) => s.verdicts.some((v) => v.authorId === id && v.score !== null)),
  );
}

export function countedSnacks(input: WrappedInput, people: readonly WrappedPerson[]): CountedSnack[] {
  return input.snacks
    .filter((snack) => people.every((p) => snack.verdicts.some((v) => v.authorId === p.id)))
    .map((snack) => {
      const scores = people.map((person) => ({
        person,
        score: snack.verdicts.find((v) => v.authorId === person.id)?.score ?? null,
      }));
      return { ...snack, scores, ...combinedOf(scores.map((s) => s.score)) };
    });
}

export function stopForDate(date: string, stops: readonly WrappedStop[]): WrappedStop | null {
  return (
    stops.find((s) => s.arriveDate <= date && date < s.departDate) ??
    stops.findLast((s) => s.departDate === date) ??
    null
  );
}

export function longDate(date: string): string {
  return `${formatWeekdayLong(date)} ${parseISODate(date).getUTCDate()} ${formatMonthYear(date).split(" ")[0]}`;
}

export function oneDecimal(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

export function byRecency(a: { createdAt: string }, b: { createdAt: string }): number {
  return b.createdAt.localeCompare(a.createdAt);
}
