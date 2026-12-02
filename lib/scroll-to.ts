/** How long a jumped-to card's ring stays on; mirrors the `tp-stop-highlight` animation in app/globals.css. */
export const HIGHLIGHT_MS = 1600;

/**
 * Scrolls the window, not the nearest scroller, so the sticky rail and the
 * day strip's own overflow never swallow the jump (PLAN.md §6.3 replaces
 * `scrollIntoView`).
 */
export function scrollToId(id: string, opts: { reduced?: boolean; offset?: number } = {}): void {
  if (typeof window === "undefined") return;
  const el = document.getElementById(id);
  if (!el) return;
  window.scrollTo({ top: window.scrollY + missFromAim(el, opts.offset), behavior: opts.reduced ? "auto" : "smooth" });
}

export function distanceFromAim(id: string, offset?: number): number | null {
  const el = document.getElementById(id);
  return el ? missFromAim(el, offset) : null;
}

function missFromAim(el: Element, offset = 24): number {
  const bar = document.querySelector("[data-sticky-top-bar]")?.getBoundingClientRect().bottom ?? 0;
  return el.getBoundingClientRect().top - Math.max(0, bar) - offset;
}

export function ringId(id: string, ms: number = HIGHLIGHT_MS): void {
  if (typeof window === "undefined") return;
  const el = document.getElementById(id);
  if (!el) return;
  el.setAttribute("data-highlight", "true");
  window.setTimeout(() => el.removeAttribute("data-highlight"), ms);
}

/**
 * Runs `fn` once a smooth window scroll has settled: on `scrollend`, after
 * 600ms without a scroll event where the browser never fires it (no scroll
 * was needed, or an older Safari), or at once under reduced motion (the
 * scroll was instant). Chromium's smooth scroll over a long page outlasts
 * 600ms, and an instant scroll issued mid-flight lands a frame past its aim.
 */
export function whenScrollSettles(reduced: boolean, fn: () => void): void {
  if (reduced) {
    fn();
    return;
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.removeEventListener("scrollend", finish);
    window.removeEventListener("scroll", rearm);
    window.clearTimeout(timer);
    fn();
  };
  const rearm = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(finish, 600);
  };
  window.addEventListener("scrollend", finish);
  window.addEventListener("scroll", rearm);
  let timer = window.setTimeout(finish, 600);
}
