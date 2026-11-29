"use client";

import { usePathname } from "next/navigation";
import { isTripDayPath } from "@/components/shell/app-paths";
import { cn } from "@/lib/cn";

export function TopBarTripSlot() {
  const reserved = isTripDayPath(usePathname());
  return <div id="top-bar-trip-slot" className={cn("flex items-center gap-2.5", reserved ? "min-w-11 max-md:min-w-[6.25rem] max-md:justify-end" : "empty:hidden")} />;
}
