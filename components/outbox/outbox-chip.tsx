"use client";

import { cn } from "@/lib/cn";
import type { OutboxItem } from "@/lib/outbox/types";
import { updateApp } from "@/lib/stale-app";
import { SM_HIT } from "@/components/ui/touch-target";
import { useOnlineStatus } from "@/components/ui/use-online-status";
import { useAppStale } from "@/components/stale-app/use-app-stale";

type Marked = Pick<OutboxItem, "status" | "error">;

const STALE_LABEL = "Needs app update";

export function outboxStatusLabel(item: Marked, opts: { stale?: boolean; online?: boolean } = {}): string | null {
  const { stale = false, online = true } = opts;
  if (item.status === "sent") return null;
  if (item.status === "failed") return "Couldn't send";
  if (stale) return STALE_LABEL;
  if (item.status === "sending") return "Sending…";
  if (!online) return "Waiting for signal";
  return item.error ? "Trying again soon" : "In queue";
}

const CHIP_BASE = "inline-flex items-center rounded-full border-2 px-2 py-0.5 text-caption font-extrabold leading-tight whitespace-nowrap";

export function OutboxChip({ item, className, plain }: { item: Marked; className?: string; plain?: boolean }) {
  const stale = useAppStale();
  const online = useOnlineStatus();
  const { status } = item;
  const label = outboxStatusLabel(item, { stale, online });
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
