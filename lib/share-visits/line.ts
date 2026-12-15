import { MONTHS, startOfLocalDay } from "@/lib/share/last-visit";

export type ShareLinkVisits = { opens: number; visitors: number; lastOpenedAt: string | null };

export const NO_SHARE_VISITS: ShareLinkVisits = { opens: 0, visitors: 0, lastOpenedAt: null };

export function shareVisitsParts(v: ShareLinkVisits): { times: string; visitors: string } | null {
  if (v.opens === 0) return null;
  return {
    times: v.opens === 1 ? "once" : v.opens === 2 ? "twice" : `${v.opens} times`,
    visitors: v.visitors === 1 ? "1 visitor" : `${v.visitors} visitors`,
  };
}

export function shareVisitsCount(v: ShareLinkVisits): string {
  const parts = shareVisitsParts(v);
  return parts ? `Opened ${parts.times} by ${parts.visitors}` : "Not opened yet";
}

const daysSince = (then: Date, now: Date) => Math.round((startOfLocalDay(now) - startOfLocalDay(then)) / 86_400_000);

export function shareVisitsOpenedToday(lastOpenedAt: string, now: Date): boolean {
  return daysSince(new Date(lastOpenedAt), now) <= 0;
}

export function shareVisitsLastOpened(lastOpenedAt: string, now: Date): string {
  const then = new Date(lastOpenedAt);
  const days = daysSince(then, now);
  if (days <= 0) return "last opened today";
  if (days === 1) return "last opened yesterday";
  if (days <= 6) return `last opened ${new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(then)}`;
  return `last opened ${then.getDate()} ${MONTHS[then.getMonth()]}`;
}

export function shareVisitsLine(v: ShareLinkVisits, now: Date): string {
  if (v.opens === 0 || !v.lastOpenedAt) return shareVisitsCount(v);
  return `${shareVisitsCount(v)} · ${shareVisitsLastOpened(v.lastOpenedAt, now)}`;
}
