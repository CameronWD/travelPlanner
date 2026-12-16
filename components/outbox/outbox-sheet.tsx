"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useOutbox } from "@/components/outbox/outbox-context";
import { LastTry } from "@/components/outbox/last-try";
import { OutboxChip } from "@/components/outbox/outbox-chip";
import { useOnlineStatus } from "@/components/ui/use-online-status";
import { useAppStale } from "@/components/stale-app/use-app-stale";
import { StaleAppNotice } from "@/components/stale-app/stale-app-notice";
import { SKIPPED_VERDICT } from "@/components/snacks/score-chip";
import { formatDayLabel } from "@/lib/dates";
import { photoUnreadable, type OutboxItem } from "@/lib/outbox/types";

function describe(item: OutboxItem): { title: string; detail: string } {
  switch (item.kind) {
    case "snack":
      return { title: item.snack.name, detail: `Snack · ${formatDayLabel(item.snack.date)}` };
    case "journal":
      return { title: item.caption || "Photo of the day", detail: `Journal · ${formatDayLabel(item.date)}` };
    case "verdict":
      return { title: `Your Verdict: ${item.score === null ? SKIPPED_VERDICT : `${item.score}/10`}`, detail: "Verdict" };
    case "unplanned":
      return { title: item.item.title, detail: `Unplanned · ${formatDayLabel(item.item.date)}` };
  }
}

export function OutboxSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { items, retry, discard, sendNow } = useOutbox();
  const stale = useAppStale();
  const online = useOnlineStatus();
  const { confirm, dialog } = useConfirm();
  const shown = items.filter((item) => item.status !== "sent");

  async function confirmDiscard(item: OutboxItem) {
    const ok = await confirm({
      title: "Discard this?",
      description: "It hasn't been sent, so it will be gone for good.",
      confirmLabel: "Discard it",
      destructive: true,
    });
    if (!ok) return;
    try {
      await discard(item.id);
    } catch {}
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Outbox</DialogTitle>
          </DialogHeader>
          {shown.length === 0 ? (
            <p className="text-body text-muted-foreground">All sent.</p>
          ) : (
            <>
            {shown.some((item) => item.status === "waiting" || item.status === "sending") && <StaleAppNotice />}
            {online && !stale && shown.some((item) => item.status === "waiting") && (
              <Button size="sm" variant="secondary" className="self-start" onClick={sendNow}>
                Try now
              </Button>
            )}
            <ul className="flex flex-col gap-3">
              {shown.map((item) => {
                const { title, detail } = describe(item);
                return (
                  <li key={item.id} className="flex flex-col gap-1.5 rounded-md border-2 border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-body font-bold text-foreground">{title}</p>
                        <p className="text-meta text-muted-foreground">{detail}</p>
                      </div>
                      <OutboxChip item={item} />
                    </div>
                    <LastTry item={item} />
                    {item.status === "failed" && item.error && <p className="text-meta font-semibold text-destructive">{item.error}</p>}
                    {item.status === "failed" && photoUnreadable(item) && (
                      <p className="text-meta text-muted-foreground">Open it to pick the photo again, or discard it.</p>
                    )}
                    {(item.status === "failed" || item.status === "waiting") && (
                      <div className="flex gap-2">
                        {item.status === "failed" && !photoUnreadable(item) && (
                          <Button size="sm" variant="secondary" onClick={() => void retry(item.id)}>
                            Try again
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => void confirmDiscard(item)}>
                          Discard
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            </>
          )}
        </DialogContent>
      </Dialog>
      {dialog}
    </>
  );
}
