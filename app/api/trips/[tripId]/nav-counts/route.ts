import { NextRequest, NextResponse } from "next/server";
import { requireTripAccess, requireUser } from "@/lib/guards";
import { loadNavCounts } from "@/lib/nav-counts";
import { loadMoneyDueCount } from "@/lib/money/due-count";
import type { SidebarNavCounts } from "@/components/shell/sidebar-nav";

/**
 * GET /api/trips/:tripId/nav-counts
 *
 * The sidebar's Plan, Wishlist and Money counts, asked for by
 * components/shell/use-nav-counts.ts only while the sidebar (≥1280px) is on
 * screen. Counted as the signed-in viewer, so Surprise visibility holds.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ tripId: string }> },
) {
  const { tripId } = await params;
  await requireUser();
  await requireTripAccess(tripId);

  const [{ flags, wishlist }, due] = await Promise.all([loadNavCounts(tripId), loadMoneyDueCount(tripId)]);
  const counts: Required<SidebarNavCounts> = { Plan: flags, Wishlist: wishlist, Money: due };
  return NextResponse.json(counts, { headers: { "Cache-Control": "private, no-store" } });
}
