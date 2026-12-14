"use client";

import * as React from "react";
import type { OutboxPhoto } from "@/lib/outbox/types";
import { readyPhoto } from "./ready-photo";

export interface PickedPhoto {
  photo: OutboxPhoto | null;
  previewUrl: string | null;
  preparing: boolean;
  error: string | null;
  pick(file: File): void;
  clear(): void;
}

interface Ready {
  photo: OutboxPhoto;
  previewUrl: string;
}

export function usePickedPhoto(): PickedPhoto {
  const [ready, setReady] = React.useState<Ready | null>(null);
  const [preparing, setPreparing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const latest = React.useRef(0);
  const currentUrl = React.useRef<string | null>(null);

  React.useEffect(
    () => () => {
      latest.current += 1;
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    },
    [],
  );

  function revokeCurrent() {
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    currentUrl.current = null;
  }

  function pick(file: File) {
    const mine = ++latest.current;
    setPreparing(true);
    setError(null);
    void readyPhoto(file).then((result) => {
      if (mine !== latest.current) return;
      setPreparing(false);
      if (typeof result === "string") {
        setError(result);
        return;
      }
      revokeCurrent();
      currentUrl.current = URL.createObjectURL(result.small ?? result.file);
      setReady({ photo: result, previewUrl: currentUrl.current });
    });
  }

  function clear() {
    latest.current += 1;
    revokeCurrent();
    setReady(null);
    setPreparing(false);
    setError(null);
  }

  return {
    photo: ready?.photo ?? null,
    previewUrl: ready?.previewUrl ?? null,
    preparing,
    error,
    pick,
    clear,
  };
}
