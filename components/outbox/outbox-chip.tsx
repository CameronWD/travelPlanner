"use client";

import { cn } from "@/lib/cn";
import type { OutboxStatus } from "@/lib/outbox/types";
import { useAppStale } from "@/components/stale-app/use-app-stale";

const LABEL: Record<OutboxStatus, string | null> = {
  sending: "Sending…",
  waiting: "Waiting for signal",
  failed: "Couldn't send",
  sent: null,
};

const STALE_LABEL = "Needs app update";

export function outboxStatusLabel(status: OutboxStatus, stale = false): string | null {
  if (stale && (status === "waiting" || status === "sending")) return STALE_LABEL;
  return LABEL[status];
}

export function OutboxChip({ status, className }: { status: OutboxStatus; className?: string }) {
  const stale = useAppStale();
  const label = outboxStatusLabel(status, stale);
  if (!label) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border-2 px-2 py-0.5 text-caption font-extrabold leading-tight whitespace-nowrap",
        status === "failed" ? "border-destructive text-destructive" : "border-border-soft border-dashed text-muted-foreground",
        className,
      )}
    >
      {label}
    </span>
  );
}
