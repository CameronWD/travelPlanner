"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { SPRING_POP } from "@/lib/motion";
import { DESKTOP_QUERY } from "@/lib/viewport";
import { trackScrollEdges } from "./scroll-edges";
import { SheetDepthProvider, useSheetDepth } from "./sheet-depth";
import { useKeyboardViewport } from "./use-keyboard-viewport";
import { usePageScrollLock } from "./use-page-scroll-lock";

// Gates the spring pop to the sm+ (desktop) centred dialog — the phone
// bottom sheet keeps its plain CSS slide, unchanged by this task. Reactive
// (not a one-shot check) via useSyncExternalStore, mirroring the resolveView
// external-store pattern in calendar-views.tsx; the server snapshot is
// `false` so SSR always matches the phone layout, and the client value
// settles synchronously on the first client render (no flash).

function subscribeDesktopQuery(callback: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getDesktopSnapshot() {
  return typeof window !== "undefined" && window.matchMedia ? window.matchMedia(DESKTOP_QUERY).matches : false;
}

function getDesktopServerSnapshot() {
  return false;
}

function useIsDesktopDialog() {
  return React.useSyncExternalStore(subscribeDesktopQuery, getDesktopSnapshot, getDesktopServerSnapshot);
}

/* Mobile = bottom sheet, sm+ = centred dialog. DialogContent adds a discard guard (`isDirty`, `useDialogDirty`). */
const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogDirtyContext = React.createContext<((id: string, dirty: boolean) => void) | null>(null);
const DialogHeaderClaimContext = React.createContext<((id: string, header: HTMLElement) => () => void) | null>(null);
const DialogPromptContext = React.createContext<{ prompt: React.ReactNode; owner: string | false }>({ prompt: null, owner: false });

/**
 * Report a form's dirtiness to the DialogContent around it: pass every
 * field's value; dirty = differs from the first render, which for a form
 * remounted on each open is the opened state.
 */
function useDialogDirty(values: unknown): boolean {
  const [initial] = React.useState(() => JSON.stringify(values));
  const dirty = JSON.stringify(values) !== initial;
  const report = React.useContext(DialogDirtyContext);
  const id = React.useId();
  React.useLayoutEffect(() => {
    if (!report) return;
    report(id, dirty);
    return () => report(id, false);
  }, [report, id, dirty]);
  return dirty;
}

const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn("fixed inset-0 z-50 bg-[hsl(30_4%_11%/0.35)]", "data-[state=open]:tp-fade-in-sheet data-[state=closed]:tp-fade-out", className)}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

/** Breathing room kept between a focused field and the docked header/footer. */
const FOCUS_GAP = 16;

/*
 * LA-011 (Stage 2). The sticky header and, from sm, the docked footer sit
 * *inside* the scroll body, so a field partly hidden under either still
 * intersects the scrollport, and
 * the browser's focus scrolling ("only if not visible") treats it as visible:
 * tapping or tabbing to the Notes box peeking above Cancel/Save scrolls
 * nothing and leaves it under the footer (measured in-browser at 390×844:
 * bottom 799 vs footer top 744 after focus). Scrolled to the end, content
 * already clears the footer — only focus needed fixing. On focus, nudge the
 * scroll body by exactly the overlap measured against the real header/footer
 * boxes, so it holds for any footer height (wrapped buttons included). On a
 * phone the footer is in the flow below the fields, not docked: when it sits
 * beyond the body's bottom it is no edge, so the body's bottom is
 * (spec 2026-12-03-phone-dialogs-and-portrait-cover §B).
 * Called on focus, and once more when the phone keyboard opens and the sheet
 * shrinks around the already-focused field (spec 2026-10-11-phone-keyboard-sheets).
 */
