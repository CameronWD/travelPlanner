import { NextRequest, NextResponse } from "next/server";
import { requireTripAccess, requireUser } from "@/lib/guards";
import { loadNavCounts } from "@/lib/nav-counts";
import { loadMoneyDueCount } from "@/lib/money/due-count";
import { loadWaitingOnMe } from "@/lib/waiting-on-me";
import type { SidebarNavCounts } from "@/components/shell/sidebar-nav";

// A route of its own so the counts are read only when the sidebar (≥1280px) asks, never by the trip layout.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ tripId: string }> },
) {
  const { tripId } = await params;
  const user = await requireUser();
  await requireTripAccess(tripId);

  const [{ flags, wishlist }, due, { snackIds, journalDates }] = await Promise.all([
    loadNavCounts(tripId),
    loadMoneyDueCount(tripId),
    loadWaitingOnMe(tripId, user.id),
  ]);
  const counts: Required<SidebarNavCounts> = { Plan: flags, Wishlist: wishlist, Money: due, Journal: journalDates.length, Snacks: snackIds.length };
  return NextResponse.json(counts, { headers: { "Cache-Control": "private, no-store" } });
}
