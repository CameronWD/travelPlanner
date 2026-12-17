"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";

type FullPrefetch = (href: string, options: { kind: PrefetchKind }) => void;

const PRELOAD_EVERY_MS = 5 * 60 * 1000;
const PRELOAD_AT_MOST_EVERY_MS = 30_000;

function mayPreload() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return document.visibilityState === "visible" && navigator.onLine !== false && connection?.saveData !== true;
}

export function HomePreloader({ hrefs }: { hrefs: string[] }) {
  const pathname = usePathname();
  return hrefs.map((href) => <Preload key={href} href={href} active={pathname !== href} />);
}

function Preload({ href, active }: { href: string; active: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let lastAt = 0;
    const preload = () => {
      if (cancelled || !mayPreload() || Date.now() - lastAt < PRELOAD_AT_MOST_EVERY_MS) return;
      lastAt = Date.now();
      (router.prefetch as FullPrefetch)(href, { kind: "full" as PrefetchKind });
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
  }, [active, href, router]);

  return null;
}
