"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { recordUsageAction } from "@/lib/usage/client";

export function WeatherOpener({ summary, mini, full }: { summary: string; mini: ReactNode; full: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={`Weather: ${summary}. ${open ? "Hide" : "Show"} details`}
      onClick={() => {
        if (!open) recordUsageAction("weather-detail-opened");
        setOpen((o) => !o);
      }}
      className={cn(
        "block w-full text-left focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring",
        open ? "rounded-[20px]" : "rounded-[18px]",
      )}
    >
      {open ? full : mini}
    </button>
  );
}
