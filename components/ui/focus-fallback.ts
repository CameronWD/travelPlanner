const DIALOG = '[role="dialog"], [role="alertdialog"]';
const OPEN_DIALOG = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
const WATCH_MS = 1000;
const TICK_MS = 50;

export function focusMain(): void {
  document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true });
}

export type FocusHome = { trigger: HTMLElement; dialog: Element | null };

export function focusHomeOf(trigger: HTMLElement): FocusHome {
  return { trigger, dialog: trigger.closest(DIALOG) };
}

function focusFallback(home: FocusHome | null): void {
  const trigger = home?.trigger;
  if (trigger?.isConnected && !trigger.matches(":disabled")) {
    trigger.focus({ preventScroll: true });
    if (document.activeElement === trigger) return;
  }
  // Nested sheets are portalled side by side, so once the trigger's own dialog
  // has gone, the one it sat over is the topmost dialog still open.
  const dialog = !home?.dialog
    ? null
    : home.dialog.isConnected && home.dialog.matches(OPEN_DIALOG)
      ? home.dialog
      : Array.from(document.querySelectorAll(OPEN_DIALOG)).at(-1);
  if (dialog instanceof HTMLElement) dialog.focus({ preventScroll: true });
  else focusMain();
}

// After a menu closes its trigger gets focus back, but a pick can disable the
// trigger while it saves or remove it, and focus then falls to <body>, a beat
// later in a real browser. Watch briefly and move it somewhere sensible once;
// a trigger that is enabled again later keeps whatever focus has by then.
export function keepFocusOffBody(home: FocusHome | null): void {
  const started = Date.now();
  const timer = window.setInterval(() => {
    const active = document.activeElement;
    const onTrigger = !!home && active === home.trigger;
    if (!active || active === document.body || (onTrigger && home.trigger.matches(":disabled"))) {
      window.clearInterval(timer);
      focusFallback(home);
    } else if (!onTrigger || Date.now() - started > WATCH_MS) {
      window.clearInterval(timer);
    }
  }, TICK_MS);
}
