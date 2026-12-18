import type { WaitingOnMe } from "@/lib/waiting-on-me";
import type { OutboxItem } from "./types";

export function stillWaiting(
  waiting: WaitingOnMe,
  items: readonly OutboxItem[],
  userId: string,
  tripId: string,
): WaitingOnMe {
  const held = items.filter((item) => item.userId === userId && item.tripId === tripId);
  const snacks = new Set(held.flatMap((item) => (item.kind === "verdict" ? [item.snackId] : [])));
  const days = new Set(held.flatMap((item) => (item.kind === "journal" ? [item.date] : [])));
  return {
    snackIds: waiting.snackIds.filter((id) => !snacks.has(id)),
    journalDates: waiting.journalDates.filter((date) => !days.has(date)),
  };
}