function revealFocusedField(body: HTMLElement, field: HTMLElement) {
  const header = body.querySelector<HTMLElement>('[data-slot="dialog-header"]');
  const footer = body.querySelector<HTMLElement>('[data-slot="dialog-footer"]');
  if (header?.contains(field) || footer?.contains(field)) return;
  if (typeof body.scrollBy !== "function") return;

  // Reveal the control's whole Field — its hint and error render *below* the
  // control, so clearing only the control can leave them under the footer.
  const wrapper = field.closest<HTMLElement>('[data-slot="field"]');
  const box = (wrapper && body.contains(wrapper) ? wrapper : field).getBoundingClientRect();
  const bodyBox = body.getBoundingClientRect();
  const headerEdge = header ? header.getBoundingClientRect().bottom : bodyBox.top;
  const footerEdge = footer ? Math.min(footer.getBoundingClientRect().top, bodyBox.bottom) : bodyBox.bottom;

  if (box.bottom > footerEdge) {
    // Under the footer: scroll up by the overlap plus a gap, but never so far
    // that a tall field's top slides under the header.
    const room = Math.max(0, box.top - headerEdge - FOCUS_GAP);
    const delta = Math.min(box.bottom - footerEdge + FOCUS_GAP, room);
    if (delta > 0) body.scrollBy({ top: delta });
  } else if (box.top < headerEdge) {
    body.scrollBy({ top: box.top - headerEdge - FOCUS_GAP });
  }
}

/** The centred (sm+) width per `size`. `full` also owns its phone geometry: edge-to-edge, not a 90dvh sheet. */
const SIZE_CLASS = {
  md: "sm:max-w-dialog",
  lg: "sm:max-w-dialog-lg",
  full: "max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none sm:h-[92vh] sm:max-h-[92vh] sm:w-[92vw]",
} as const;

type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  hideClose?: boolean;
  bare?: boolean;
  /**
   * `lg` widens the centred (sm+) dialog for two-column entity forms; the phone bottom sheet is unaffected.
   * `full` is near-full-screen — 92vw × 92vh from sm, edge-to-edge below it — and stretches the scroll
   * body to the dialog's height, so one `flex-1` child (the Plan's Route map) fills it.
   */
  size?: "md" | "lg" | "full";
  /**
   * Opened from inside another sheet, the phone sheet covers it (90dvh floor). `false` keeps it short, as a confirmation should be.
   * `"always"` takes the floor with no sheet beneath it: for a dialog rendered beside the sheet it opens over, not inside it.
   */
  cover?: boolean | "always";
  /** Unsaved input: a stray close (outside tap, Escape, the X) asks "Discard changes?" first. A form inside can report this itself with `useDialogDirty`. */
  isDirty?: boolean;
  /** On a phone, let this dialog focus a text field as it opens. For a dialog whose only job is typing (search). */
  keyboardOnOpen?: boolean;
};

const NO_KEYBOARD_INPUT_TYPES = new Set(["button", "submit", "reset", "checkbox", "radio", "file", "range", "color", "image", "hidden"]);

function opensKeyboard(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return !NO_KEYBOARD_INPUT_TYPES.has(el.type);
  return el instanceof HTMLElement && el.isContentEditable;
}

/*
 * The content frame itself. Rendered as a child of DialogPortal, whose
 * Presence mounts it only while the dialog is open (or animating out), so its
 * hooks — the visualViewport subscription in particular — live exactly as
 * long as the open sheet: a closed Dialog subscribes to nothing, and every
 * reopen starts from a fresh, keyboard-closed state rather than whatever the
 * last open left behind (spec 2026-10-11-phone-keyboard-sheets, Review Focus 1).
 */
