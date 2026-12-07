"use server";

import { db } from "@/lib/db";
import { requireUser } from "@/lib/guards";

export async function markAllRead(tripId: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  try {
    await db.tripMember.updateMany({
      where: { tripId, userId: user.id },
      data: { lastReadActivityAt: new Date() },
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
