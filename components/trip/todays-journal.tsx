import { BookOpen } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { TravellerLike } from "@/lib/traveller";
import { JournalEditor } from "@/components/trip/journal-editor";
import { JournalEntryView } from "@/components/trip/journal-entry-view";
import type { AttachmentView } from "@/components/trip/attachment-list";

// ---------------------------------------------------------------------------
// Today's journal — Travelling Home (spec K): the viewer's own entry for
// today, editable in place, plus every co-Traveller's for the same day,
// read-only. Props are server-fed by `lib/journal-loader.ts`'s
// `loadTodaysJournal` — this component itself does no data loading, so
// Task 17's desktop placement can reuse the exact same load.
// ---------------------------------------------------------------------------

interface TodaysJournalMine {
  id: string;
  body: string;
  updatedAt: Date | null;
  hiddenFromShares: boolean;
}

interface TodaysJournalOtherEntry {
  traveller: TravellerLike;
  body: string;
  updatedAt: Date;
  photo: AttachmentView;
}

export interface TodaysJournalProps {
  tripId: string;
  userId: string;
  date: string;
  mine: TodaysJournalMine | null;
  minePhoto: AttachmentView | null;
  others: TodaysJournalOtherEntry[];
  /** h3 on the phone column (default); h2 as a desktop Home tile (spec D). */
  headingLevel?: 2 | 3;
}

export function TodaysJournal({ tripId, userId, date, mine, minePhoto, others, headingLevel = 3 }: TodaysJournalProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <Card className="p-4" data-testid="todays-journal">
      <div className="flex items-center gap-2">
        <BookOpen className="size-[18px] text-foreground" strokeWidth={2.5} aria-hidden />
        <Heading className="font-display text-lg font-extrabold leading-tight tracking-[-0.03em] text-foreground">
          Today’s journal
        </Heading>
      </div>

      <div className="mt-3 grid gap-3 md:flex md:flex-wrap md:gap-x-6 md:gap-y-4">
        <div className="min-w-0 flex-1 md:min-w-[300px]">
          <JournalEditor
            tripId={tripId}
            userId={userId}
            date={date}
            entryId={mine?.id ?? null}
            initialBody={mine?.body ?? ""}
            photo={minePhoto}
            hiddenFromShares={mine?.hiddenFromShares ?? false}
            framed={false}
            tilt="right"
            cap={200}
          />
        </div>

        {others.map((entry, i) => (
          <div key={entry.traveller.id} className="min-w-0 flex-1 md:min-w-[300px]">
            <JournalEntryView
              body={entry.body}
              updatedAt={entry.updatedAt}
              author={entry.traveller}
              photos={[entry.photo]}
              framed={false}
              tilt={i % 2 === 0 ? "left" : "right"}
              cap={200}
              capWithoutNote={260}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}
