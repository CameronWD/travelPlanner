/**
 * One day's Journal, grouped by author (spec K, ADR 0081).
 *
 * Each Traveller has at most one `JournalEntry` per day (ADR 0058), and every
 * entry carries its photo (ADR 0081), so an author "has something" on a day
 * exactly when they have an entry. The Journal page and the Day view both
 * group through here, so they can't drift (final review #1).
 */

export const JOURNAL_PHOTO_SELECT = {
  id: true,
  filename: true,
  mime: true,
  size: true,
  url: true,
  uploadedById: true,
  createdAt: true,
} as const;

export interface JournalAuthorSlot<E> {
  authorId: string;
  entry: E | null;
  isViewer: boolean;
}

/**
 * The viewer's slot comes first: whenever `includeViewerSlot` is set (the day
 * is writable, so the viewer gets an editor even with no entry), or when they
 * have an entry. Every other author with an entry follows, in `entries` order.
 */
export function groupJournalDayByAuthor<E extends { authorId: string }>({
  entries,
  viewerId,
  includeViewerSlot,
}: {
  entries: readonly E[];
  viewerId: string;
  includeViewerSlot: boolean;
}): JournalAuthorSlot<E>[] {
  const mine = entries.find((e) => e.authorId === viewerId) ?? null;
  const slots: JournalAuthorSlot<E>[] = [];
  if (includeViewerSlot || mine) slots.push({ authorId: viewerId, entry: mine, isViewer: true });
  for (const entry of entries) {
    if (entry.authorId !== viewerId) slots.push({ authorId: entry.authorId, entry, isViewer: false });
  }
  return slots;
}
