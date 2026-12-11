import "server-only";
import { db } from "@/lib/db";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { batchTripIds, prepareUsageRows, usageSite } from "./rows";
import type { UsageInput } from "./validate";

export async function storeUsageBatch(userId: string, records: UsageInput[]): Promise<number> {
  const tripIds = batchTripIds(records);
  const members = tripIds.length
    ? await db.tripMember.findMany({
        where: { userId, tripId: { in: tripIds }, trip: { deletedAt: null } },
        select: { tripId: true },
      })
    : [];
  const memberTripIds = new Set(members.map((m) => m.tripId));

  const checked = await Promise.all(
    [...memberTripIds]
      .filter((tripId) => records.some((r) => r.tripId === tripId && r.dayOffset !== null))
      .map(async (tripId) => ((await loadSurpriseVisibility(tripId, userId)).hiddenRootIds.length > 0 ? tripId : null)),
  );
  const surprisedTripIds = new Set(checked.filter((id): id is string => id !== null));

  const rows = prepareUsageRows(records, { userId, site: usageSite(), memberTripIds, surprisedTripIds });
  if (rows.length > 0) await db.usageRecord.createMany({ data: rows });
  return rows.length;
}
