"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { LastTry } from "@/components/outbox/last-try";
import { OutboxChip } from "@/components/outbox/outbox-chip";
import { useOutbox } from "@/components/outbox/outbox-context";
import { cn } from "@/lib/cn";
import { waitingUnplanned } from "@/lib/outbox/merge-unplanned";
import type { UnplannedOutboxItem } from "@/lib/outbox/types";

export function WaitingUnplanned({ date, serverItemIds, className }: { date: string; serverItemIds: readonly string[]; className?: string }) {
  const { items, pruneSeen } = useOutbox();
  const waiting = waitingUnplanned(items, date, new Set(serverItemIds));

  React.useEffect(() => {
    pruneSeen(serverItemIds);
  }, [serverItemIds, items, pruneSeen]);

  if (waiting.length === 0) return null;
  return (
    <ul data-slot="waiting-unplanned" className={cn("flex flex-col gap-2.5", className)}>
      {waiting.map((item) => (
        <WaitingRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

function WaitingRow({ item }: { item: UnplannedOutboxItem }) {
  const outbox = useOutbox();
  const { confirm, dialog } = useConfirm();
  const [error, setError] = React.useState<string | null>(null);

  async function handleRetry() {
    setError(null);
    try {
      await outbox.retry(item.id);
    } catch {
      setError("Couldn’t try again just now. Try again.");
    }
  }

  async function handleDiscard() {
    const confirmed = await confirm({
      title: "Discard this?",
      description: "It hasn’t been sent, so it only leaves this phone.",
      confirmLabel: "Discard",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await outbox.discard(item.id);
    } catch {
      setError("Couldn’t discard that. Try again.");
    }
  }

  return (
    <li data-waiting-unplanned className="flex min-w-0 flex-col gap-2 rounded-md border-2 border-border bg-card p-3">
      {dialog}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <p className="min-w-0 break-words font-display text-title font-extrabold leading-tight text-foreground">{item.item.title}</p>
        <Badge variant="muted" className="shrink-0">Unplanned</Badge>
      </div>
      <OutboxChip item={item} className="self-start" />
      <LastTry item={item} />
      {item.status === "failed" ? <FormError>{item.error ?? undefined}</FormError> : null}
      <FormError>{error ?? undefined}</FormError>
      {item.status === "sent" ? null : (
        <div className="flex flex-wrap items-center gap-2">
          {item.status === "failed" ? (
            <Button variant="secondary" size="sm" onClick={handleRetry}>
              Try again
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={handleDiscard}>
            Discard
          </Button>
        </div>
      )}
    </li>
  );
}
