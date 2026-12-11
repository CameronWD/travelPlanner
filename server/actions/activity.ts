"use server";

import { db } from "@/lib/db";
import { requireUser } from "@/lib/guards";
import { type ActionResult, formFail, ok } from "@/lib/action-result";
import { reportError } from "@/lib/error-sink";

export async function markAllRead(tripId: string): Promise<ActionResult<{ readAt: string }>> {
  const user = await requireUser();
  try {
    const readAt = new Date();
    await db.tripMember.updateMany({
      where: { tripId, userId: user.id },
      data: { lastReadActivityAt: readAt },
    });
    return ok({ readAt: readAt.toISOString() });
  } catch (err) {
    await reportError(err, { route: "server/actions/activity.ts#markAllRead", source: "server" });
    return formFail("Couldn’t mark notifications read.");
  }
}
