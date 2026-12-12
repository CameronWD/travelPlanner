"use client";

import { cn } from "@/lib/cn";
import type { OutboxStatus } from "@/lib/outbox/types";
import { updateApp } from "@/lib/stale-app";
import { SM_HIT } from "@/components/ui/touch-target";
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

const CHIP_BASE = "inline-flex items-center rounded-full border-2 px-2 py-0.5 text-caption font-extrabold leading-tight whitespace-nowrap";

export function OutboxChip({ status, className, plain }: { status: OutboxStatus; className?: string; plain?: boolean }) {
  const stale = useAppStale();
  const label = outboxStatusLabel(status, stale);
  if (!label) return null;
  if (stale && !plain && (status === "waiting" || status === "sending")) {
    return (
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          void updateApp();
        }}
        className={cn(CHIP_BASE, "border-foreground text-foreground", SM_HIT, className)}
      >
        {label}
      </button>
    );
  }
  return (
    <span
      className={cn(
        CHIP_BASE,
        status === "failed" ? "border-destructive text-destructive" : "border-border-soft border-dashed text-muted-foreground",
        className,
      )}
    >
      {label}
    </span>
  );
}
