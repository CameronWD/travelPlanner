"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { requestTripRefresh } from "@/lib/trip-refresh";

const STALE_AFTER_MS = 30_000;
export const GIVE_UP_AFTER_MS = 15_000;

const noopSubscribe = () => () => {};

// A failed refresh reloads the page; a reload into the same copy must not ask
// again, or a refusing server loops. Per tab, keyed on the render's stamp, and
// read only on a page's first ask: going back to Home in the app asks again.
const HOME_ASKED_KEY = "teepee:home-refresh-asked";
let firstAskInPage = true;

function askedBefore(storageKey: string, renderedAt: number): boolean {
  try {
    return sessionStorage.getItem(storageKey) === String(renderedAt);
  } catch {
    return false;
  }
}

function rememberAsked(storageKey: string, renderedAt: number) {
  try {
    sessionStorage.setItem(storageKey, String(renderedAt));
  } catch {}
}

export function HomeFreshness({ renderedAt, storageKey = HOME_ASKED_KEY }: { renderedAt: number; storageKey?: string }) {
  const [failedFor, setFailedFor] = useState<number | null>(null);
  const requestedFor = useRef<number | null>(null);
  const reloadedFor = useRef<number | null>(null);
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
    if (!stale) return;
    if (requestedFor.current !== renderedAt) {
      requestedFor.current = renderedAt;
      const reloaded = firstAskInPage && askedBefore(storageKey, renderedAt);
      firstAskInPage = false;
      if (reloaded) {
        reloadedFor.current = renderedAt;
      } else {
        rememberAsked(storageKey, renderedAt);
        requestTripRefresh();
      }
    }
    const timer = setTimeout(() => setFailedFor(renderedAt), reloadedFor.current === renderedAt ? 0 : GIVE_UP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [stale, renderedAt, storageKey]);

  if (!stale || offline) return null;
  return (
    <p role="status" className="mb-4 rounded-md border border-border bg-muted px-3 py-2 text-body text-foreground print:hidden">
      {failedFor === renderedAt ? "Couldn't update just now. Showing the copy you had." : "Updating…"}
    </p>
  );
}
