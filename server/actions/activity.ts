"use server";

import { db } from "@/lib/db";
import { requireUser } from "@/lib/guards";
import { type ActionResult, formFail, ok } from "@/lib/action-result";

export async function markAllRead(tripId: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await db.tripMember.updateMany({
      where: { tripId, userId: user.id },
      data: { lastReadActivityAt: new Date() },
    });
    return ok();
  } catch {
    return formFail("Couldn’t mark notifications read.");
  }
}
