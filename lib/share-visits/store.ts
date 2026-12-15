import "server-only";
import { db } from "@/lib/db";
import type { ShareDevice } from "./lists";
import type { ShareVisitWire } from "./validate";

export async function recordShareVisit(
  wire: ShareVisitWire,
  seen: { country: string | null; device: ShareDevice; userId: string | null },
): Promise<boolean> {
  const link = await db.shareLink.findFirst({
    where: { token: wire.token, trip: { deletedAt: null } },
    select: { id: true, tripId: true },
  });
  if (!link) return false;
  const byTraveller = seen.userId
    ? (await db.tripMember.count({ where: { tripId: link.tripId, userId: seen.userId } })) > 0
    : false;
  await db.shareVisit.create({
    data: {
      shareLinkId: link.id,
      tripId: link.tripId,
      page: wire.page,
      startsVisit: wire.startsVisit,
      visitorCode: wire.visitorCode,
      country: seen.country,
      device: seen.device,
      byTraveller,
    },
  });
  return true;
}
