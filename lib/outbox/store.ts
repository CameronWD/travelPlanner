import type { OutboxItem } from "@/lib/outbox/types";

export interface OutboxStore {
  listFor(userId: string, tripId: string): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  remove(id: string): Promise<void>;
}

export class PhotoNotKeptError extends Error {}

export function byCreatedAt(a: OutboxItem, b: OutboxItem): number {
  return a.createdAt - b.createdAt;
}

export function createMemoryOutboxStore(): OutboxStore {
  const items = new Map<string, OutboxItem>();
  return {
    async listFor(userId, tripId) {
      return [...items.values()]
        .filter((item) => item.userId === userId && item.tripId === tripId)
        .sort(byCreatedAt)
        .map((item) => ({ ...item }));
    },
    async put(item) {
      items.set(item.id, { ...item });
    },
    async remove(id) {
      items.delete(id);
    },
  };
}
