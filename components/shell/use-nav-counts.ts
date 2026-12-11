"use client";

import * as React from "react";
import { useMediaQuery } from "@/components/ui/use-media-query";
import type { SidebarNavCounts } from "@/components/shell/sidebar-nav";

const SIDEBAR_SHOWN = "(min-width: 1280px)";
const EMPTY: SidebarNavCounts = {};

// `stamp` changes on every trip layout render, which is when the counts can have changed.
export function useNavCounts(tripId: string | null, stamp: number | null): SidebarNavCounts {
  const shown = useMediaQuery(SIDEBAR_SHOWN) === true;
  const [last, setLast] = React.useState<{ tripId: string; counts: SidebarNavCounts } | null>(null);

  React.useEffect(() => {
    if (!shown || !tripId) return;
    const controller = new AbortController();
    fetch(`/api/trips/${encodeURIComponent(tripId)}/nav-counts`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<SidebarNavCounts>) : null))
      .then((counts) => {
        if (counts) setLast({ tripId, counts });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [shown, tripId, stamp]);

  return last && last.tripId === tripId ? last.counts : EMPTY;
}
