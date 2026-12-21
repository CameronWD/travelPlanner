"use client";

import { Plus } from "lucide-react";
import { usePlanBody } from "./plan-body";

export function PlanAddStopButton() {
  const { actions } = usePlanBody();
  return (
    <button
      type="button"
      aria-label="Add a stop"
      onClick={actions.addStop}
      className="pressable grid size-11 place-items-center rounded-full border-2 border-border bg-foreground text-background shadow-pop shadow-pop-coral"
    >
      <Plus className="size-5" aria-hidden="true" />
    </button>
  );
}
