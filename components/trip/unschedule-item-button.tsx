"use client";

import { CalendarX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUnscheduleItem } from "@/components/trip/use-unschedule-item";

export interface UnscheduleItemButtonProps {
  itemId: string;
  itemTitle: string;
  /** Pre-mutation schedule, for the undo. */
  date: string;
  startTime: string | null;
  endTime: string | null;
  /**
   * Whether the item had a stop assigned at the time of unscheduling — decides
   * the "unslotted" toast wording ("things to do" vs "Wishlist"). Derived from
   * the entry's `item.stopId` at the call site.
   */
  hadStop?: boolean;
}

/** The real, reachable Unschedule control for scheduled (day-view) item rows (P1-5). */
export function UnscheduleItemButton({
  itemId,
  itemTitle,
  date,
  startTime,
  endTime,
  hadStop = false,
}: UnscheduleItemButtonProps) {
  const unschedule = useUnscheduleItem();

  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 gap-1.5 px-2 text-meta text-muted-foreground hover:text-foreground"
      loading={unschedule.pending}
      onClick={() => void unschedule.run({ itemId, itemTitle, date, startTime, endTime, hadStop })}
      title="Unschedule"
    >
      <CalendarX className="size-3.5" aria-hidden="true" />
      {/* Icon-only below sm — the full label plus the title/category pill
          overflows a day-view item row at 320–374px viewports; the `title`
          attribute above keeps "Unschedule" as the accessible name either way. */}
      <span className="hidden sm:inline">Unschedule</span>
    </Button>
  );
}
