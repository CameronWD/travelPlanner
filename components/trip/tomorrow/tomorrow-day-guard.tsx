"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import type { Route } from "next";
import { addDays } from "@/lib/dates";
import { todayISOInZone } from "@/lib/tz";
import { requestTripRefresh } from "@/lib/trip-refresh";
import { HomeSkeleton } from "@/components/trip/home/home-skeleton";
import { AppLink } from "@/components/navigation/app-link";

const noopSubscribe = () => () => {};

export function TomorrowDayGuard({ date, zone, dayHrefBase, children }: { date: string; zone: string; dayHrefBase: string; children: ReactNode }) {
  const realTomorrow = useSyncExternalStore(
    noopSubscribe,
    () => addDays(todayISOInZone(zone), 1),
    () => date,
  );
  const offline = useSyncExternalStore(
    noopSubscribe,
    () => navigator.onLine === false,
    () => false,
  );
  const stillTomorrow = realTomorrow === date;
  const requestedFor = useRef<string | null>(null);

  useEffect(() => {
    if (stillTomorrow || offline || requestedFor.current === date) return;
    requestedFor.current = date;
    requestTripRefresh();
  }, [stillTomorrow, offline, date]);

  if (stillTomorrow) return children;
  if (!offline) return <HomeSkeleton />;
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-body text-foreground">
      <p>This saved copy is from an earlier day.</p>
      <AppLink href={`${dayHrefBase}/${realTomorrow}` as Route} className="font-bold underline">
        Open the full day
      </AppLink>
    </div>
  );
}
