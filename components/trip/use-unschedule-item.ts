"use client";

import { unscheduleItem, scheduleItem, rescheduleItem } from "@/server/actions/items";
import { useUndoableAction } from "@/components/ui/use-undoable-action";

export interface UnscheduleIntent {
  itemId: string;
  itemTitle: string;
  /** Pre-mutation schedule, for the undo. */
  date: string;
  startTime: string | null;
  endTime: string | null;
  /** Decides the "unslotted" toast wording ("things to do" vs "Wishlist"). */
  hadStop: boolean;
}

/**
 * Unschedule with an Undo that mirrors `unscheduleItem`'s two modes:
 * "placement-removed" (a placed copy was deleted, its idea survives) re-places
 * a new copy via `scheduleItem(sourceItemId, …)`; "unslotted" restores the date
 * in place via `rescheduleItem`, never `scheduleItem`, which would copy it.
 */
export function useUnscheduleItem() {
  return useUndoableAction({
    persist: ({ itemId }: UnscheduleIntent) => unscheduleItem(itemId),
    undo: ({ itemId, date, startTime, endTime }, result) => {
      if (result.mode === "placement-removed") {
        if (!result.sourceItemId) throw new Error("Missing sourceItemId for placement-removed undo");
        return scheduleItem(result.sourceItemId, {
          date,
          ...(startTime ? { startTime } : {}),
          ...(endTime ? { endTime } : {}),
        });
      }
      return rescheduleItem(itemId, date);
    },
    done: ({ itemTitle, hadStop }, result) =>
      result.mode === "placement-removed"
        ? { title: "Removed from this plan", description: `${itemTitle} is still on the Wishlist` }
        : { title: hadStop ? "Moved to things to do" : "Moved to Wishlist" },
    failure: "Couldn’t unschedule.",
  });
}
