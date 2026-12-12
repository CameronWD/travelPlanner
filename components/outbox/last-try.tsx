"use client";

import { cn } from "@/lib/cn";
import type { OutboxItem } from "@/lib/outbox/types";
import { useAppStale } from "@/components/stale-app/use-app-stale";

export function LastTry({ item, className }: { item: OutboxItem; className?: string }) {
  const stale = useAppStale();
  if (stale || !item.error || (item.status !== "waiting" && item.status !== "sending")) return null;
  return <p className={cn("min-w-0 break-words text-meta text-muted-foreground", className)}>Last try: {item.error}</p>;
}
