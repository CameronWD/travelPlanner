import { NextRequest, NextResponse } from "next/server";
import { requireTripAccess, requireUser } from "@/lib/guards";
import { loadWaitingOnMe } from "@/lib/waiting-on-me";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ tripId: string }> },
) {
  const { tripId } = await params;
  const user = await requireUser();
  await requireTripAccess(tripId);

  return NextResponse.json(await loadWaitingOnMe(tripId, user.id), { headers: { "Cache-Control": "private, no-store" } });
}
