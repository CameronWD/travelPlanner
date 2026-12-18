"use client";

import * as React from "react";
import { useOutbox } from "@/components/outbox/outbox-context";
import { stillWaiting } from "@/lib/outbox/merge-waiting";
import type { WaitingOnMe } from "@/lib/waiting-on-me";

interface WaitingCounts {
  snacks: number;
  journalDays: number;
}

const NONE: WaitingCounts = { snacks: 0, journalDays: 0 };
const EMPTY: WaitingOnMe = { snackIds: [], journalDates: [] };

const WaitingContext = React.createContext<WaitingCounts>(NONE);

export function useWaiting(): WaitingCounts {
  return React.useContext(WaitingContext);
}

// `stamp` changes on every trip layout render, which is when what is waiting can have changed.
export function WaitingProvider({ tripId, stamp, children }: { tripId: string; stamp: number; children: React.ReactNode }) {
  const { userId, items } = useOutbox();
  const [last, setLast] = React.useState<{ tripId: string; waiting: WaitingOnMe } | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/trips/${encodeURIComponent(tripId)}/waiting`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<WaitingOnMe>) : null))
      .then((waiting) => {
        if (waiting) setLast({ tripId, waiting });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [tripId, stamp]);

  const waiting = stillWaiting(last && last.tripId === tripId ? last.waiting : EMPTY, items, userId, tripId);
  const value = React.useMemo(
    () => ({ snacks: waiting.snackIds.length, journalDays: waiting.journalDates.length }),
    [waiting.snackIds.length, waiting.journalDates.length],
  );

  return <WaitingContext.Provider value={value}>{children}</WaitingContext.Provider>;
}
