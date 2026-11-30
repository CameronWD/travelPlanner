"use client";

import { usePathname } from "next/navigation";
import { isTripDayPath } from "@/components/shell/app-paths";
import { cn } from "@/lib/cn";

export function TopBarTripSlot() {
  const reserved = isTripDayPath(usePathname());
  return (
    <div
      id="top-bar-trip-slot"
      data-top-bar-slot={reserved ? "day" : undefined}
      className={cn("flex items-center gap-2", reserved ? "min-w-11 max-md:min-w-24 max-md:justify-end" : "empty:hidden")}
    />
  );
}
