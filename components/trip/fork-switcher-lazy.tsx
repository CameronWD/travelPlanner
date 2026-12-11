"use client";

import dynamic from "next/dynamic";
import type { ForkSwitcherProps } from "@/components/trip/fork-switcher";

const ForkSwitcher = dynamic(() => import("@/components/trip/fork-switcher").then((m) => m.ForkSwitcher));

export function ForkSwitcherLazy(props: ForkSwitcherProps) {
  return <ForkSwitcher {...props} />;
}
