import type { Metadata } from "next";
import { AppLink } from "@/components/navigation/app-link";
import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";
import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { readTripShell } from "@/lib/trip-shell-reads";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { formatLongDate, formatDayLabel } from "@/lib/dates";
import { journalWindowFromShell } from "@/lib/journal-window-loader";
import { journalWritableDates } from "@/lib/journal-window";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { JournalEntryView } from "@/components/trip/journal-entry-view";
import { JournalEditor } from "@/components/trip/journal-editor";
import { cn } from "@/lib/cn";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import { groupJournalDayByAuthor, JOURNAL_PHOTO_SELECT } from "@/lib/journal-authors";
import { PageHeader } from "@/components/ui/page-header";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";

export const metadata: Metadata = { title: "Journal" };

/**
 * Kit day-card list: one reading-width column below md, two side-by-side
 * columns from md (each stays well under 80ch). Exported for tests.
 */
export const JOURNAL_READING_WIDTH_CLASS =
  "mx-auto flex w-full max-w-3xl flex-col gap-3 md:max-w-none md:flex-row md:gap-gutter";

const JOURNAL_COLUMN_CLASS = "flex min-w-0 flex-col gap-3 max-md:empty:hidden md:flex-1 md:gap-gutter";

export default async function JournalPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { user } = await requireTripAccess(tripId);
  const [shell, slug] = await Promise.all([readTripShell(tripId), tripSlugFor(tripId)]);

  const header = (
    <PageHeader
      eyebrow={shell?.name}
      title="Journal"
      trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
    />
  );

  // Spec K: the Journal opens on the Trip's first arrived day and never
  // closes — loadJournalWindow (Task 6) computes start/end + the Trip's own
  // "today" the same way the day view and Home do.
  if (!shell) notFound();
  const window = journalWindowFromShell(shell);
  const writable = journalWritableDates(window);

  // Before day 1: nothing has arrived yet, so there's nothing to write or
  // read — a dated Trip gets a specific "come back on day 1" empty state
  // rather than the generic one below.
  if (window.startDate && writable.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <EmptyState
          icon={BookOpen}
          tone="lilac"
          title={`Opens on day 1: ${formatDayLabel(window.startDate)}`}
          description="Come back once your trip gets underway to start writing."
        />
      </div>
    );
  }

  // Fetch all journal entries ordered by date (trip order — reversed below
  // for newest-arrived-day-first). Entries are per-Traveller (ARCH-DAT-6): a
  // date may hold several, one per author, each with its photo (ADR 0081).
  const entries = await db.journalEntry.findMany({
    where: { tripId },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      date: true,
      body: true,
      updatedAt: true,
      hiddenFromShares: true,
      authorId: true,
      author: { select: TRAVELLER_SELECT },
      photo: { select: JOURNAL_PHOTO_SELECT },
    },
  });

  const entriesByDate = new Map<string, typeof entries>();
  for (const entry of entries) {
    const existing = entriesByDate.get(entry.date) ?? [];
    existing.push(entry);
    entriesByDate.set(entry.date, existing);
  }

  // The full timeline: every arrived day (spec K ruling — lets you write
  // ANY arrived day, not only ones someone has already written on) union
  // any date that happens to carry an entry outside that window (legacy rows
  // from before the window was enforced). Newest-arrived-day first.
  const writableSet = new Set(writable);
  const sortedDates = Array.from(new Set([...writable, ...entriesByDate.keys()])).sort().reverse();

  if (sortedDates.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <EmptyState
          icon={BookOpen}
          tone="lilac"
          title="No journal entries yet"
          description="Capture the trip as you go: a photo a day, with a line or two."
        />
      </div>
    );
  }

  // Split here rather than with CSS columns: those re-balance whenever a lazy
  // photo changes a card's height, so a day would hop columns mid-scroll.
  const leftCount = Math.ceil(sortedDates.length / 2);
  const entryCount = entries.length === 1 ? "1 entry" : `${entries.length} entries`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={shell?.name}
        title="Journal"
        meta={entryCount}
        metaOnMobile
        trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
      />

      <div className={JOURNAL_READING_WIDTH_CLASS}>
        {[sortedDates.slice(0, leftCount), sortedDates.slice(leftCount)].map((columnDates, columnIndex) => (
          <div key={columnIndex} data-slot="journal-column" className={JOURNAL_COLUMN_CLASS}>
            {columnDates.map((date, indexInColumn) => {
              const i = columnIndex === 0 ? indexInColumn : leftCount + indexInColumn;
              const dayEntries = entriesByDate.get(date) ?? [];
              const canWriteThisDate = writableSet.has(date);

              // Every author with an entry (spec K — shared with the Day view),
              // plus the viewer's own slot whenever the day is still writable —
              // even with no entry yet, so any arrived day can be written from
              // here. The viewer's slot comes first.
              const slots = groupJournalDayByAuthor({
                entries: dayEntries,
                viewerId: user.id,
                includeViewerSlot: canWriteThisDate,
              });
              const renderedSlots = slots.filter(({ entry, isViewer }) => entry || (isViewer && canWriteThisDate)).length;
              const avatarTravellers = slots.flatMap(({ entry }) => (entry ? [entry.author] : []));

              return (
                <Card
                  key={date}
                  data-slot="journal-day"
                  shadow={i === 0 ? 3 : 2}
                  className="flex flex-col gap-3 p-3.5 sm:p-gutter"
                >
                  {/* Date heading — links to the day view; who wrote, right */}
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-title font-extrabold leading-tight tracking-[-0.03em] text-foreground">
                      <AppLink
                        href={tripPath(slug, `/day/${date}`)}
                        className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                      >
                        {formatLongDate(date)}
                      </AppLink>
                    </h3>
                    {avatarTravellers.length > 0 ? (
                      <div className="flex shrink-0 -space-x-2" aria-hidden="true">
                        {avatarTravellers.map((a) => (
                          <TravellerAvatar key={a.id} traveller={a} size={32} />
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {/* Every Traveller's entry for this date, side by side
                      (spec K) — the viewer's own is editable in place (reuses
                      JournalEditor), even with no entry yet. */}
                  <div className={cn("grid grid-cols-1 gap-3", renderedSlots > 1 && "sm:grid-cols-2")}>
                    {slots.map(({ authorId, entry, isViewer }, slotIndex) => {
                      const tilt = slotIndex % 2 === 0 ? "right" : "left";
                      if (isViewer && canWriteThisDate) {
                        return (
                          <JournalEditor
                            key={authorId}
                            tripId={tripId}
                            date={date}
                            entryId={entry?.id ?? null}
                            initialBody={entry?.body ?? ""}
                            photo={entry?.photo ?? null}
                            hiddenFromShares={entry?.hiddenFromShares ?? false}
                            framed={false}
                            tilt={tilt}
                          />
                        );
                      }

                      return entry ? (
                        <JournalEntryView
                          key={authorId}
                          body={entry.body}
                          updatedAt={entry.updatedAt}
                          author={entry.author}
                          photos={[entry.photo]}
                          framed={false}
                          tilt={tilt}
                        />
                      ) : null;
                    })}
                  </div>
                </Card>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
