"use client";

import * as React from "react";

const DIALOG = '[role="dialog"], [role="alertdialog"]';
const OPEN_DIALOG = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
const NO_DIALOG_MS = 1000;

// A sheet row that opens a form unmounts with the sheet, and a form with no
// trigger of its own hands focus back to nobody when it closes. `arm()` when a
// row is picked: once the form it opened has closed and focus has fallen to
// the page, focus goes back to `target` (the sheet's own trigger).
export function useReturnFocusAfterPick<T extends HTMLElement>() {
  const target = React.useRef<T>(null);
  const disarm = React.useRef<(() => void) | null>(null);

  React.useEffect(() => () => disarm.current?.(), []);

  const arm = React.useCallback(() => {
    disarm.current?.();
    let seen = false;
    const lost = () => !document.activeElement || document.activeElement === document.body;
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      disarm.current = null;
    };
    const observer = new MutationObserver(() => {
      if (document.querySelector(OPEN_DIALOG)) {
        seen = true;
        return;
      }
      if (!seen || document.activeElement?.closest(DIALOG)) return;
      stop();
      if (lost()) target.current?.focus();
    });
    const timer = window.setTimeout(() => {
      if (seen) return;
      stop();
      if (lost()) target.current?.focus();
    }, NO_DIALOG_MS);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"] });
    disarm.current = stop;
  }, []);

  return { target, arm };
}
