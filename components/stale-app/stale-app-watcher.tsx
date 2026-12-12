"use client";

import { useEffect, useRef } from "react";
import { OPEN_DIALOG } from "@/components/trip/trip-refresher";
import { isAppStale, readAutoUpdateAt, shouldAutoUpdate, stampAutoUpdate, subscribeAppStale, updateApp } from "@/lib/stale-app";

export function StaleAppWatcher() {
  const frontAt = useRef(0);

  useEffect(() => {
    frontAt.current = Date.now();

    function evaluate() {
      const lastAutoAt = readAutoUpdateAt();
      if (lastAutoAt === "blocked") return;
      const now = Date.now();
      const go = shouldAutoUpdate({
        stale: isAppStale(),
        visible: document.visibilityState === "visible",
        online: navigator.onLine !== false,
        now,
        frontAt: frontAt.current,
        lastAutoAt,
      });
      if (go && document.querySelector(OPEN_DIALOG) === null && stampAutoUpdate(now)) void updateApp();
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") frontAt.current = Date.now();
      evaluate();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    const unsubscribe = subscribeAppStale(evaluate);
    evaluate();
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unsubscribe();
    };
  }, []);

  return null;
}