const DialogSheet = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(({ className, children, hideClose, bare, size = "md", cover = true, isDirty = false, keyboardOnOpen = false, onOpenAutoFocus, onEscapeKeyDown, onPointerDownOutside, onInteractOutside, style, ...props }, ref) => {
  const reduce = useReducedMotion();
  const isDesktop = useIsDesktopDialog();
  // Only the desktop (sm+) pop gets the spring — the phone bottom sheet
  // keeps its plain CSS slide-up untouched, unaffected by either flag.
  const spring = isDesktop && !reduce;

  /*
   * Phone keyboard (spec 2026-10-11-phone-keyboard-sheets). iOS Safari lays
   * the keyboard over the page without shrinking the layout viewport or dvh,
   * so the 90dvh sheet (100dvh for `full`) kept its height, its lower part
   * sat behind the keyboard, and only a strip of form showed between the
   * sticky header and the footer. While the keyboard is open the phone sheet
   * sits on it instead — inline `bottom` = the keyboard's inset, max-height
   * (and `full`'s height) = the visible area — and `data-keyboard="open"`
   * drives the compact header/footer classes below through `group/dialog`.
   * Desktop (sm+) never subscribes, so its classes and style are untouched;
   * keyboard closed (or no visualViewport) renders today's sheet exactly.
   */
  const kb = useKeyboardViewport(!isDesktop);
  const keyboard = !isDesktop && kb.keyboardOpen;
  // The phone sheet ends at sm; from there up it is the centred dialog, which never locks.
  usePageScrollLock(!isDesktop);
  const depth = useSheetDepth();
  const contentStyle: React.CSSProperties | undefined = keyboard
    ? {
        ...style,
        bottom: kb.bottom,
        maxHeight: kb.visibleHeight,
        ...(size === "full" ? { height: kb.visibleHeight } : {}),
      }
    : style;

  // The scroll body, kept for the keyboard re-reveal below. One callback ref
  // (React 19 ref cleanup) both records it and runs trackScrollEdges, which
  // must stay a callback ref (see scroll-edges.ts).
  const bodyRef = React.useRef<HTMLElement | null>(null);
  const setBody = React.useCallback((el: HTMLDivElement | null) => {
    bodyRef.current = el;
    const untrack = trackScrollEdges(el);
    return () => {
      bodyRef.current = null;
      untrack?.();
    };
  }, []);

  // The field focused before the keyboard rose may be covered once the sheet
  // shrinks around it (spec §5): re-reveal it once, when the keyboard opens.
  React.useEffect(() => {
    if (!keyboard) return;
    const scrollBody = bodyRef.current;
    const active = typeof document !== "undefined" ? document.activeElement : null;
    if (scrollBody && active instanceof HTMLElement && active !== scrollBody && scrollBody.contains(active)) {
      revealFocusedField(scrollBody, active);
    }
  }, [keyboard]);

  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const setContent = React.useCallback(
    (el: HTMLDivElement | null) => {
      contentRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  const holdKeyboard = !isDesktop && !keyboardOnOpen;
  function focusFrameOnOpen(event: Event) {
    if (!holdKeyboard) {
      onOpenAutoFocus?.(event);
      return;
    }
    event.preventDefault();
    contentRef.current?.focus({ preventScroll: true });
  }

  // A React autoFocus field takes focus during commit, before Radix would ask,
  // and Radix then never fires onOpenAutoFocus: hand focus back to the frame.
  React.useLayoutEffect(() => {
    if (!holdKeyboard) return;
    const frame = contentRef.current;
    const active = document.activeElement;
    if (frame && active && frame.contains(active) && opensKeyboard(active)) frame.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens: a later breakpoint change must not pull focus out of a field
  }, []);

  const dirtyIds = React.useRef(new Set<string>());
  const report = React.useCallback((id: string, dirty: boolean) => {
    if (dirty) dirtyIds.current.add(id);
    else dirtyIds.current.delete(id);
  }, []);
  const headers = React.useRef(new Map<string, HTMLElement>());
  const claim = React.useCallback((id: string, header: HTMLElement) => {
    headers.current.set(id, header);
    return () => {
      headers.current.delete(id);
    };
  }, []);
  // "body", or the id of the one DialogHeader that renders the prompt.
  const [confirming, setConfirming] = React.useState<false | string>(false);
  const confirmId = React.useId();

  function guard(event: { preventDefault(): void }) {
    if (!isDirty && dirtyIds.current.size === 0) return;
    event.preventDefault();
    // A DialogHeader in a sheet nested in the React tree is portalled out of this frame: not ours.
    const owner = [...headers.current].find(([, header]) => contentRef.current?.contains(header));
    setConfirming(owner ? owner[0] : "body");
  }

  // Pointer-down-outside, not every interact-outside: focus moving into a
  // dialog stacked on top (Add a reminder over an edit dialog) is not a tap,
  // and Radix fires these only on the topmost layer. Radix calls the caller's
  // onInteractOutside after onPointerDownOutside, so the guard waits for it:
  // a caller blocking outside taps there is not prompted.
  const outsidePress = React.useRef<Event | null>(null);
  function guardEscape(event: KeyboardEvent) {
    onEscapeKeyDown?.(event);
    if (!event.defaultPrevented) guard(event);
  }
  function guardPointerOutside(event: Parameters<NonNullable<typeof onPointerDownOutside>>[0]) {
    onPointerDownOutside?.(event);
    outsidePress.current = event;
  }
  function guardInteractOutside(event: Parameters<NonNullable<typeof onInteractOutside>>[0]) {
    const press = outsidePress.current === event;
    outsidePress.current = null;
    onInteractOutside?.(event);
    if (press && !event.defaultPrevented) guard(event);
  }

  // Closed some other way while asking (a submit, the caller): hide the
  // prompt before the exit animation paints. Radix keeps `open` to itself,
  // so its data-state on the frame is the signal.
  React.useLayoutEffect(() => {
    const frame = contentRef.current;
    if (!confirming || !frame) return;
    const observer = new MutationObserver(() => {
      if (frame.dataset.state === "closed") flushSync(() => setConfirming(false));
    });
    observer.observe(frame, { attributes: true, attributeFilter: ["data-state"] });
    return () => observer.disconnect();
  }, [confirming]);

  const prompt = React.useMemo(() => confirming ? (
    <div
      role="alertdialog"
      aria-labelledby={confirmId}
      className="flex flex-col gap-3 rounded-xl border-2 border-border bg-sun/25 p-3.5"
    >
      <p id={confirmId} className="text-sm font-bold">Discard changes?</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" autoFocus onClick={() => setConfirming(false)}>
          Keep editing
        </Button>
        <DialogPrimitive.Close asChild>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            Discard
          </Button>
        </DialogPrimitive.Close>
      </div>
    </div>
  ) : null, [confirming, confirmId]);
  const promptValue = React.useMemo(() => ({ prompt, owner: confirming }), [prompt, confirming]);

  const content = (
    <>
      {confirming === "body" ? prompt : null}
      {children}
    </>
  );

  const body = bare ? (
    content
  ) : (
    <>
      <div
        aria-hidden="true"
        className="mx-auto mt-3.5 h-[5px] w-11 shrink-0 rounded-full bg-border sm:hidden group-data-[keyboard=open]/dialog:hidden"
      />
      {/* `relative` makes this body — not the fixed frame — the containing
          block for absolutely positioned controls inside it (every sr-only
          input: Checkbox, the Attachments and Photo file pickers). Anchored to
          the frame they did not scroll with the body, and focusing one made
          the browser scroll the frame to reveal it: header and body slid up
          and the footer was left mid-dialog over blank background (spec
          2026-10-04 §G, reproduced in-browser at 1920×911 and 390×844).
          trackScrollEdges keeps data-scrolled / data-more-below on it for
          the sticky header and the sm+ docked footer edges (group/dialog-body). With the
          phone keyboard open the keyboard covers the home indicator, so the
          bottom padding drops its safe-area part. A DialogFooter inside
          removes the bottom padding altogether: see DialogFooter. */}
      <div
        ref={setBody}
        data-slot="dialog-body"
        onFocus={(event) => revealFocusedField(event.currentTarget, event.target as HTMLElement)}
        className={cn(
          "group/dialog-body relative flex flex-col gap-3.5 overflow-y-auto overflow-x-hidden overscroll-x-none sm:scroll-pb-24 px-[18px] pb-[calc(1.375rem+env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:pt-6",
          "group-data-[keyboard=open]/dialog:pb-[1.375rem]",
          "has-[[data-slot=dialog-footer]]:pb-0",
          size === "full" && "min-h-0 flex-1",
        )}
      >
        {content}
      </div>
    </>
  );

  return (
    <>
      {/* See SheetFrame: the translucent iOS keyboard shows the sheet's colour, not the page. */}
      {keyboard ? (
        <div aria-hidden="true" data-slot="keyboard-backing" className="fixed inset-x-0 bottom-0 z-50 bg-background" style={{ height: kb.bottom }} />
      ) : null}
      <DialogPrimitive.Content
        ref={setContent}
        data-keyboard={keyboard ? "open" : undefined}
        style={contentStyle}
        className={cn(
          // overflow: clip, where supported, clips the rounded frame without
          // making it a scroll container, so nothing — focus scrolling
          // included — can ever scroll the frame itself (spec 2026-10-04 §G).
          // overflow-hidden stays as the fallback for browsers without clip.
          "fixed z-50 flex flex-col overflow-hidden supports-[overflow:clip]:overflow-clip border-2 border-border bg-background text-foreground",
          "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-2xl border-b-0",
          // Opened from inside another sheet, the phone sheet covers it rather
          // than sitting short over it. Not while the keyboard is up: a
          // min-height beats the inline max-height that fits it above the keys.
          !bare && (cover === "always" || (cover && depth > 0)) && !keyboard && "max-sm:min-h-[90dvh]",
          // The phone bottom sheet's slide stays plain CSS either way.
          "data-[state=open]:tp-slide-up data-[state=closed]:tp-slide-down",
          "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:max-h-[85vh] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border-b-2 sm:shadow-hard-5",
          // After the base geometry so cn()/tailwind-merge lets `full`'s
          // sm:w / sm:max-h win over sm:w-[calc(100%-2rem)] / sm:max-h-[85vh].
          SIZE_CLASS[size],
          // The desktop (sm+) open pop is a Motion spring (SPRING_POP, below)
          // when motion is allowed. tp-pop-in is kept only as the
          // reduced-motion fallback, so the dialog still appears — instantly,
          // since prefers-reduced-motion collapses --dur-slow to ~0 (see
          // app/globals.css) rather than not animating at all. The close
          // animation (tp-pop-out) is unchanged in both cases: Radix detects
          // the exit via this CSS animation ending, so it stays CSS-driven.
          reduce && "sm:data-[state=open]:tp-pop-in",
          "sm:data-[state=closed]:tp-pop-out",
          // Named group for the phone-keyboard compact state (data-keyboard).
          "group/dialog",
          className,
        )}
        {...props}
        onOpenAutoFocus={focusFrameOnOpen}
        onEscapeKeyDown={guardEscape}
        onPointerDownOutside={guardPointerOutside}
        onInteractOutside={guardInteractOutside}
      >
        <DialogDirtyContext.Provider value={report}>
          <DialogHeaderClaimContext.Provider value={claim}>
            <DialogPromptContext.Provider value={promptValue}>
              <m.div
                className="flex min-h-0 flex-1 flex-col"
                initial={spring ? { scale: 0.96, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                transition={SPRING_POP}
              >
                <SheetDepthProvider>{body}</SheetDepthProvider>
              </m.div>
              {/* The X sits where a thumb lands by accident, so it asks; a caller's own DialogClose (Cancel) is deliberate and does not. */}
              {!hideClose ? (
                <DialogPrimitive.Close
                  onClick={guard}
                  className="absolute right-4 top-4 z-20 grid size-11 place-items-center rounded-sm border-2 border-border bg-card text-foreground sm:right-5 sm:top-5"
                >
                  <X className="size-5" strokeWidth={2.5} aria-hidden="true" />
                  <span className="sr-only">Close</span>
                </DialogPrimitive.Close>
              ) : null}
            </DialogPromptContext.Provider>
          </DialogHeaderClaimContext.Provider>
        </DialogDirtyContext.Provider>
      </DialogPrimitive.Content>
    </>
  );
});
DialogSheet.displayName = "DialogSheet";

const DialogContent = React.forwardRef<React.ComponentRef<typeof DialogPrimitive.Content>, DialogContentProps>((props, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogSheet ref={ref} {...props} />
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const id = React.useId();
  const headerRef = React.useRef<HTMLDivElement>(null);
  const claim = React.useContext(DialogHeaderClaimContext);
  const { prompt, owner } = React.useContext(DialogPromptContext);
  React.useLayoutEffect(() => (claim && headerRef.current ? claim(id, headerRef.current) : undefined), [claim, id]);
  // Top inset ownership (LA-024 fix round 2): the scroll body (DialogContent)
  // owns the *only* top padding (pt-3.5/sm:pt-6) — the header carries none of
  // its own, so there's nothing to cancel and no negative top margin anywhere
  // near a sticky element. That negative margin used to bleed the header
  // through the scroll body's own padding so the header's title sat 14/24px
  // down while its background still reached the true top edge; but a sticky
  // flex item's *rendered* position at rest doesn't reflect a negative top
  // margin the way a static/relative item's would (verified in-browser —
  // Chromium keeps the flex track's gap reservation as if the margin
  // applied, but paints the sticky box lower, by the margin's own
  // magnitude), so the reserved gap-3.5/mb-1 space undershot by exactly that
  // margin and the header could overlap the block after it (worst with a
  // short eyebrow like "Current members", whose glyphs sit closer to its
  // line-box edge). Giving the scroll body sole ownership sidesteps the bug
  // instead of working around it: at rest the header sits pt-3.5/pt-6 below
  // the true edge (its normal flex-flow position — gap-3.5/mb-1 measured
  // correct in-browser, no more shortfall).
  //
  // Docking: WebKit and Blink measure a sticky inset from inside the scroll
  // body's padding, so `top-0` docked the header 14px below the true edge
  // (measured at 402×874, scrolled), leaving a strip above it that only the
  // before: pseudo covered (an iPhone showed row fragments there). The inset
  // is therefore minus the body's top padding, tier for tier
  // (-top-3.5 / sm:-top-6): at rest nothing moves, and once scrolled the
  // header docks flush with the true edge.
  //
  // before: sized to that same 14/24px, covering the strip above the header
  // during iOS elastic/rubber-band overscroll at the top.
  return (
    <>
      <div
        ref={headerRef}
        data-slot="dialog-header"
        className={cn(
          // pl/pr, not px: an `sm:px-6` would re-set the right padding from 640px and
          // put the title back under the Close (LA-131). pr-18 = the 44px Close + its
          // 20px sm inset + 8px of air, so it holds at both tiers.
          "sticky -top-3.5 z-10 shrink-0 -mx-[18px] mb-1 flex min-h-12 flex-col justify-center gap-1 bg-background py-1.5 pl-[18px] pr-18 text-left sm:-top-6 sm:-mx-6 sm:pl-6",
          "before:content-[''] before:absolute before:inset-x-0 before:bottom-full before:h-3.5 before:bg-background sm:before:h-6",
          // Scroll-aware edge (spec 2026-10-04 §G): once the body is scrolled,
          // a 2px rule in the border colour and a soft downward shadow show
          // content is passing beneath. Shadows, not a border, so the header
          // never changes height; all non-inset, so the fade interpolates.
          "transition-shadow duration-[var(--dur-base)] motion-reduce:transition-none",
          "group-data-[scrolled]/dialog-body:shadow-[0_2px_0_var(--color-border),0_10px_16px_-10px_hsl(var(--shadow-ink)/0.3)]",
          className,
        )}
        {...props}
      />
      {owner === id ? prompt : null}
    </>
  );
}
DialogHeader.displayName = "DialogHeader";

export const DIALOG_DESTRUCTIVE_CLASS = "border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive sm:mr-auto";

function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  // From sm the footer docks; on a phone it is the last thing in the scroll
  // body, in the flow (spec 2026-12-03-phone-dialogs-and-portrait-cover §B).
  // WebKit and Blink dock a sticky footer at the scroll body's padding edge,
  // not its true bottom, so body padding under a footer added to the
  // footer's own beneath the docked row and, scrolled to the end, lifted the
  // footer over the last field by the body's padding. So the body
  // drops its bottom padding while it holds a footer (`has-[...]:pb-0`) and
  // the footer's own padding is the only space under its controls. The
  // scroll-aware edge (spec 2026-10-04 §G) is a 2px rule in the border
  // colour and a soft upward shadow while content is hidden beneath.
  //
  // Phone keyboard open (spec 2026-10-11-phone-keyboard-sheets): the keyboard
  // covers the home indicator, so the padding tightens to pb-3 (matching
  // pt-3) to keep the row compact.
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "sm:sticky sm:bottom-0 sm:z-10 -mx-[18px] mt-2 bg-background px-[18px] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:-mx-6 sm:px-6",
        "transition-shadow duration-[var(--dur-base)] motion-reduce:transition-none",
        "sm:group-data-[more-below]/dialog-body:shadow-[0_-2px_0_var(--color-border),0_-10px_16px_-10px_hsl(var(--shadow-ink)/0.3)]",
        "group-data-[keyboard=open]/dialog:pb-3",
        "flex flex-row flex-wrap gap-2 [&>*]:flex-1 [&>*]:min-w-[8rem] [&>*]:whitespace-normal sm:justify-end sm:[&>*]:flex-initial",
        className,
      )}
      {...props}
    />
  );
}
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn("font-display text-2xl font-extrabold leading-tight tracking-[-0.03em]", className)} {...props} />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    // Hidden in the phone keyboard's compact header (spec 2026-10-11-phone-keyboard-sheets).
    className={cn("text-[13px] font-medium text-muted-foreground max-sm:group-data-[keyboard=open]/dialog:hidden", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export { Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription, useDialogDirty };
