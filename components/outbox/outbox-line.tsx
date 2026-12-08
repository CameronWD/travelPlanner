"use client";

import { useContext, useState } from "react";
import { cn } from "@/lib/cn";
import { OutboxContext } from "@/components/outbox/outbox-context";
import { OutboxSheet } from "@/components/outbox/outbox-sheet";

export function OutboxLine({ className }: { className?: string }) {
  const items = useContext(OutboxContext)?.items ?? [];
  const [open, setOpen] = useState(false);
  const failed = items.filter((item) => item.status === "failed").length;
  const waiting = items.filter((item) => item.status === "waiting" || item.status === "sending").length;
  if (failed === 0 && waiting === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("text-meta font-semibold underline-offset-2 hover:underline", failed > 0 ? "text-destructive" : "text-muted-foreground", className)}
      >
        {failed > 0 ? `${failed} couldn't send` : `${waiting} waiting to send`}
      </button>
      <OutboxSheet open={open} onOpenChange={setOpen} />
    </>
  );
}
