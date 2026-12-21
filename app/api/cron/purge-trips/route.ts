/**
 * GET /api/cron/purge-trips
 *
 * Hard-deletes Trips that have sat in Recently deleted past their 30-day
 * Restore window (ADR 0067) — see lib/trip-purge.ts for the actual purge and
 * lib/usage/purge.ts and lib/share-visits/purge.ts for the Usage records and
 * Share visits past 180 days. The same run reveals Surprises that are over
 * (lib/surprise-sweep.ts), before the purge, so a failed purge never costs one.
 * See
 * .github/workflows/purge-trips-cron.yml for the schedule.
 *
 * Auth is the same fail-closed CRON_SECRET gate as every other cron route —
 * see lib/cron-auth.ts.
 */

import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { purgeExpiredDeletedTrips } from "@/lib/trip-purge";
import { purgeOldUsage } from "@/lib/usage/purge";
import { purgeOldShareVisits } from "@/lib/share-visits/purge";
import { revealDueSurprises } from "@/lib/surprise-sweep";
import { reportError } from "@/lib/error-sink";

/** ARCH-OBS-1: the route string every reportError call from here carries. */
const ROUTE = "/api/cron/purge-trips";

// Force Node.js runtime — required for Prisma (not edge-compatible)
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let surprisesRevealed = 0;
  let surprisesFailed = 0;
  try {
    ({ revealed: surprisesRevealed, failed: surprisesFailed } = await revealDueSurprises({ now: new Date() }));
  } catch (err) {
    await reportError(err, { route: ROUTE, source: "server" });
  }

  try {
    const result = await purgeExpiredDeletedTrips();
    const usagePurged = await purgeOldUsage().catch(async (err) => {
      await reportError(err, { route: ROUTE, source: "server" });
      return null;
    });
    const shareVisitsPurged = await purgeOldShareVisits().catch(async (err) => {
      await reportError(err, { route: ROUTE, source: "server" });
      return null;
    });
    return NextResponse.json({
      purged: result.purged.length,
      usagePurged,
      shareVisitsPurged,
      surprisesRevealed,
      surprisesFailed,
    });
  } catch (err) {
    await reportError(err, { route: ROUTE, source: "server" });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
