"use client";

import { createContext, useContext } from "react";

export interface WrappedPlayer {
  index: number;
  total: number;
  readOnly: boolean;
  goTo(i: number): void;
  close(): void;
}

export const WrappedPlayerContext = createContext<WrappedPlayer | null>(null);

export function useWrappedPlayer(): WrappedPlayer {
  const player = useContext(WrappedPlayerContext);
  if (!player) throw new Error("useWrappedPlayer needs a WrappedPlayerContext provider");
  return player;
}
