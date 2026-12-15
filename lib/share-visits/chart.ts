import { formatISODate } from "@/lib/dates";
import type { Hue } from "@/lib/hues";

const DAY_MS = 86_400_000;
const COUNTRY_HUES: Hue[] = ["sun", "sky", "leaf", "lilac", "pink", "teal"];
const DEVICE_HUES: Record<string, Hue> = { phone: "coral", tablet: "lilac", computer: "indigo" };
const MIN_BAR_PERCENT = 12;
export const MAX_DAY_BARS = 30;

export type DayBar = { day: string; opens: number; percent: number };

const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

export function dayBars(byDay: { day: string; opens: number }[]): { bars: DayBar[]; cut: boolean } {
  if (byDay.length === 0) return { bars: [], cut: false };
  const opensOn = new Map(byDay.map((d) => [d.day, d.opens]));
  const days = [...opensOn.keys()].sort();
  const last = toUtc(days[days.length - 1]);
  const firstOpenDay = toUtc(days[0]);
  const cut = (last - firstOpenDay) / DAY_MS + 1 > MAX_DAY_BARS;
  const first = cut ? last - (MAX_DAY_BARS - 1) * DAY_MS : firstOpenDay;
  const shown: { day: string; opens: number }[] = [];
  for (let t = first; t <= last; t += DAY_MS) {
    const day = formatISODate(new Date(t));
    shown.push({ day, opens: opensOn.get(day) ?? 0 });
  }
  const max = Math.max(...shown.map((d) => d.opens));
  const bars = shown.map((d) => ({
    ...d,
    percent: d.opens === 0 ? 0 : Math.max(MIN_BAR_PERCENT, Math.round((d.opens / max) * 100)),
  }));
  return { bars, cut };
}

export function countryHues(countries: { key: string | null }[]): Hue[] {
  let next = 0;
  return countries.map((c) => (c.key === null ? "stone" : (COUNTRY_HUES[next++] ?? "stone")));
}

export function deviceHue(device: string): Hue {
  return DEVICE_HUES[device] ?? "stone";
}
