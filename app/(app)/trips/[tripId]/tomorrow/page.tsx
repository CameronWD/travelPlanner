import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireTripAccess } from "@/lib/guards";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { tomorrowTitle } from "@/lib/page-title";
import { loadTomorrowView } from "@/lib/tomorrow-view-loader";
import { loadTripNextSteps } from "@/components/trip/home/home-next-steps";
import { TomorrowView } from "@/components/trip/tomorrow/tomorrow-view";

export const metadata: Metadata = { title: tomorrowTitle };

export default async function TomorrowPage({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  const { user } = await requireTripAccess(tripId);
  const [view, slug] = await Promise.all([loadTomorrowView(tripId, user.id), tripSlugFor(tripId)]);
  if (view.kind === "none") redirect(tripPath(slug));
  return <TomorrowView tripId={tripId} slug={slug} view={view} nextSteps={loadTripNextSteps(tripId, user.id)} />;
}
