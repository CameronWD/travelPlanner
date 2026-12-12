"use client";

import { useContext, useState } from "react";
import { cn } from "@/lib/cn";
import { OutboxContext } from "@/components/outbox/outbox-context";
import { OutboxSheet } from "@/components/outbox/outbox-sheet";
import { useAppStale } from "@/components/stale-app/use-app-stale";
import { updateApp } from "@/lib/stale-app";

export function OutboxLine({ className }: { className?: string }) {
  const items = useContext(OutboxContext)?.items ?? [];
  const [open, setOpen] = useState(false);
  const stale = useAppStale();
  const failed = items.filter((item) => item.status === "failed").length;
  const waiting = items.filter((item) => item.status === "waiting" || item.status === "sending").length;
  if (failed === 0 && waiting === 0) return null;

  const updating = stale && failed === 0;

  return (
    <>
      <button
        type="button"
        onClick={updating ? () => void updateApp() : () => setOpen(true)}
        className={cn("text-meta font-semibold underline-offset-2 hover:underline", failed > 0 ? "text-destructive" : "text-muted-foreground", className)}
      >
        {failed > 0
          ? `${failed} couldn't send`
          : updating
            ? `${waiting} waiting. Tap to update the app.`
            : `${waiting} waiting to send`}
      </button>
      <OutboxSheet open={open} onOpenChange={setOpen} />
    </>
  );
}
