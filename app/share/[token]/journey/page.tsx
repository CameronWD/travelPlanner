import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { findShareLink, loadShareStops } from "@/lib/share/lookup";
import { loadShareJournal } from "@/lib/share/journal";
import { scheduledShareStops, shareStage } from "@/lib/share/view";
import { shareRefParam } from "@/lib/share/ref";
import { describePhase } from "@/lib/trip-phase";
import { currentTripTimezone, todayISOInZone } from "@/lib/tz";
import { journalWritableDates } from "@/lib/journal-window";
import { MAP_INK } from "@/lib/map/palette";
import { ShareTopBar } from "../share-top-bar";
import { ShareFooter } from "../share-cta";
import { ShareRefresh, ShareVisitProvider } from "../share-visit";
import { buildJournalCards } from "../journal-polaroids";
import { JourneyStory } from "./journey-story";

export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: MAP_INK.light.paper };

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const shareLink = await findShareLink(token);
  return {
    title: { absolute: shareLink?.trip.name ?? "Shared itinerary" },
    robots: { index: false, follow: false },
  };
}

export default async function JourneyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const shareLink = await findShareLink(token);
  if (!shareLink || !shareLink.includeJournal) notFound();
  const trip = shareLink.trip;
  if (!trip.startDate || !trip.endDate) notFound();

  const scheduled = scheduledShareStops(await loadShareStops(trip.id));
  const timeZone = currentTripTimezone(scheduled, trip.homeTimezone);
  const todayISO = todayISOInZone(timeZone);
  const journalDates = journalWritableDates({ startDate: trip.startDate, endDate: trip.endDate, today: todayISO });
  const stage = shareStage(describePhase({ startDate: trip.startDate, endDate: trip.endDate, today: todayISO }).phase);

  const journal = await loadShareJournal(trip.id, journalDates);
  const cards = buildJournalCards({
    token,
    dates: journalDates,
    entries: journal.entries,
    photos: journal.photos,
    stage,
    stopNameByDate: {},
    showTravellers: shareLink.showTravellers,
  });

  return (
    <div data-theme="light" className="light min-h-screen bg-background text-foreground">
      <ShareTopBar />
      <ShareVisitProvider refKey={shareRefParam(token)}>
        <ShareRefresh />
        <main className="mx-auto w-full max-w-page-wide overflow-x-clip px-4 pb-5 pt-4 sm:px-6 lg:px-12 lg:pt-8">
          <JourneyStory token={token} stage={stage} cards={cards} stops={scheduled.map(({ id, name, arriveDate, departDate }) => ({ id, name, arriveDate, departDate }))} />
          <ShareFooter />
        </main>
      </ShareVisitProvider>
    </div>
  );
}
