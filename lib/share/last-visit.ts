export const VISIT_GAP_MS = 30 * 60_000;

export interface VisitRecord {
  baseline: string | null;
  seenAt: string;
}

export function nextVisit(prev: VisitRecord | null, now: Date): VisitRecord {
  const seenAt = now.toISOString();
  if (!prev) return { baseline: null, seenAt };
  if (now.getTime() - new Date(prev.seenAt).getTime() > VISIT_GAP_MS) return { baseline: prev.seenAt, seenAt };
  return { baseline: prev.baseline, seenAt };
}

function parseRecord(raw: string | null): VisitRecord | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object") return null;
    const { baseline, seenAt } = v as Record<string, unknown>;
    if (typeof seenAt !== "string" || Number.isNaN(new Date(seenAt).getTime())) return null;
    if (baseline !== null && typeof baseline !== "string") return null;
    return { baseline, seenAt };
  } catch {
    return null;
  }
}

export function keepVisit(refKey: string, now: Date = new Date()): void {
  const key = `tp-share-visit:${refKey}`;
  try {
    const prev = parseRecord(localStorage.getItem(key));
    if (!prev || now.getTime() - new Date(prev.seenAt).getTime() > VISIT_GAP_MS) return;
    localStorage.setItem(key, JSON.stringify({ baseline: prev.baseline, seenAt: now.toISOString() }));
  } catch {}
}

export function touchVisit(refKey: string, now: Date = new Date()): VisitRecord | null {
  const key = `tp-share-visit:${refKey}`;
  try {
    const next = nextVisit(parseRecord(localStorage.getItem(key)), now);
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function newSinceLabel(count: number, baseline: string, now: Date): string {
  const then = new Date(baseline);
  const days = Math.round((startOfLocalDay(now) - startOfLocalDay(then)) / 86_400_000);
  if (days <= 0) return `${count} new since you last looked`;
  if (days <= 6) {
    return `${count} new since ${new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format(then)}`;
  }
  return `${count} new since ${then.getDate()} ${MONTHS[then.getMonth()]}`;
}
