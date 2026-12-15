import type { Metadata, Route, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { findShareLink } from "@/lib/share/lookup";
import { loadShareSnacks } from "@/lib/share/snacks";
import { shareRefParam } from "@/lib/share/ref";
import { MAP_INK } from "@/lib/map/palette";
import { ShareTopBar } from "../share-top-bar";
import { ShareFooter } from "../share-cta";
import { ShareRefresh, ShareVisitProvider } from "../share-visit";
import { ShareVisitRecorder } from "@/components/share-visits/share-visit-recorder";
import { SnackBoard } from "./snack-board";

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

export default async function SnackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const shareLink = await findShareLink(token);
  if (!shareLink || !shareLink.includeJournal) notFound();
  const trip = shareLink.trip;
  if (!trip.startDate || !trip.endDate) notFound();

  const { snacks, chips } = await loadShareSnacks(trip.id, token, { showPhoto: shareLink.showTravellers });

  return (
    <div data-theme="light" className="light min-h-screen bg-background text-foreground">
      <ShareTopBar />
      <ShareVisitProvider refKey={shareRefParam(shareLink.token)}>
        <ShareRefresh />
        <ShareVisitRecorder token={shareLink.token} refKey={shareRefParam(shareLink.token)} page="snacks" />
        <main className="mx-auto w-full max-w-page-wide overflow-x-clip px-4 pb-5 pt-4 sm:px-6 lg:px-12 lg:pt-8">
          <div className="mx-auto w-full max-w-[1100px]">
            <div
              data-sticky-top-bar
              className="sticky top-0 z-20 -mx-4 flex h-16 items-center justify-between gap-3 border-b-2 border-border bg-background px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
            >
              <Button asChild variant="secondary" size="md">
                <Link href={`/share/${token}` as Route}>
                  <ArrowLeft aria-hidden />
                  Back to the trip
                </Link>
              </Button>
            </div>
            <SnackBoard snacks={snacks} chips={chips} />
          </div>
          <ShareFooter />
        </main>
      </ShareVisitProvider>
    </div>
  );
}
