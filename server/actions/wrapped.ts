"use server";

import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { type ActionResult, formFail, ok } from "@/lib/action-result";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import { revalidateTrip } from "@/lib/revalidate";
import { computeTripPhase } from "@/lib/trip-phase";
import { COPY } from "@/lib/wrapped/copy";

export async function wrapTrip(tripId: string): Promise<ActionResult> {
  await requireTripAccess(tripId);
  if (computeTripPhase(await loadJournalWindow(tripId)) !== "past") return formFail(COPY.wrap.notYet);

  await db.trip.updateMany({ where: { id: tripId, wrappedAt: null }, data: { wrappedAt: new Date() } });
  revalidateTrip(tripId, "trip");
  return ok();
}
