"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { addDays } from "@/lib/dates";
import { todayISOInZone } from "@/lib/tz";
import { requestTripRefresh } from "@/lib/trip-refresh";
import { HomeSkeleton } from "@/components/trip/home/home-skeleton";

const noopSubscribe = () => () => {};

export function TomorrowDayGuard({ date, zone, children }: { date: string; zone: string; children: ReactNode }) {
  const stillTomorrow = useSyncExternalStore(
    noopSubscribe,
    () => addDays(todayISOInZone(zone), 1) === date,
    () => true,
  );
  const requestedFor = useRef<string | null>(null);

  useEffect(() => {
    if (stillTomorrow || requestedFor.current === date) return;
    requestedFor.current = date;
    requestTripRefresh();
  }, [stillTomorrow, date]);

  if (!stillTomorrow) return <HomeSkeleton />;
  return children;
}
