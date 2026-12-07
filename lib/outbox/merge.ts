import type { OutboxItem, OutboxStatus } from "@/lib/outbox/types";
import type { SnackView } from "@/lib/snacks";

type SnackItem = Extract<OutboxItem, { kind: "snack" }>;
type JournalItem = Extract<OutboxItem, { kind: "journal" }>;

const NONE: ReadonlySet<string> = new Set();

// Keyed by user too: the store is one IndexedDB table for every user on the phone.
export const verdictItemId = (userId: string, snackId: string) => `verdict-${userId}-${snackId}`;

export function waitingSnacks(items: OutboxItem[], date?: string, serverIds: ReadonlySet<string> = NONE): SnackItem[] {
  return items.filter(
    (item): item is SnackItem => item.kind === "snack" && (date === undefined || item.snack.date === date) && !serverIds.has(item.id),
  );
}

export function waitingVerdict(
  items: OutboxItem[],
  snackId: string,
  serverIds: ReadonlySet<string> = NONE,
): { score: number; comment: string; status: OutboxStatus } | null {
  const shown = items.filter((item) => !serverIds.has(item.id));
  const standalone = shown.find((item) => item.kind === "verdict" && item.snackId === snackId);
  if (standalone?.kind === "verdict") return { score: standalone.score, comment: standalone.comment, status: standalone.status };
  const own = shown.find((item) => item.kind === "snack" && item.id === snackId);
  return own?.kind === "snack" && own.verdict ? { ...own.verdict, status: own.status } : null;
}

export function waitingJournal(items: OutboxItem[], date: string, serverIds: ReadonlySet<string> = NONE): JournalItem | null {
  return items.find((item): item is JournalItem => item.kind === "journal" && item.date === date && !serverIds.has(item.id)) ?? null;
}

// A changed Verdict counts as seen only once the server shows the new score: the old one stays in the
// page's data until the refresh after the send lands.
export function snackServerIds(snacks: readonly SnackView[], items: OutboxItem[]): string[] {
  const byId = new Map(snacks.map((s) => [s.id, s]));
  const seenVerdicts = items.flatMap((item) => {
    if (item.kind !== "verdict") return [];
    const mine = byId.get(item.snackId)?.myVerdict;
    return mine && mine.score === item.score && mine.comment === item.comment.trim() ? [item.id] : [];
  });
  return [...byId.keys(), ...seenVerdicts];
}
