"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, m, useReducedMotion, type Variants } from "motion/react";
import { PresenceDiv } from "@/components/plan/presence";
import { useMotionTiming } from "@/components/plan/use-motion-timing";
import {
  ResponsiveMenu,
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuTrigger,
} from "@/components/ui/responsive-menu";
import { distanceFromAim, scrollToId, whenScrollSettles } from "@/lib/scroll-to";
import { cn } from "@/lib/cn";
import { DURATION } from "@/lib/motion";
import { stopAtProbe } from "./stop-at-probe";
import { EARLIER_FOLD } from "./route-from-today";

/** How a stop last opened or closed: a Show/Hide toggle folds (P2); a jump cross-fades (S7). */
type OpenVia = "toggle" | "jump";

interface DayByDayState {
  /** Stops and route folds ("earlier", "days:<stopId>"), in the order they were opened, so the last is the most recent. */
  openIds: readonly string[];
  via: OpenVia;
  toggle: (id: string) => void;
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  /** Open a stop (leaving the others as they are) and scroll to it once it has committed. */
  jumpTo: (id: string, targetId?: string) => void;
}

const DayByDayContext = createContext<DayByDayState | null>(null);

function useDayByDay(): DayByDayState {
  const ctx = useContext(DayByDayContext);
  if (!ctx) throw new Error("Day by day pieces must sit inside DayByDayProvider");
  return ctx;
}

const opening = (ids: readonly string[], add: readonly string[]) => [...ids, ...add.filter((id) => !ids.includes(id))];

/** Holds the set of open stops and folds (every width) and the stop in view for the index. */
export function DayByDayProvider({
  initialOpenIds,
  currentId,
  stopFolds,
  dayFolds,
  followProposals,
  children,
}: {
  initialOpenIds: readonly string[];
  /** The Stop the index highlights until the scroll says otherwise. */
  currentId: string | null;
  /** What must open, besides the Stop itself, for a Stop to be seen. */
  stopFolds: Record<string, readonly string[]>;
  /** What must open for a day to be seen, its Stop included. */
  dayFolds: Record<string, readonly string[]>;
  /** Only while the route starts at today does a refresh open what it newly proposes; otherwise the proposal only seeds. */
  followProposals: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<{ ids: readonly string[]; via: OpenVia }>({ ids: initialOpenIds, via: "toggle" });
  const [activeId, setActiveId] = useState<string | null>(currentId);
  const [seenCurrentId, setSeenCurrentId] = useState(currentId);
  if (seenCurrentId !== currentId) {
    setSeenCurrentId(currentId);
    setActiveId(currentId);
  }
  // A refresh that moves today opens only what the server newly proposes: nothing closes, and a
  // Stop the viewer hid stays hidden while it is still proposed.
  const [seenOpenIds, setSeenOpenIds] = useState(initialOpenIds);
  if (followProposals && seenOpenIds.join(" ") !== initialOpenIds.join(" ")) {
    const added = initialOpenIds.filter((id) => !seenOpenIds.includes(id));
    setSeenOpenIds(initialOpenIds);
    if (added.length) setOpen((prev) => ({ ids: opening(prev.ids, added), via: "toggle" }));
  }
  // An object, not the id, so jumping to the same stop twice scrolls twice.
  const [scrollTarget, setScrollTarget] = useState<{ id: string } | null>(null);
  const reduced = useReducedMotion();
  // A ref, so a late reduced-motion flip never replays the last scroll.
  const reducedRef = useRef(reduced);
  useEffect(() => {
    reducedRef.current = reduced;
  }, [reduced]);

  // Scroll two frames after commit, so the target is measured with the page as
  // it will stay. Motion's keyframe measuring restores the pre-jump scroll and
  // cancels a smooth one, so once it settles, re-land instantly if it fell short.
  useEffect(() => {
    if (!scrollTarget) return;
    const id = scrollTarget.id;
    const reduced = !!reducedRef.current;
    let live = true;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        scrollToId(id, { reduced });
        whenScrollSettles(reduced, () => {
          const miss = distanceFromAim(id);
          if (live && miss !== null && Math.abs(miss) > 8) scrollToId(id, { reduced: true });
        });
      });
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, [scrollTarget]);

  const toggle = (id: string) =>
    setOpen((prev) => ({ ids: prev.ids.includes(id) ? prev.ids.filter((x) => x !== id) : [...prev.ids, id], via: "toggle" }));
  // A jump swaps without animating heights, so the scroll below measures the page as it will stay.
  const jumpTo = (id: string, targetId?: string) => {
    setOpen((prev) => ({ ids: opening(prev.ids, [...(stopFolds[id] ?? []), id]), via: "jump" }));
    setScrollTarget({ id: targetId ?? `share-stop-${id}` });
  };

  // Links down to a day (Right now's plan box) open whatever holds it, then scroll there.
  useEffect(() => {
    const land = (hash: string) => {
      const folds = dayFolds[hash.slice("#share-day-".length)];
      if (!folds) return false;
      setOpen((prev) => ({ ids: opening(prev.ids, folds), via: "jump" }));
      setScrollTarget({ id: hash.slice(1) });
      return true;
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href^="#share-day-"]');
      const href = a?.getAttribute("href");
      if (!href || !land(href)) return;
      e.preventDefault();
      history.replaceState(null, "", href);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [dayFolds]);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith("#share-day-")) return;
    const folds = dayFolds[hash.slice("#share-day-".length)];
    if (!folds) return;
    // The hash only exists in the browser, so reading it in initial state would break hydration.
    /* eslint-disable react-hooks/set-state-in-effect */
    setOpen((prev) => ({ ids: opening(prev.ids, folds), via: "jump" }));
    setScrollTarget({ id: hash.slice(1) });
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  return (
    <DayByDayContext.Provider value={{ openIds: open.ids, via: open.via, toggle, activeId, setActiveId, jumpTo }}>
      {children}
    </DayByDayContext.Provider>
  );
}

