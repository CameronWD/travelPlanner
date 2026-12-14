"use client";

import { createContext, useContext } from "react";
import type { OutboxItem } from "@/lib/outbox/types";

export interface Outbox {
  userId: string;
  items: OutboxItem[];
  enqueue(item: OutboxItem): Promise<void>;
  update(item: OutboxItem): Promise<void>;
  discard(id: string): Promise<void>;
  retry(id: string): Promise<void>;
  sendNow(): void;
  pruneSeen(serverIds: readonly string[]): void;
}

export const OutboxContext = createContext<Outbox | null>(null);

export function useOutbox(): Outbox {
  const outbox = useContext(OutboxContext);
  if (!outbox) throw new Error("useOutbox needs an OutboxProvider");
  return outbox;
}
