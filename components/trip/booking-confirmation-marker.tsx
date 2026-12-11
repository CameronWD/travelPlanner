"use client";

import * as React from "react";
import { setNothingToAttach } from "@/server/actions/booking-confirmation";
import { useUndoableAction } from "@/components/ui/use-undoable-action";
import type { ConfirmationKind } from "@/lib/booking-confirmation";

export function BookingConfirmationMarker({ kind, id }: { kind: ConfirmationKind; id: string }) {
  const { run, pending } = useUndoableAction<void>({
    persist: () => setNothingToAttach(kind, id, true),
    undo: () => setNothingToAttach(kind, id, false),
    done: () => ({ title: "Marked as no file needed" }),
  });

  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-muted-foreground">
      <span>No booking confirmation attached</span>
      <button
        type="button"
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={() => void run()}
        className="rounded-full border border-border px-2 py-0.5 font-semibold hover:bg-muted hover:text-foreground disabled:opacity-60"
      >
        No file needed
      </button>
    </p>
  );
}
