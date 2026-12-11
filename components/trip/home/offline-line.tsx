"use client";

import * as React from "react";
import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { OFFLINE_LINE_STALE_MS } from "@/lib/offline";
import { getServerStatus, getStatus, requestWarm, subscribe } from "@/lib/offline-status";
import { relativeTime } from "@/lib/relative-time";

const SAVED_LABEL = "Saved for offline";

const noopSubscribe = () => () => {};

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function OfflineLine({
  tripId,
  settingsHref,
  variant = "full",
  className,
}: {
  tripId: string;
  settingsHref: Route;
  variant?: "full" | "compact";
  className?: string;
}) {
  const hydrated = React.useSyncExternalStore(noopSubscribe, () => true, () => false);
  const status = React.useSyncExternalStore(subscribe, () => getStatus(tripId), getServerStatus);
  const online = React.useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (status.state !== "saved") return;
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [status.state]);

  const [controlled, setControlled] = React.useState(true);
  React.useEffect(() => {
    const update = () => setControlled("serviceWorker" in navigator && Boolean(navigator.serviceWorker.controller));
    update();
  }, []);

  if (!hydrated) return null;

  const saveButton = (label: string) => (
    <button
      type="button"
      disabled={!controlled || !online}
      onClick={() => requestWarm(tripId)}
      className="font-bold underline underline-offset-2 disabled:no-underline disabled:opacity-60"
    >
      {label}
    </button>
  );
  const saveNow = saveButton("Save now");
  const stale = status.savedAt !== null && now - status.savedAt > OFFLINE_LINE_STALE_MS;

  let body: React.ReactNode;
  if (variant === "compact") {
    if (status.state === "saving") body = "Saving…";
    else if (status.savedAt === null || stale) body = saveButton("Save for offline");
    else
      body = (
        <Link prefetch={false} href={settingsHref} className="underline-offset-2 hover:underline">
          <span aria-hidden="true">✓ </span>Saved<span className="sr-only"> for offline</span>
        </Link>
      );
  } else if (status.state === "saving") {
    body = "Saving for offline…";
  } else if (status.savedAt === null) {
    body = (
      <>
        Not saved for offline yet · {saveNow}
      </>
    );
  } else if (stale) {
    body = (
      <>
        {SAVED_LABEL} {relativeTime(new Date(status.savedAt), new Date(now))} · {saveNow}
      </>
    );
  } else {
    body = (
      <Link prefetch={false} href={settingsHref} className="underline-offset-2 hover:underline">
        {SAVED_LABEL} · {relativeTime(new Date(status.savedAt), new Date(now))}
      </Link>
    );
  }

  return (
    <p role="status" className={cn("text-meta font-semibold", className)}>
      {body}
    </p>
  );
}
