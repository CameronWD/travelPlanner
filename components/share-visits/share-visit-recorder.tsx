"use client";

import { useEffect } from "react";
import { sendShareVisit } from "@/lib/share-visits/client";
import type { SharePage } from "@/lib/share-visits/lists";
import { afterNextPaint } from "@/lib/usage/timing";

export function ShareVisitRecorder({ token, refKey, page }: { token: string; refKey: string; page: SharePage }) {
  useEffect(() => {
    const send = () => sendShareVisit({ token, refKey, page });
    afterNextPaint(send);
    const onVisible = () => {
      if (document.visibilityState === "visible") send();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [token, refKey, page]);
  return null;
}
