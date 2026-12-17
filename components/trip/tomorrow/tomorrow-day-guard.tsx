"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Route } from "next";
import { addDays } from "@/lib/dates";
import { todayISOInZone, zonedWallTimeToInstant } from "@/lib/tz";
import { requestTripRefresh } from "@/lib/trip-refresh";
import { HomeSkeleton } from "@/components/trip/home/home-skeleton";
import { GIVE_UP_AFTER_MS } from "@/components/trip/home/home-freshness";
import { AppLink } from "@/components/navigation/app-link";

function subscribeToDay(zone: string, onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const armMidnight = () => {
    const wait = zonedWallTimeToInstant(addDays(todayISOInZone(zone), 1), "00:00", zone).getTime() - Date.now();
    // Where a DST gap starts at local midnight, "00:00" resolves to 23:00 the day before.
    timer = setTimeout(() => {
      onChange();
      armMidnight();
    }, wait > 0 ? wait : 60_000);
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

export function TomorrowDayGuard({
  date,
  zone,
  dayHrefBase,
  endDate,
  homeHref,
  freshness,
  children,
}: {
  date: string;
  zone: string;
  dayHrefBase: string;
  endDate: string;
  homeHref: string;
  freshness?: ReactNode;
  children: ReactNode;
}) {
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
  const [gaveUpFor, setGaveUpFor] = useState<string | null>(null);

  useEffect(() => {
    if (stillTomorrow || offline) return;
    if (requestedFor.current !== date) {
      requestedFor.current = date;
      requestTripRefresh();
    }
    const timer = setTimeout(() => setGaveUpFor(date), GIVE_UP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [stillTomorrow, offline, date]);

  if (stillTomorrow) {
    return (
      <>
        {freshness}
        {children}
      </>
    );
  }
  if (!offline && gaveUpFor !== date) return <HomeSkeleton />;
  const pastTheTrip = realTomorrow > endDate;
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-body text-foreground">
      <p>This saved copy is from an earlier day.</p>
      <AppLink href={(pastTheTrip ? homeHref : `${dayHrefBase}/${realTomorrow}`) as Route} className="font-bold underline">
        {pastTheTrip ? "Back to the trip" : "Open the full day"}
      </AppLink>
    </div>
  );
}
