import { cn } from "@/lib/cn";
import { JournalEditor } from "@/components/trip/journal-editor";
import { JournalEntryView } from "@/components/trip/journal-entry-view";
import type { DayViewData } from "@/lib/day-view-loader";

/**
 * The Day view's Journal card (spec decision 6): on a future date the honest
 * "Opens on the day" copy and no editor; on the day and after, co-Travellers'
 * entries (read-only) above the viewer's own autosaving editor. With no entry
 * the editor is just "Add your photo of the day" (ADR 0081), so an empty card
 * stays compact.
 */
export function JournalCard({
  tripId,
  date,
  dateLabel,
  journal,
  className,
}: {
  tripId: string;
  date: string;
  dateLabel: string;
  journal: DayViewData["journal"];
  className?: string;
}) {
  const mine = journal.mine;
  const entries: { key: string; render: (tilt: "left" | "right") => React.ReactNode }[] = [
    ...(journal.open && mine
      ? [
          {
            key: "mine",
            render: (tilt: "left" | "right") => (
              <JournalEditor
                tripId={tripId}
                userId={mine.authorId}
                date={date}
                entryId={mine.entryId}
                initialBody={mine.body}
                photo={mine.photo}
                hiddenFromShares={mine.hiddenFromShares}
                framed={false}
                tilt={tilt}
                cap={300}
              />
            ),
          },
        ]
      : []),
    ...journal.others.map((o) => ({
      key: o.authorId,
      render: (tilt: "left" | "right") => (
        <JournalEntryView body={o.body} updatedAt={o.updatedAt} author={o.author} photos={o.photos} framed={false} tilt={tilt} cap={300} capWithoutNote={360} />
      ),
    })),
  ];
  return (
    <section
      data-journal
      aria-labelledby="journal-heading"
      className={cn("flex flex-col gap-3 rounded-[20px] border-2 border-border bg-card p-4 shadow-hard-2 md:rounded-3xl md:px-6 md:py-[22px] md:shadow-hard-3", className)}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="journal-heading" className="font-display text-[22px] font-extrabold tracking-[-0.02em] text-foreground">
          Journal
        </h2>
        {!journal.open ? <span className="text-[13px] font-semibold text-muted-foreground">Opens on the day</span> : null}
      </div>
      {!journal.open ? (
        <p className="text-sm font-medium text-muted-foreground">Come back on {dateLabel} to add your photo of the day.</p>
      ) : null}
      {entries.length > 0 ? (
        <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:gap-x-8">
          {entries.map((entry, i) => (
            <div key={entry.key} data-journal-entry className="min-w-0 lg:min-w-[360px] lg:flex-1">
              {entry.render(i % 2 === 0 ? "right" : "left")}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
