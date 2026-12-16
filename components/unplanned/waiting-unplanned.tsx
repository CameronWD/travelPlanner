"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { LastTry } from "@/components/outbox/last-try";
import { OutboxChip } from "@/components/outbox/outbox-chip";
import { useOutbox } from "@/components/outbox/outbox-context";
import { SM_HIT } from "@/components/ui/touch-target";
import { TimeGutter, dayRowLayout, tileSize } from "@/components/trip/timeline-tile";
import { cn } from "@/lib/cn";
import { waitingUnplanned } from "@/lib/outbox/merge-unplanned";
import type { UnplannedOutboxItem } from "@/lib/outbox/types";

export function WaitingUnplanned({
  date,
  serverItemIds,
  anyTimeLabel = false,
  large = false,
  className,
}: {
  date: string;
  serverItemIds: readonly string[];
  anyTimeLabel?: boolean;
  large?: boolean;
  className?: string;
}) {
  const { items, pruneSeen } = useOutbox();
  const waiting = waitingUnplanned(items, date, new Set(serverItemIds));

  React.useEffect(() => {
    pruneSeen(serverItemIds);
  }, [serverItemIds, items, pruneSeen]);

  if (waiting.length === 0) return null;
  const list = (
    <ul data-slot="waiting-unplanned" className="flex flex-col">
      {waiting.map((item, i) => (
        <WaitingRow key={item.id} item={item} large={large} underLabel={anyTimeLabel && i === 0} />
      ))}
    </ul>
  );
  return (
    <div className={className}>
      {anyTimeLabel ? (
        <div className={cn("flex flex-col border-t-2 border-border-soft pt-2.5", !large && "border-dotted")}>
          <p className="text-label text-muted-foreground">Any time</p>
          {list}
        </div>
      ) : (
        list
      )}
    </div>
  );
}

function WaitingRow({ item, large, underLabel }: { item: UnplannedOutboxItem; large: boolean; underLabel: boolean }) {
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
    <li data-waiting-unplanned className={cn("flex min-w-0 border-t-2 border-border-soft", dayRowLayout(large, true), underLabel && "border-t-0 pt-1.5")}>
      {dialog}
      <TimeGutter large={large} />
      <span aria-hidden="true" className={cn("shrink-0", tileSize(large))} />
      <div className="min-w-0 flex-1">
      <p className="min-w-0 break-words text-body font-semibold leading-tight text-foreground">{item.item.title}</p>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta font-semibold text-muted-foreground">
        <Badge variant="muted" className="shrink-0">Unplanned</Badge>
        <OutboxChip item={item} />
        <LastTry item={item} />
        {item.status === "sent" ? null : (
          <>
            {item.status === "failed" ? (
              <Button variant="secondary" size="sm" className={SM_HIT} onClick={handleRetry}>
                Try again
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" className={SM_HIT} onClick={handleDiscard}>
              Discard
            </Button>
          </>
        )}
      </div>
      {item.status === "failed" ? <FormError>{item.error ?? undefined}</FormError> : null}
      <FormError>{error ?? undefined}</FormError>
      </div>
    </li>
  );
}
