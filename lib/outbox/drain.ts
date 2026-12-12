import { failureReason } from "@/lib/outbox/failure-reason";
import type { OutboxStore } from "@/lib/outbox/store";
import type { OutboxItem, SendResult } from "@/lib/outbox/types";

export function backoffMs(attempts: number): number {
  return Math.min(5_000 * 2 ** (attempts - 1), 300_000);
}

// "sending" is pending too: it is what a drain cut off by a closed tab leaves behind.
function isPending(item: OutboxItem): boolean {
  return item.status === "waiting" || item.status === "sending";
}

export async function drainOutbox(opts: {
  store: OutboxStore;
  userId: string;
  tripId: string;
  now: () => number;
  send: (item: OutboxItem) => Promise<SendResult>;
}): Promise<{ sent: string[]; failed: string[]; blocked: boolean; stale: boolean }> {
  const { store, userId, tripId, now, send } = opts;
  const sent: string[] = [];
  const failed: string[] = [];

  for (;;) {
    // Re-read each turn so an item edited while an earlier one was sending goes out as edited.
    const next = (await store.listFor(userId, tripId)).find(isPending);
    if (!next) return { sent, failed, blocked: false, stale: false };
    // A backing-off item holds back everything after it, so the Outbox never sends out of order.
    if (next.nextAttemptAt > now()) return { sent, failed, blocked: true, stale: false };

    const sending: OutboxItem = { ...next, status: "sending" };
    await store.put(sending);

    let result: SendResult | null = null;
    let thrown: unknown;
    try {
      result = await send(sending);
    } catch (error) {
      thrown = error;
    }

    // The item may have been discarded or edited while its send was in flight; settle the current copy.
    const current = (await store.listFor(userId, tripId)).find((item) => item.id === next.id);

    if (!result) {
      if (current) {
        const attempts = current.attempts + 1;
        await store.put({
          ...current,
          status: "waiting",
          attempts,
          error: failureReason(thrown),
          nextAttemptAt: now() + backoffMs(attempts),
        });
      }
      return { sent, failed, blocked: true, stale: false };
    }

    if ("stale" in result) {
      if (current) await store.put({ ...current, status: "waiting" });
      return { sent, failed, blocked: true, stale: true };
    }

    if (result.ok) {
      if (current) await store.put({ ...current, status: "sent", error: null, sentAt: now() });
      sent.push(next.id);
    } else {
      if (current) await store.put({ ...current, status: "failed", error: result.message });
      failed.push(next.id);
    }
  }
}
