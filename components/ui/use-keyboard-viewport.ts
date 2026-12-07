"use client";

import * as React from "react";

export interface KeyboardViewport {
  keyboardOpen: boolean;
  visibleHeight: number;
  bottomInset: number;
  offsetTop: number;
  /** CSS `bottom` for a fixed sheet: anchored to the visual viewport's lower edge, not to innerHeight. */
  bottom: string;
}

export const KEYBOARD_THRESHOLD_PX = 120;
export const KEYBOARD_SETTLE_MS = 600;
// A ceiling on frames per settle, so a clock that never advances cannot loop forever.
const MAX_SETTLE_FRAMES = 100;

/** Pure: derive the state from raw numbers (exported for tests and reuse). */
export function readKeyboardViewport(
  innerHeight: number,
  vv: { height: number; offsetTop: number; scale?: number } | null,
  fullHeight = innerHeight,
): KeyboardViewport {
  if (!vv) return { keyboardOpen: false, visibleHeight: innerHeight, bottomInset: 0, offsetTop: 0, bottom: "0px" };
  // Pinch-zoom also shrinks visualViewport.height relative to innerHeight —
  // without this guard a zoomed-in page reads as a keyboard. Only a gap at
  // ~1x scale is actually the on-screen keyboard.
  const atNormalScale = Math.abs((vv.scale ?? 1) - 1) < 0.01;
  const keyboardOpen = atNormalScale && Math.max(innerHeight, fullHeight) - vv.height > KEYBOARD_THRESHOLD_PX;
  return {
    keyboardOpen,
    visibleHeight: Math.round(vv.height),
    bottomInset: Math.max(0, Math.round(innerHeight - (vv.height + vv.offsetTop))),
    offsetTop: Math.round(vv.offsetTop),
    bottom: keyboardOpen ? `calc(100% - ${Math.round(vv.height + vv.offsetTop)}px)` : "0px",
  };
}

// visibleHeight is 0 here (rather than innerHeight) because consumers only
// read heights once keyboardOpen is true; this is the disabled/unavailable
// state, never rendered as an open keyboard.
const CLOSED: KeyboardViewport = { keyboardOpen: false, visibleHeight: 0, bottomInset: 0, offsetTop: 0, bottom: "0px" };

/*
 * Reads the visible area above the on-screen keyboard from
 * window.visualViewport. Where the keyboard overlays the page, only the visual
 * viewport shrinks; where it resizes the layout viewport (iPhone Safari with
 * resizes-content, Android Chrome), innerHeight shrinks with it and the gap is
 * measured from the tallest innerHeight seen at this width. Phone sheets use
 * this to sit on the keyboard instead of behind it
 * (spec 2026-10-11-phone-keyboard-sheets).
 *
 * Subscribes to window.visualViewport while `enabled`; closed state when
 * disabled or unavailable (SSR, old browsers, tests that don't stub it) —
 * today's behaviour exactly.
 */
export function useKeyboardViewport(enabled = true): KeyboardViewport {
  const [state, setState] = React.useState<KeyboardViewport>(CLOSED);

  // A layout effect, not a passive one: it reads the viewport once,
  // synchronously, before the browser paints — so a dialog or sheet opened
  // while an overlaying keyboard is already up never shows a frame at the
  // closed geometry behind it, then subscribes for later changes. Where the
  // keyboard resizes the layout viewport, a hook mounted with it already up
  // has no taller innerHeight to measure from and reads closed until the
  // keyboard closes and reopens. It never runs on
  // the server (React 19 no longer warns about useLayoutEffect in SSR), so
  // the server render is CLOSED.
  React.useLayoutEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!enabled || !vv) return;
    let frame = 0;
    // Scoped to this effect instance (one per `enabled`/`vv` lifetime): once
    // cleanup runs, any rAF this instance already scheduled must not write
    // state, however late it fires. useEffect cleanup is a passive effect —
    // it can run after a rAF callback for the same frame, not before — so a
    // frame scheduled a moment before `enabled` flipped false could otherwise
    // land after the reset and, worse, after a *later* re-enabled instance
    // has already written its own fresh value, clobbering it with stale data.
    let cancelled = false;
    // iPhone Safari (with interactive-widget=resizes-content) can shrink
    // innerHeight along with the visual viewport when the keyboard opens:
    // Feedback notes sent with the keyboard up stamp 402x416, not 402x812.
    // So measure against the tallest innerHeight seen at this width; a
    // rotation starts over. Android Chrome resizes the same way.
    let width = window.innerWidth;
    let fullHeight = window.innerHeight;
    const read = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        fullHeight = window.innerHeight;
      } else {
        fullHeight = Math.max(fullHeight, window.innerHeight);
      }
      const next = readKeyboardViewport(window.innerHeight, vv, fullHeight);
      setState((prev) =>
        prev.keyboardOpen === next.keyboardOpen &&
        prev.visibleHeight === next.visibleHeight &&
        prev.bottomInset === next.bottomInset &&
        prev.offsetTop === next.offsetTop &&
        prev.bottom === next.bottom
          ? prev
          : next,
      );
    };
    // iOS pans the visual viewport to reveal a focused field and fires
    // `scroll` only sparsely while it does, so after any event keep reading
    // every frame until the pan has had KEYBOARD_SETTLE_MS to finish.
    let lastEvent = 0;
    let framesLeft = 0;
    const step = () => {
      frame = 0;
      if (cancelled) return;
      read();
      if (performance.now() - lastEvent < KEYBOARD_SETTLE_MS && --framesLeft > 0) {
        frame = requestAnimationFrame(step);
      }
    };
    const update = () => {
      if (frame && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
      lastEvent = performance.now();
      framesLeft = MAX_SETTLE_FRAMES;
      frame = requestAnimationFrame(step);
    };
    read();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    document.addEventListener("focusin", update);
    return () => {
      cancelled = true;
      if (frame && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.removeEventListener("focusin", update);
    };
  }, [enabled]);

  // Disabled always reads closed — derived, not stored — so the output is
  // correct the instant `enabled` goes false, with no render-phase setState
  // needed (and no react-hooks/set-state-in-effect hazard from resetting
  // `state` inside the effect above). `state` itself may still hold a stale
  // value while disabled; that's fine, since it's never read here, and the
  // effect's own synchronous read() re-primes it the moment `enabled` flips
  // back to true.
  return enabled ? state : CLOSED;
}
