"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { keepVisit, newSinceLabel, touchVisit } from "@/lib/share/last-visit";

const KEEP_EVERY_MS = 60_000;

const BaselineContext = createContext<string | null>(null);

function createVisitStore(refKey: string) {
  let baseline: string | null = null;
  const listeners = new Set<() => void>();
  const touch = () => {
    const next = touchVisit(refKey)?.baseline ?? null;
    if (next === baseline) return;
    baseline = next;
    listeners.forEach((l) => l());
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      touch();
      const onVisible = () => {
        if (document.visibilityState === "visible") touch();
      };
      const keep = () => keepVisit(refKey);
      const keeper = setInterval(() => {
        if (document.visibilityState === "visible") touch();
      }, KEEP_EVERY_MS);
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("pagehide", keep);
      return () => {
        listeners.delete(listener);
        clearInterval(keeper);
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("pagehide", keep);
      };
    },
    getSnapshot: () => baseline,
    getServerSnapshot: () => null,
  };
}

export function ShareVisitProvider({ refKey, children }: { refKey: string; children: ReactNode }) {
  const [store] = useState(() => createVisitStore(refKey));
  const baseline = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  return <BaselineContext.Provider value={baseline}>{children}</BaselineContext.Provider>;
}

export function NewTag({ createdAt }: { createdAt: string }) {
  const baseline = useContext(BaselineContext);
  if (!baseline || createdAt <= baseline) return null;
  return (
    <span
      data-slot="share-new"
      className="inline-flex shrink-0 whitespace-nowrap rounded-full border-2 border-border bg-coral px-2 py-px text-caption font-extrabold uppercase tracking-[0.08em] text-on-accent"
    >
      New
    </span>
  );
}

export function NewCount({ createdAts }: { createdAts: string[] }) {
  const baseline = useContext(BaselineContext);
  if (!baseline) return null;
  const count = createdAts.filter((c) => c > baseline).length;
  if (count === 0) return null;
  return <span data-slot="share-new-count">{newSinceLabel(count, baseline, new Date())}</span>;
}

const REFRESH_MIN_GAP_MS = 60_000;
const REFRESH_EVERY_MS = 300_000;

export function ShareRefresh() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      last = Date.now();
      router.refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= REFRESH_MIN_GAP_MS) refresh();
    };
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, REFRESH_EVERY_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);
  return null;
}
