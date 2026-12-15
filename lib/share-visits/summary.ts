import "server-only";
import { db } from "@/lib/db";
import { NO_SHARE_VISITS, type ShareLinkVisits } from "./line";

export async function readShareLinkVisits(linkIds: string[]): Promise<Record<string, ShareLinkVisits>> {
  const result: Record<string, ShareLinkVisits> = {};
  const visitorsByLink: Record<string, Set<string>> = {};
  for (const id of linkIds) {
    result[id] = { ...NO_SHARE_VISITS };
    visitorsByLink[id] = new Set();
  }
  if (linkIds.length === 0) return result;

  const groups = await db.shareVisit.groupBy({
    by: ["shareLinkId", "visitorCode", "startsVisit"],
    where: { shareLinkId: { in: linkIds }, byTraveller: false },
    _count: { _all: true },
    _max: { occurredAt: true },
  });

  for (const g of groups) {
    const summary = result[g.shareLinkId];
    visitorsByLink[g.shareLinkId].add(g.visitorCode);
    if (g.startsVisit) summary.opens += g._count._all;
    const last = g._max.occurredAt?.toISOString() ?? null;
    if (last && (!summary.lastOpenedAt || last > summary.lastOpenedAt)) summary.lastOpenedAt = last;
  }
  for (const id of linkIds) result[id].visitors = visitorsByLink[id].size;
  return result;
}
