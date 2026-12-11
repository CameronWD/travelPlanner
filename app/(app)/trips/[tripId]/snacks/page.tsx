import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireTripAccess } from "@/lib/guards";
import { readTripShell } from "@/lib/trip-shell-reads";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { journalWindowFromShell } from "@/lib/journal-window-loader";
import { journalWritableDates } from "@/lib/journal-window";
import { loadSnacks, readSnackStopContext, visibleSnackStopOptions } from "@/lib/snack-loader";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";
import { SnacksBoard } from "@/components/snacks/snacks-board";

export const metadata: Metadata = { title: "Snacks" };

export default async function SnacksPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { user } = await requireTripAccess(tripId);
  const stopContextRead = readSnackStopContext(tripId, user.id);
  const [shell, slug, stopContext, snacks] = await Promise.all([
    readTripShell(tripId),
    tripSlugFor(tripId),
    stopContextRead,
    stopContextRead.then((stopContext) => loadSnacks(tripId, user.id, { stopContext })),
  ]);

  if (!shell) notFound();
  const window = journalWindowFromShell(shell);
  const dates = journalWritableDates(window);
  const stopOptionsByDate = Object.fromEntries(dates.map((date) => [date, visibleSnackStopOptions(date, stopContext)]));

  return (
    <SnacksBoard
      tripId={tripId}
      slug={slug}
      viewerId={user.id}
      eyebrow={shell?.name}
      trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
      snacks={snacks}
      addDate={dates.at(-1) ?? null}
      dates={dates}
      stopOptionsByDate={stopOptionsByDate}
    />
  );
}
