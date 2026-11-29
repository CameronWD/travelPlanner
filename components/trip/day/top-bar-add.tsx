"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { DayChromeRegistryContext, useDayCarousel } from "@/components/trip/day/day-carousel";

const noop = () => () => {};
const findSlot = () => document.getElementById("top-bar-trip-slot");
const noSlotOnServer = () => null;
const noDay = () => null;

export function TopBarAdd() {
  const slot = React.useSyncExternalStore(noop, findSlot, noSlotOnServer);
  const carousel = useDayCarousel();
  const { addFor } = React.useContext(DayChromeRegistryContext);
  const current = () => carousel?.current() ?? null;
  const iso = React.useSyncExternalStore(carousel?.subscribeDay ?? noop, current, noDay);
  const add = iso ? addFor?.(iso) : null;
  return slot && add ? createPortal(<div className="order-first md:hidden">{add}</div>, slot) : null;
}
