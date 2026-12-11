"use client";

import { useEffect, useRef } from "react";
import { markAllRead } from "@/server/actions/activity";
import { markTripRead } from "@/components/trip/unread-store";

interface MarkReadOnViewProps {
  tripId: string;
}

export function MarkReadOnView({ tripId }: MarkReadOnViewProps) {
  const called = useRef(false);

  useEffect(() => {
    if (called.current) return;
    called.current = true;

    markAllRead(tripId)
      .then((result) => {
        if (result.success) markTripRead(tripId, result.readAt);
        else called.current = false;
      })
      .catch(() => {
        // Mark-read failed (network/auth). Clear the guard so a Trip change
        // marks again; a remount starts with a fresh guard anyway.
        called.current = false;
      });
  }, [tripId]);

  return null;
}
