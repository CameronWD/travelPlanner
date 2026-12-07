import type { OutboxItem } from "@/lib/outbox/types";

export type JournalOutboxItem = Extract<OutboxItem, { kind: "journal" }>;

export function waitingJournal(
  items: readonly OutboxItem[],
  date: string,
  serverIds: readonly string[] = [],
): JournalOutboxItem | null {
  const seen = new Set(serverIds);
  return items.find((item): item is JournalOutboxItem => item.kind === "journal" && item.date === date && !seen.has(item.id)) ?? null;
}