const EASE_POP: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
const EASE_EXIT: [number, number, number, number] = [0.4, 0, 1, 1];

/**
 * MOTION.md S7. A Show/Hide toggle folds like Plan P2: height 0 ↔ auto
 * (320ms, pop), the content fading in 60ms after the height starts, the
 * rows below riding the animated height. A jump (stop index, mobile
 * picker) fades the opened block in over 180ms and drops the folded card at
 * once: popLayout never lifts it out of the flow (Motion attaches its
 * measuring ref only at mount, and the card mounted in sync mode), so a timed
 * exit would leave it in place while the scroll measures, and overshoot.
 * Exits read `via` through AnimatePresence's `custom`, since a leaving child
 * keeps the props it last rendered with.
 */
export function foldVariants(t: ReturnType<typeof useMotionTiming>["t"]): Variants {
  return {
    hidden: (via: OpenVia) => (via === "jump" ? { opacity: 0 } : { height: 0, opacity: 0 }),
    shown: (via: OpenVia) =>
      via === "jump"
        ? { height: "auto", opacity: 1, transition: t({ height: { duration: 0 }, opacity: { duration: DURATION.base, ease: EASE_POP } }) }
        : {
            height: "auto",
            opacity: 1,
            transition: t({ height: { duration: DURATION.slow, ease: EASE_POP }, opacity: { delay: 0.06, duration: DURATION.base } }),
          },
    gone: (via: OpenVia) =>
      via === "jump"
        ? { opacity: 0, transition: t({ duration: 0 }, "exit") }
        : { height: 0, opacity: 0, transition: t({ duration: DURATION.exit, ease: EASE_EXIT }, "exit") },
  };
}

function useFoldVariants(): Variants {
  return foldVariants(useMotionTiming().t);
}

function Chevron({ open }: { open: boolean }) {
  const { t } = useMotionTiming();
  return (
    <m.span
      aria-hidden
      data-motion="chevron"
      className="inline-flex"
      initial={{ rotate: open ? 0 : 180 }}
      animate={{ rotate: open ? 180 : 0 }}
      transition={t({ duration: DURATION.base, ease: EASE_POP })}
    >
      <ChevronDown className="size-4" />
    </m.span>
  );
}

