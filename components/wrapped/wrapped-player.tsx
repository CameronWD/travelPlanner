"use client";

import * as React from "react";
import type { Route } from "next";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { WrappedPlayerContext } from "./player-context";
import "./wrapped-player.css";

const TAP_SLOP_PX = 10;
const TURN_FRACTION = 0.25;
const FLICK_MIN_PX = 30;
const FLICK_PX_PER_MS = 0.5;
const CLOSE_PULL_PX = 120;
const EDGE_RESISTANCE = 0.25;
const ENTERING_MS = 500;

interface Gesture {
  pointerId: number;
  x: number;
  y: number;
  startedAt: number;
  axis: "x" | "y" | null;
  tappable: boolean;
  canPullClosed: boolean;
}

interface View {
  index: number;
  from: number | null;
  entering: boolean;
}

function scrolledDown(target: Element): boolean {
  return (target.closest("[data-wrapped-scroll]")?.scrollTop ?? 0) > 0;
}

function axisOf(dx: number, dy: number): Gesture["axis"] {
  if (Math.hypot(dx, dy) <= TAP_SLOP_PX) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

export function WrappedPlayer({
  slides,
  closeHref,
  readOnly = false,
}: {
  slides: React.ReactNode[];
  closeHref: string;
  readOnly?: boolean;
}) {
  const router = useAppRouter();
  const total = slides.length;
  const [view, setView] = React.useState<View>({ index: 0, from: null, entering: true });
  const { index, from, entering } = view;
  const cardRef = React.useRef<HTMLDivElement>(null);
  const trackRef = React.useRef<HTMLDivElement>(null);
  const gestureRef = React.useRef<Gesture | null>(null);
  const draggedRef = React.useRef(false);

  const goTo = (next: number) =>
    setView((v) => (next === v.index || next < 0 || next >= total ? v : { index: next, from: v.index, entering: true }));
  const step = (by: 1 | -1) =>
    setView((v) => (v.index + by < 0 || v.index + by >= total ? v : { index: v.index + by, from: v.index, entering: true }));
  const close = () => router.replace(closeHref as Route);

  React.useEffect(() => {
    const timer = setTimeout(() => setView((v) => ({ ...v, from: null, entering: false })), ENTERING_MS);
    return () => clearTimeout(timer);
  }, [index]);

  const onKey = React.useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (document.querySelector('[role="dialog"]')) return;
    if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "Escape") close();
  });

  React.useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  React.useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);

  // With touch-action: pan-y the browser claims a pull down on the route list even at its top and cancels the
  // pointer, so the swipe that closes would never finish. React's own touchmove listener is passive and cannot stop it.
  React.useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    let start: { x: number; y: number } | null = null;
    let held = false;
    const onStart = (e: TouchEvent) => {
      const target = e.target as Element;
      held = false;
      start =
        e.touches.length === 1 && target.closest("[data-wrapped-scroll]") && !scrolledDown(target)
          ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
          : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      if (!held) {
        const dx = e.touches[0].clientX - start.x;
        const dy = e.touches[0].clientY - start.y;
        if (dx === 0 && dy === 0) return;
        held = dy > Math.abs(dx);
        if (!held) start = null;
      }
      if (held && e.cancelable) e.preventDefault();
    };
    card.addEventListener("touchstart", onStart, { passive: true });
    card.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      card.removeEventListener("touchstart", onStart);
      card.removeEventListener("touchmove", onMove);
    };
  }, []);

  function release() {
    gestureRef.current = null;
    trackRef.current?.style.removeProperty("--drag");
    trackRef.current?.removeAttribute("data-dragging");
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const target = e.target as Element;
    if (e.button !== 0 || !e.currentTarget.contains(target)) return;
    if (gestureRef.current && gestureRef.current.pointerId !== e.pointerId) return;
    release();
    gestureRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startedAt: performance.now(),
      axis: null,
      tappable: !target.closest("button, a, [data-no-tap]"),
      canPullClosed: !scrolledDown(target),
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    const dx = e.clientX - gesture.x;
    if (!gesture.axis) {
      gesture.axis = axisOf(dx, e.clientY - gesture.y);
      if (!gesture.axis) return;
      draggedRef.current = true;
      // Only now: capturing on pointer down would retarget a card button's click to the card box.
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (gesture.axis !== "x") return;
    const atEdge = dx < 0 ? index === total - 1 : index === 0;
    trackRef.current?.setAttribute("data-dragging", "");
    trackRef.current?.style.setProperty("--drag", `${atEdge ? dx * EDGE_RESISTANCE : dx}px`);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    release();
    const box = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    const axis = gesture.axis ?? axisOf(dx, dy);
    if (axis === null) {
      if (gesture.tappable) step(e.clientX - box.left < box.width / 3 ? -1 : 1);
    } else if (axis === "x") {
      const distance = Math.abs(dx);
      const flicked = distance > FLICK_MIN_PX && distance / (performance.now() - gesture.startedAt) > FLICK_PX_PER_MS;
      if (flicked || distance > box.width * TURN_FRACTION) step(dx < 0 ? 1 : -1);
    } else if (dy > CLOSE_PULL_PX && gesture.canPullClosed) {
      close();
    }
  }

  function onPointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (gestureRef.current?.pointerId === e.pointerId) release();
  }

  return (
    <div
      className="tw-player"
      onPointerDownCapture={() => {
        draggedRef.current = false;
      }}
      onClickCapture={(e) => {
        // A drag can still end in a click, on the button it began on or on the black. Keyboard clicks have detail 0.
        if (!draggedRef.current || e.detail === 0) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <div
        ref={cardRef}
        className="tw-player-card"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <div
          ref={trackRef}
          className="tw-player-track"
          data-jump={from !== null && Math.abs(from - index) > 1 ? "" : undefined}
          style={{ "--i": index } as React.CSSProperties}
        >
          {slides.map((slide, i) =>
            Math.abs(i - index) > 1 ? null : (
              <div
                key={i}
                className={i === index && entering ? "tw-player-slide is-entering" : "tw-player-slide"}
                data-bleed=""
                data-current={i === index ? "" : undefined}
                data-leaving={i === from ? "" : undefined}
                inert={i !== index}
                style={{ "--i": i } as React.CSSProperties}
              >
                <WrappedPlayerContext.Provider value={{ index: i, total, readOnly, goTo, close }}>
                  {slide}
                </WrappedPlayerContext.Provider>
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
