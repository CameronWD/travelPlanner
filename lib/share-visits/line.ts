export type ShareLinkVisits = { opens: number; visitors: number; lastOpenedAt: string | null };

export const NO_SHARE_VISITS: ShareLinkVisits = { opens: 0, visitors: 0, lastOpenedAt: null };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function shareVisitsCount(v: ShareLinkVisits): string {
  if (v.opens === 0) return "Not opened yet";
  const times = v.opens === 1 ? "once" : v.opens === 2 ? "twice" : `${v.opens} times`;
  const visitors = v.visitors === 1 ? "1 visitor" : `${v.visitors} visitors`;
  return `Opened ${times} by ${visitors}`;
}

export function shareVisitsLastOpened(lastOpenedAt: string, now: Date): string {
  const then = new Date(lastOpenedAt);
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(then)) / 86_400_000);
  if (days <= 0) return "last opened today";
  if (days === 1) return "last opened yesterday";
  if (days <= 6) return `last opened ${new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(then)}`;
  return `last opened ${then.getDate()} ${MONTHS[then.getMonth()]}`;
}

export function shareVisitsLine(v: ShareLinkVisits, now: Date): string {
  if (v.opens === 0 || !v.lastOpenedAt) return shareVisitsCount(v);
  return `${shareVisitsCount(v)} · ${shareVisitsLastOpened(v.lastOpenedAt, now)}`;
}