export function StopBlock({
  stopId,
  name,
  dashed,
  folded,
  open,
}: {
  stopId: string;
  name: string;
  dashed: boolean;
  folded: ReactNode;
  open: ReactNode;
}) {
  const { openIds, via, toggle } = useDayByDay();
  const variants = useFoldVariants();
  const isOpen = openIds.includes(stopId);
  const motionProps = { variants, custom: via, initial: "hidden", animate: "shown", exit: "gone" } as const;

  return (
    <AnimatePresence initial={false} custom={via} mode={via === "jump" ? "popLayout" : "sync"}>
      {isOpen ? (
        <PresenceDiv
          key="open"
          {...motionProps}
          data-stop-open={stopId}
          className="relative overflow-hidden rounded-lg border-2 border-border bg-card shadow-hard-4"
        >
          {open}
        </PresenceDiv>
      ) : (
        <PresenceDiv
          key="folded"
          {...motionProps}
          data-stop-folded={stopId}
          className={cn(
            "grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 overflow-hidden rounded-lg border-2 border-border bg-card px-4 py-3 sm:flex sm:gap-3",
            dashed && "border-dashed",
          )}
        >
          {folded}
          <button
            type="button"
            aria-expanded="false"
            aria-label={`Show ${name}`}
            onClick={() => toggle(stopId)}
            className={cn(TOGGLE_PILL, "col-start-3 row-start-1 whitespace-nowrap sm:col-auto sm:row-auto")}
          >
            Show
            <Chevron open={false} />
          </button>
        </PresenceDiv>
      )}
    </AnimatePresence>
  );
}

const TOGGLE_PILL = "pressable inline-flex h-9 shrink-0 items-center gap-1 rounded-full border-2 border-border bg-card px-3 text-meta font-bold tap-target";

/**
 * A run of the route folded behind one row: "Earlier" (the finished Stops, a dashed card in the
 * list) or a Stop's earlier days (a row inside its open card). It opens and closes like a Stop
 * (MOTION.md S7). Folded, "Earlier" stands in for its Stops as one target of the index's scroll.
 */
