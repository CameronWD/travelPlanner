import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CardView } from "@/components/wrapped/card-view";
import type { ClosingActions } from "@/components/wrapped/cards/closing-card";
import { WrappedPlayer } from "@/components/wrapped/wrapped-player";
import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { shareUrl } from "@/lib/share/share-url";
import { tripPath } from "@/lib/trip-path";
import { computeTripPhase } from "@/lib/trip-phase";
import { readTripShell } from "@/lib/trip-shell-reads";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripTodayISO } from "@/lib/trip-today";
import { buildWrapped } from "@/lib/wrapped/build";
import { COPY } from "@/lib/wrapped/copy";
import { loadWrappedInput } from "@/lib/wrapped/loader";
import "@/components/wrapped/wrapped.css";

type Props = { params: Promise<{ tripId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tripId } = await params;
  await requireTripAccess(tripId);
  const trip = await readTripShell(tripId);
  return {
    title: trip ? `${COPY.wayIn.title} · ${trip.name}` : COPY.wayIn.title,
    robots: { index: false, follow: false },
  };
}

export default async function WrappedPage({ params }: Props) {
  const { tripId } = await params;
  const { user } = await requireTripAccess(tripId);
  const [trip, slug] = await Promise.all([readTripShell(tripId), tripSlugFor(tripId)]);
  const home = tripPath(slug);
  if (!trip) redirect(home);

  const today = tripTodayISO(trip.stops, trip.homeTimezone);
  if (computeTripPhase({ startDate: trip.startDate, endDate: trip.endDate, today }) !== "past") redirect(home);
  if (!trip.wrappedAt) redirect(home);

  const [input, shareLinks] = await Promise.all([
    loadWrappedInput(tripId, user.id),
    db.shareLink.findMany({
      where: { tripId, includeJournal: true },
      select: { label: true, token: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  if (!input) redirect(home);

  const { cards, people } = buildWrapped(input);
  const closing: ClosingActions = {
    kind: "traveller",
    links: shareLinks.map(({ label, token }) => ({ label, url: `${shareUrl(trip.name, token)}/wrapped` })),
    settingsHref: tripPath(slug, "/settings#sharing"),
  };

  return (
    <WrappedPlayer
      slides={cards.map((card, i) => (
        <CardView key={`${card.key}-${i}`} card={card} tripName={trip.name} people={people} closing={closing} />
      ))}
      closeHref={home}
    />
  );
}
