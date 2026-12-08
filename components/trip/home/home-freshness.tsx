"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { requestTripRefresh } from "@/lib/trip-refresh";

const STALE_AFTER_MS = 30_000;
const GIVE_UP_AFTER_MS = 15_000;

const noopSubscribe = () => () => {};

export function HomeFreshness({ renderedAt }: { renderedAt: number }) {
  const [failedFor, setFailedFor] = useState<number | null>(null);
  const requestedFor = useRef<number | null>(null);
  const stale = useSyncExternalStore(
    noopSubscribe,
    () => Date.now() - renderedAt > STALE_AFTER_MS,
    () => false,
  );
  const offline = useSyncExternalStore(
    noopSubscribe,
    () => navigator.onLine === false,
    () => false,
  );

  useEffect(() => {
    if (!stale || requestedFor.current === renderedAt) return;
    requestedFor.current = renderedAt;
    requestTripRefresh();
    const timer = setTimeout(() => setFailedFor(renderedAt), GIVE_UP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [stale, renderedAt]);

  if (!stale || offline) return null;
  return (
    <p role="status" className="mb-4 rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground print:hidden">
      {failedFor === renderedAt ? "Couldn't update just now. Showing the copy you had." : "Updating…"}
    </p>
  );
}
