import { formatISODate } from "@/lib/dates";
import type { Hue } from "@/lib/hues";

const DAY_MS = 86_400_000;
const COUNTRY_HUES: Hue[] = ["sun", "sky", "leaf", "lilac", "pink", "teal"];
const DEVICE_HUES: Record<string, Hue> = { phone: "coral", tablet: "lilac", computer: "indigo" };
const MIN_BAR_PERCENT = 12;

export type DayBar = { day: string; opens: number; percent: number };

const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

export function dayBars(byDay: { day: string; opens: number }[]): DayBar[] {
  if (byDay.length === 0) return [];
  const opensOn = new Map(byDay.map((d) => [d.day, d.opens]));
  const days = [...opensOn.keys()].sort();
  const first = toUtc(days[0]);
  const last = toUtc(days[days.length - 1]);
  const max = Math.max(...opensOn.values());
  const bars: DayBar[] = [];
  for (let t = first; t <= last; t += DAY_MS) {
    const day = formatISODate(new Date(t));
    const opens = opensOn.get(day) ?? 0;
    bars.push({ day, opens, percent: opens === 0 ? 0 : Math.max(MIN_BAR_PERCENT, Math.round((opens / max) * 100)) });
  }
  return bars;
}

export function countryHues(countries: { key: string | null }[]): Hue[] {
  let next = 0;
  return countries.map((c) => (c.key === null ? "stone" : (COUNTRY_HUES[next++] ?? "stone")));
}

export function deviceHue(device: string): Hue {
  return DEVICE_HUES[device] ?? "stone";
}
