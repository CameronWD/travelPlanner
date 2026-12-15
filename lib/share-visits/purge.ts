import "server-only";
import { db } from "@/lib/db";
import { formatISODate } from "@/lib/dates";
import { RETENTION_DAYS } from "@/lib/usage/lists";

export async function purgeOldShareVisits(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000);
  const cutoffDay = formatISODate(cutoff);
  const [{ count }] = await Promise.all([
    db.shareVisit.deleteMany({ where: { occurredAt: { lt: cutoff } } }),
    db.shareVisitBackfill.deleteMany({ where: { day: { lt: cutoffDay } } }),
    db.shareVisitBackfillDay.deleteMany({ where: { day: { lt: cutoffDay } } }),
  ]);
  return count;
}
