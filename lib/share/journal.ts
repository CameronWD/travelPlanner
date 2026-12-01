import { db } from "@/lib/db";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import type { ShareJournalEntryRow, ShareJournalPhotoRow } from "./journal-view";

export async function loadShareJournal(
  tripId: string,
  dates: string[],
): Promise<{ entries: ShareJournalEntryRow[]; photos: ShareJournalPhotoRow[] }> {
  const [hiddenPairs, entries] = await Promise.all([
    db.journalEntry.findMany({
      where: { tripId, date: { in: dates }, hiddenFromShares: true },
      select: { date: true, authorId: true },
    }),
    db.journalEntry.findMany({
      where: { tripId, date: { in: dates }, hiddenFromShares: false },
      orderBy: [{ date: "desc" }, { createdAt: "asc" }],
      select: {
        date: true,
        authorId: true,
        body: true,
        createdAt: true,
        author: { select: TRAVELLER_SELECT },
      },
    }),
  ]);

  const photos = await db.attachment.findMany({
    where: {
      tripId,
      targetType: "JOURNAL",
      targetId: { in: dates },
      mime: { startsWith: "image/" },
      ...(hiddenPairs.length > 0
        ? {
            NOT: {
              OR: hiddenPairs.map((p) => ({
                targetId: p.date,
                uploadedById: p.authorId,
              })),
            },
          }
        : {}),
    },
    orderBy: [{ targetId: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      targetId: true,
      uploadedById: true,
      createdAt: true,
      uploadedBy: { select: TRAVELLER_SELECT },
    },
  });

  return { entries, photos };
}
