import { useSyncExternalStore } from "react";
import { isAppStale, subscribeAppStale } from "@/lib/stale-app";

export function useAppStale(): boolean {
  return useSyncExternalStore(subscribeAppStale, isAppStale, () => false);
}
