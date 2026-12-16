import { byCreatedAt } from "@/lib/outbox/store";
import type { OutboxItem, UnplannedOutboxItem } from "@/lib/outbox/types";

export function waitingUnplanned(items: readonly OutboxItem[], date: string, serverIds: ReadonlySet<string>): UnplannedOutboxItem[] {
  return items
    .filter((item): item is UnplannedOutboxItem => item.kind === "unplanned" && item.item.date === date && !serverIds.has(item.id))
    .sort(byCreatedAt);
}