export function RouteFold({
  foldKey,
  kind,
  label,
  name,
  probeId = null,
  children,
}: {
  foldKey: string;
  kind: "earlier" | "days";
  label: ReactNode;
  /** Completes the toggle's name: "Show {name}". */
  name: string;
  probeId?: string | null;
  children: ReactNode;
}) {
  const { openIds, via, toggle } = useDayByDay();
  const variants = useFoldVariants();
  const isOpen = openIds.includes(foldKey);
  const earlier = kind === "earlier";
  return (
    <div>
      <div
        data-route-earlier={earlier ? "" : undefined}
        data-route-earlier-days={earlier ? undefined : ""}
        data-share-stop={!isOpen && probeId ? probeId : undefined}
        className={cn(
          "flex items-center gap-3",
          earlier
            ? "rounded-lg border-2 border-dashed border-border bg-card px-4 py-3 text-body font-bold"
            : "border-b-2 border-muted px-4 py-2.5 text-meta font-bold text-muted-foreground",
        )}
      >
        <span className="min-w-0 flex-1 break-words">{label}</span>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={`${isOpen ? "Hide" : "Show"} ${name}`}
          onClick={() => toggle(foldKey)}
          className={cn(TOGGLE_PILL, "text-foreground")}
        >
          {isOpen ? "Hide" : "Show"}
          <Chevron open={isOpen} />
        </button>
      </div>
      <AnimatePresence initial={false} custom={via}>
        {isOpen && (
          <PresenceDiv
            key="body"
            variants={variants}
            custom={via}
            initial="hidden"
            animate="shown"
            exit="gone"
            // The negative margins give the Stop cards' hard shadows room inside the clip.
            className={cn("overflow-hidden", earlier ? "-mb-1 -mr-1 pb-1 pr-1" : "border-b-2 border-muted")}
          >
            {children}
          </PresenceDiv>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The open Stop's Hide, placed in its header by the server-rendered open card. */
export function HideStop({ stopId, name }: { stopId: string; name: string }) {
  const { toggle } = useDayByDay();
  return (
    <button type="button" aria-expanded="true" aria-label={`Hide ${name}`} onClick={() => toggle(stopId)} className={TOGGLE_PILL}>
      Hide
      <Chevron open />
    </button>
  );
}

export function StopIndex({
  stops,
  className,
}: {
  stops: { id: string; name: string; dotClass: string; dates: string }[];
  className?: string;
}) {
  const { activeId: active, setActiveId, jumpTo, openIds } = useDayByDay();
  const earlierOpen = openIds.includes(EARLIER_FOLD);
  const { t } = useMotionTiming();

  // The root is a zero-height line 30% down the screen, so a callback fires whenever a Stop's edge
  // crosses it; the Stop under it is then read from every Stop, not just the entries that changed.
  // Opening or closing Earlier adds or removes Stops (folded, it is one target), so it re-observes.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const targets = () => [...document.querySelectorAll<HTMLElement>("[data-share-stop]")];
    const observer = new IntersectionObserver(
      () => {
        const boxes = targets().map((el) => {
          const { top, bottom } = el.getBoundingClientRect();
          return { id: el.getAttribute("data-share-stop")!, top, bottom };
        });
        // Null while the route is still below the line: keep the server's current Stop.
        const id = stopAtProbe(boxes, window.innerHeight * 0.3);
        if (id) setActiveId(id);
      },
      { rootMargin: "-30% 0px -70% 0px" },
    );
    targets().forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [setActiveId, earlierOpen]);

  return (
    <nav aria-label="Stops" className={cn("flex-col gap-1", className)}>
      {stops.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-current={active === s.id ? "true" : undefined}
          onClick={() => {
            setActiveId(s.id);
            jumpTo(s.id);
          }}
          className="pressable relative flex min-h-10 items-start gap-2.5 rounded-xl border-2 border-transparent px-3 py-2.5 text-left text-body font-bold leading-5 tap-target"
        >
          {/* MOTION.md S8, as a fade in its own row: a shared layoutId measured on the page drifts off its row while the column is sticky. */}
          <AnimatePresence initial={false}>
            {active === s.id && (
              <m.span
                aria-hidden
                data-slot="stop-index-active"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={t({ duration: DURATION.base, ease: EASE_POP })}
                className="absolute -inset-0.5 rounded-xl border-2 border-border bg-teal/15"
              />
            )}
          </AnimatePresence>
          <span aria-hidden className={cn("relative mt-1 size-3 shrink-0 rounded-full border-2 border-border", s.dotClass)} />
          <span className="relative min-w-0 flex-1 overflow-hidden text-ellipsis">{s.name}</span>
          <span className="relative ml-auto shrink-0 whitespace-nowrap text-meta font-semibold leading-5 tabular-nums text-muted-foreground">
            {s.dates}
          </span>
        </button>
      ))}
    </nav>
  );
}

export function StopPicker({ stops, className }: { stops: { id: string; name: string }[]; className?: string }) {
  const { openIds, jumpTo } = useDayByDay();
  const openName = stops.find((s) => s.id === openIds.findLast((id) => stops.some((x) => x.id === id)))?.name;
  const picked = useRef<string | null>(null);

  return (
    <div className={cn("min-w-0", className)}>
      <ResponsiveMenu>
        <ResponsiveMenuTrigger asChild>
          <button
            type="button"
            className="pressable inline-flex min-h-11 max-w-full items-center gap-1 rounded-full border-2 border-border bg-card px-4 py-1.5 text-left text-body font-bold"
          >
            <span className="min-w-0">{openName ?? "Stops"}</span>
            <ChevronDown aria-hidden className="size-4 shrink-0" />
          </button>
        </ResponsiveMenuTrigger>
        {/* Portalled to <body>, outside the page's light root: force light here too. */}
        {/* Jump once the menu has closed: while open, the page is scroll-locked and the scroll never lands. */}
        <ResponsiveMenuContent
          align="end"
          data-theme="light"
          className="light"
          title="Jump to a day"
          onCloseAutoFocus={() => {
            const id = picked.current;
            picked.current = null;
            if (id) jumpTo(id);
          }}
        >
          {stops.map((s) => (
            <ResponsiveMenuItem key={s.id} onSelect={() => (picked.current = s.id)} className="min-h-11 font-bold">
              {s.name}
            </ResponsiveMenuItem>
          ))}
        </ResponsiveMenuContent>
      </ResponsiveMenu>
    </div>
  );
}
