/**
 * Loads the data `TodaysJournal` (components/trip/todays-journal.tsx) needs
 * for one Trip-local date: the current Traveller's own entry/photo (`mine`
 * / `minePhoto`, editable) and every co-Traveller's (`others`, read-only).
 *
 * Trip Home (Task 17, desktop) and the phone Travelling Home (Task 7) both
 * render `TodaysJournal` for "today" — this is the one place that loads its
 * props, so the query shape can't drift between the two call sites.
 */

import { cache } from "react";
import { db } from "@/lib/db";
import { TRAVELLER_SELECT, type TravellerLike } from "@/lib/traveller";
import { JOURNAL_PHOTO_SELECT } from "@/lib/journal-authors";
import type { AttachmentView } from "@/lib/attachment-view";

interface TodaysJournalMine {
  id: string;
  body: string;
  updatedAt: Date | null;
  hiddenFromShares: boolean;
}

interface TodaysJournalOther {
  traveller: TravellerLike;
  body: string;
  updatedAt: Date;
  photo: AttachmentView;
}

export interface TodaysJournalData {
  mine: TodaysJournalMine | null;
  minePhoto: AttachmentView | null;
  others: TodaysJournalOther[];
  userId: string;
}

/**
 * Loads Today's Journal props for `tripId`/`today` (the Trip's own
 * reference-timezone "today" — callers compute this the same way the Home
 * page does, `todayISOInZone(currentTripTimezone(...))`) as seen by
 * `userId`.
 */
export const loadTodaysJournal = cache(async function loadTodaysJournal(
  tripId: string,
  today: string,
  userId: string,
): Promise<TodaysJournalData> {
  const entries = await db.journalEntry.findMany({
    where: { tripId, date: today },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      body: true,
      updatedAt: true,
      authorId: true,
      hiddenFromShares: true,
      author: { select: TRAVELLER_SELECT },
      photo: { select: JOURNAL_PHOTO_SELECT },
    },
  });

  const myEntry = entries.find((e) => e.authorId === userId) ?? null;
  const others: TodaysJournalOther[] = entries
    .filter((e) => e.authorId !== userId)
    .map((e) => ({ traveller: e.author, body: e.body, updatedAt: e.updatedAt, photo: e.photo }));

  return {
    mine: myEntry
      ? { id: myEntry.id, body: myEntry.body, updatedAt: myEntry.updatedAt, hiddenFromShares: myEntry.hiddenFromShares }
      : null,
    userId,
    minePhoto: myEntry?.photo ?? null,
    others,
  };
});
