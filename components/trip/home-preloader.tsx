"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";

type FullPrefetch = (href: string, options: { kind: PrefetchKind; onInvalidate: () => void }) => void;

const PRELOAD_EVERY_MS = 5 * 60 * 1000;
const PRELOAD_AT_MOST_EVERY_MS = 30_000;

function mayPreload() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return document.visibilityState === "visible" && navigator.onLine !== false && connection?.saveData !== true;
}

export function HomePreloader({ homeHref }: { homeHref: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const onHome = pathname === homeHref;

  useEffect(() => {
    if (onHome) return;
    let cancelled = false;
    let lastAt = 0;
    const preload = () => {
      if (cancelled || !mayPreload() || Date.now() - lastAt < PRELOAD_AT_MOST_EVERY_MS) return;
      lastAt = Date.now();
      (router.prefetch as FullPrefetch)(homeHref, { kind: "full" as PrefetchKind, onInvalidate: preload });
    };
    const onVisible = () => {
      if (Date.now() - lastAt > PRELOAD_EVERY_MS) preload();
    };
    preload();
    const timer = setInterval(preload, PRELOAD_EVERY_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onHome, homeHref, router]);

  return null;
}
