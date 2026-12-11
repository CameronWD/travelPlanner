"use client";

import { useSyncExternalStore } from "react";

const marks = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markTripRead(tripId: string, readAt: string): void {
  const current = marks.get(tripId);
  if (current !== undefined && new Date(current).getTime() >= new Date(readAt).getTime()) return;
  marks.set(tripId, readAt);
  for (const listener of listeners) listener();
}

export function resetUnreadStoreForTests(): void {
  marks.clear();
  for (const listener of listeners) listener();
}

export function useShownUnread(
  tripId: string,
  unreadCount: number,
  newestAt: Date | string | null,
): number {
  const readAt = useSyncExternalStore(
    subscribe,
    () => marks.get(tripId),
    () => undefined,
  );
  if (readAt === undefined) return unreadCount;
  if (newestAt === null || new Date(newestAt).getTime() <= new Date(readAt).getTime()) return 0;
  return unreadCount;
}
