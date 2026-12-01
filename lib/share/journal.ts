import { db } from "@/lib/db";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import type { ShareJournalEntryRow } from "./journal-view";

export async function loadShareJournal(tripId: string, dates: string[]): Promise<ShareJournalEntryRow[]> {
  return db.journalEntry.findMany({
    where: { tripId, date: { in: dates }, hiddenFromShares: false, photo: { mime: { startsWith: "image/" } } },
    orderBy: [{ date: "desc" }, { createdAt: "asc" }],
    select: {
      date: true,
      authorId: true,
      body: true,
      createdAt: true,
      author: { select: TRAVELLER_SELECT },
      photoId: true,
    },
  });
}
