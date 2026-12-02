"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { recordUsageAction } from "@/lib/usage/client";

export function WeatherOpener({ mini, full }: { mini: ReactNode; full: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      {open ? full : mini}
      <button
        type="button"
        aria-expanded={open}
        aria-label="Weather details"
        onClick={() => {
          if (!open) recordUsageAction("weather-detail-opened");
          setOpen((o) => !o);
        }}
        className={cn(
          "absolute inset-0 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring",
          open ? "rounded-[20px]" : "rounded-[18px]",
        )}
      />
    </div>
  );
}
