"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useNavigationPending } from "@/components/navigation/navigation-pending";
import { ListSkeleton } from "@/components/navigation/list-skeleton";
import { HomeSkeleton } from "@/components/trip/home/home-skeleton";
import { DaySlotSkeleton } from "@/components/trip/day/day-slot-skeleton";
import { skeletonFor, type SkeletonShape } from "@/lib/navigation/skeleton-for";

export const PENDING_SKELETON_DELAY_MS = 300;

export function usePendingSkeleton(): SkeletonShape | null {
  const pathname = usePathname() ?? "";
  const pending = useNavigationPending();
  const active = pending != null;

  // The delay runs once per stretch of pending navigations, not per target:
  // a second tap while a skeleton shows swaps the shape without the page
  // flashing back for another 300ms.
  const [delayPassed, setDelayPassed] = React.useState(false);
  const [seenActive, setSeenActive] = React.useState(active);
  if (seenActive !== active) {
    setSeenActive(active);
    setDelayPassed(false);
  }

  React.useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setDelayPassed(true), PENDING_SKELETON_DELAY_MS);
    return () => clearTimeout(t);
  }, [active]);

  return delayPassed && pending ? skeletonFor(pathname, pending.pathname) : null;
}

export function PendingSkeleton({ children }: { children: React.ReactNode }) {
  const shape = usePendingSkeleton();
  return (
    <>
      {shape === "home" ? <HomeSkeleton /> : shape === "day" ? <DaySlotSkeleton /> : shape === "list" ? <ListSkeleton /> : null}
      <div hidden={shape != null}>{children}</div>
    </>
  );
}
