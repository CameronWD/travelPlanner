import { db } from "@/lib/db";
import { journalWritableDates, type JournalWindowInput } from "@/lib/journal-window";
import { loadJournalWindow } from "@/lib/journal-window-loader";

export interface WaitingOnMe {
  snackIds: string[];
  journalDates: string[];
}

export function journalDatesToCatchUp(
  window: JournalWindowInput,
  mine: readonly string[],
  opts: { includeToday?: boolean } = {},
): string[] {
  const written = new Set(mine);
  return journalWritableDates(window).filter(
    (date) => !written.has(date) && (opts.includeToday || date !== window.today),
  );
}

export async function loadWaitingOnMe(
  tripId: string,
  viewerId: string,
  opts: { includeToday?: boolean } = {},
): Promise<WaitingOnMe> {
  const [snacks, entries, window] = await Promise.all([
    db.snack.findMany({ where: { tripId, verdicts: { none: { authorId: viewerId } } }, select: { id: true } }),
    db.journalEntry.findMany({ where: { tripId, authorId: viewerId }, select: { date: true } }),
    loadJournalWindow(tripId),
  ]);
  return {
    snackIds: snacks.map((s) => s.id),
    journalDates: journalDatesToCatchUp(window, entries.map((e) => e.date), opts),
  };
}
