import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { ShareVisitRecorder } from "@/components/share-visits/share-visit-recorder";
import { CardView } from "@/components/wrapped/card-view";
import type { ClosingActions } from "@/components/wrapped/cards/closing-card";
import { WrappedPlayer } from "@/components/wrapped/wrapped-player";
import { MAP_INK } from "@/lib/map/palette";
import { sharePath } from "@/lib/share/address";
import { findShareLink, loadShareStops } from "@/lib/share/lookup";
import { shareRefParam } from "@/lib/share/ref";
import { scheduledShareStops, shareStage } from "@/lib/share/view";
import { describePhase } from "@/lib/trip-phase";
import { currentTripTimezone, todayISOInZone } from "@/lib/tz";
import { buildWrapped } from "@/lib/wrapped/build";
import { loadShareWrappedInput } from "@/lib/wrapped/share-loader";
import { ShareRefresh } from "../share-visit";
import "@/components/wrapped/wrapped.css";

type Props = { params: Promise<{ token: string }> };

export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: MAP_INK.light.paper };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const shareLink = await findShareLink(token);
  return {
    title: { absolute: shareLink?.trip.name ?? "Shared itinerary" },
    robots: { index: false, follow: false },
  };
}

export default async function ShareWrappedPage({ params }: Props) {
  const { token } = await params;
  const shareLink = await findShareLink(token);
  if (!shareLink || !shareLink.includeJournal) notFound();
  const trip = shareLink.trip;
  if (!trip.startDate || !trip.endDate || !trip.wrappedAt) notFound();

  const scheduled = scheduledShareStops(await loadShareStops(trip.id));
  const today = todayISOInZone(currentTripTimezone(scheduled, trip.homeTimezone));
  const { phase } = describePhase({ startDate: trip.startDate, endDate: trip.endDate, today });
  if (shareStage(phase) !== "after") notFound();

  const input = await loadShareWrappedInput(shareLink);
  if (!input) notFound();

  const { cards, people } = buildWrapped(input);
  const refKey = shareRefParam(shareLink.token);
  const closing: ClosingActions = {
    kind: "share",
    journalHref: `/share/${token}/journey`,
    homeHref: `/?ref=share&t=${refKey}`,
  };

  return (
    <div data-theme="light" className="light">
      <ShareRefresh />
      <ShareVisitRecorder token={shareLink.token} refKey={refKey} page="wrapped" />
      <WrappedPlayer
        readOnly
        slides={cards.map((card, i) => (
          <CardView key={`${card.key}-${i}`} card={card} tripName={trip.name} people={people} closing={closing} />
        ))}
        closeHref={sharePath(trip.name, shareLink.token)}
      />
    </div>
  );
}
