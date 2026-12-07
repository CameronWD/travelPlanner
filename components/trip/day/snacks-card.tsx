"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { SnackCard } from "@/components/snacks/snack-card";
import { PendingSnackCard } from "@/components/snacks/pending-snack-card";
import { useOutbox } from "@/components/outbox/outbox-context";
import { snackServerIds, waitingSnacks } from "@/lib/outbox/merge";
import type { DayViewData } from "@/lib/day-view-loader";

export function SnacksCard({
  tripId,
  date,
  snacks,
  className,
}: {
  tripId: string;
  date: string;
  snacks: DayViewData["snacks"];
  className?: string;
}) {
  const { items, pruneSeen } = useOutbox();
  const serverIds = React.useMemo(() => snackServerIds(snacks.items, items), [snacks.items, items]);
  React.useEffect(() => pruneSeen(serverIds), [serverIds, pruneSeen]);
  const waiting = waitingSnacks(items, date, new Set(serverIds));

  if (snacks.items.length === 0 && waiting.length === 0) return null;
  const stopOptionsByDate = { [date]: snacks.stopOptions };
  return (
    <section
      data-snacks
      aria-labelledby={`snacks-heading-${date}`}
      className={cn("flex flex-col gap-3 rounded-[20px] border-2 border-border bg-card p-4 shadow-hard-2 md:rounded-3xl md:px-6 md:py-[22px] md:shadow-hard-3", className)}
    >
      <h2 id={`snacks-heading-${date}`} className="font-display text-[22px] font-extrabold tracking-[-0.02em] text-foreground">
        Snacks
      </h2>
      <div className="flex flex-col gap-2.5">
        {waiting.map((item) => (
          <PendingSnackCard key={item.id} item={item} tripId={tripId} dates={[date]} stopOptionsByDate={stopOptionsByDate} />
        ))}
        {snacks.items.map((snack) => (
          <SnackCard key={snack.id} tripId={tripId} snack={snack} dates={[date]} stopOptionsByDate={stopOptionsByDate} />
        ))}
      </div>
    </section>
  );
}
