"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import type { Route } from "next";
import { addDays } from "@/lib/dates";
import { todayISOInZone, zonedWallTimeToInstant } from "@/lib/tz";
import { requestTripRefresh } from "@/lib/trip-refresh";
import { HomeSkeleton } from "@/components/trip/home/home-skeleton";
import { AppLink } from "@/components/navigation/app-link";

function subscribeToDay(zone: string, onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const armMidnight = () => {
    const midnight = zonedWallTimeToInstant(addDays(todayISOInZone(zone), 1), "00:00", zone).getTime();
    timer = setTimeout(() => {
      onChange();
      armMidnight();
    }, Math.max(midnight - Date.now(), 0));
  };
  armMidnight();
  window.addEventListener("pageshow", onChange);
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearTimeout(timer);
    window.removeEventListener("pageshow", onChange);
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

export function TomorrowDayGuard({ date, zone, dayHrefBase, children }: { date: string; zone: string; dayHrefBase: string; children: ReactNode }) {
  const subscribe = useCallback((onChange: () => void) => subscribeToDay(zone, onChange), [zone]);
  const realTomorrow = useSyncExternalStore(
    subscribe,
    () => addDays(todayISOInZone(zone), 1),
    () => date,
  );
  const offline = useSyncExternalStore(
    subscribe,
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
