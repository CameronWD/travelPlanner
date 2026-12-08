"use client";

import * as React from "react";
import { AnimatePresence, m, useReducedMotion, useTransform } from "motion/react";
import { StatusPill } from "@/components/trips/status-pill";
import { NextStepChip } from "@/components/trips/next-step-chip";
import { Polaroid } from "@/components/trips/polaroid";
import { CoverStamp, stampPlace } from "@/components/trips/cover-stamp";
import { BigNumberBlock } from "@/components/trips/trip-card";
import { TripCardHeroView } from "@/components/trips/trip-card-hero";
import { useTween } from "@/components/money/use-tween";
import { cardBigNumber } from "@/lib/trips/trip-status";
import { formatDateRangeCompact, formatNights, nightsBetween } from "@/lib/dates";
import { previewModel, type PreviewInput, type PreviewModel } from "./preview-model";
import { cn } from "@/lib/cn";
import { DURATION } from "@/lib/motion";

// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_NUMBER = "text-[72px]";
// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_NUMBER_MD = "md:text-[84px]";
const FIRST_COUNT_DURATION = 0.6;

const EASE_POP: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

/**
 * The sleeps number (MOTION N7): 0 → value over 600ms on mount, then old → new
 * over 320ms. On a motion value, so counting doesn't re-render per frame.
 */
function CountUp({ value }: { value: number }) {
  const reduce = useReducedMotion() === true;
  // State, not a ref: it picks the duration during render. It isn't a tween dep,
  // so its flip just after mount doesn't restart the count.
  const [first, setFirst] = React.useState(true);
  React.useEffect(() => {
    if (first) void Promise.resolve().then(() => setFirst(false));
  }, [first]);
  const mv = useTween(value, { from: 0, duration: first ? FIRST_COUNT_DURATION : DURATION.slow, skip: reduce, ease: EASE_POP });
  const text = useTransform(mv, (v) => String(Math.round(v)));
  return <m.span data-count-up className="tabular-nums">{text}</m.span>;
}

function BottomContent({ bottom }: { bottom: PreviewModel["bottom"] }) {
  if (bottom.kind === "skeleton") {
    return (
      <div data-preview-skeleton className="flex flex-col gap-2">
        <span className="h-3.5 w-[120px] rounded-full bg-foreground/15" />
        <span className="h-3.5 w-[84px] rounded-full bg-foreground/15" />
      </div>
    );
  }
  if (bottom.kind === "rough") {
    return <BigNumberBlock big={{ value: bottom.month, unit: null, lead: "Sometime in" }} numberClass="" unitClass="" />;
  }
  return (
    <BigNumberBlock
      big={bottom.big}
      valueNode={<CountUp value={Number(bottom.big.value)} />}
      numberClass={`${HERO_NUMBER} leading-[0.85] tracking-[-0.06em] ${HERO_NUMBER_MD}`}
      // The label lands 100ms after the 600ms count (MOTION N7).
      unitClass="text-title leading-[1.02] md:text-section tp-fade-in [animation-delay:700ms] [animation-fill-mode:backwards] motion-reduce:[animation-delay:0s]"
    />
  );
}

function Bottom({ bottom }: { bottom: PreviewModel["bottom"] }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div key={bottom.kind} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: DURATION.exit } }}>
        <BottomContent bottom={bottom} />
      </m.div>
    </AnimatePresence>
  );
}

function Cover({ m, coverUrl, size }: { m: PreviewModel; coverUrl?: string; size: "hero" | "small" }) {
  if (coverUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- local object URL
    return <img src={coverUrl} alt="" className="size-full object-cover" />;
  }
  return <CoverStamp name={m.title} place={m.stamp.place} startDate={m.stamp.startDate} dateLabel={m.stamp.dateLabel} hue="coral" size={size} />;
}

/** The stamp: pops when its word changes (MOTION N5). */
function PreviewStamp({ m }: { m: PreviewModel }) {
  return (
    <div data-stamp-press className="size-full">
      <div key={m.stamp.place} data-stamp-pop className="size-full tp-pop">
        <Cover m={m} size="hero" />
      </div>
    </div>
  );
}

/**
 * Plays a CSS animation class once on an existing element, removed when it ends.
 * Imperative so a remount (the stamp coming back after a photo is removed)
 * can't replay it: the press is once per draft (MOTION N6).
 */
function playOnce(el: Element | null, cls: string) {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth; // restart if it is somehow still running
  el.classList.add(cls);
  // Only its own animation: a descendant's animationend bubbles up here too.
  const onEnd = (e: Event) => {
    if (e.target !== el) return;
    el.removeEventListener("animationend", onEnd);
    el.classList.remove(cls);
  };
  el.addEventListener("animationend", onEnd);
}

/** The rubber-stamp press and polaroid wiggle, when `thunkKey` changes — never on mount. */
function useThunk(root: React.RefObject<HTMLDivElement | null>, thunkKey: number | undefined) {
  const played = React.useRef(thunkKey);
  // Layout effect: the press starts in the same frame as the date it stamps.
  React.useLayoutEffect(() => {
    if (played.current === thunkKey) return;
    played.current = thunkKey;
    playOnce(root.current?.querySelector("[data-stamp-press]") ?? null, "tp-stamp-thunk");
    playOnce(root.current?.querySelector("[data-polaroid]") ?? null, "tp-wiggle");
  }, [root, thunkKey]);
}

function Title({ m: model }: { m: PreviewModel }) {
  // No per-character motion: only the placeholder ↔ name swap cross-fades (MOTION N5).
  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.span
        key={model.placeholder ? "ph" : "name"}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: DURATION.fast }}
        className={cn(model.placeholder && "text-foreground/40")}
      >
        {model.title}
      </m.span>
    </AnimatePresence>
  );
}

/** Desktop preview column (NEW_TRIP.md §7): the real Trips hero, fed by the draft. */
export function TripPreview({ coverUrl, className, thunkKey, ...input }: PreviewInput & { coverUrl?: string; className?: string; thunkKey?: number }) {
  const model = previewModel(input);
  const root = React.useRef<HTMLDivElement>(null);
  useThunk(root, thunkKey);
  return (
    <div ref={root} data-testid="trip-preview" aria-hidden="true" inert className={cn("w-[420px] shrink-0 origin-center scale-100 @max-[480px]:scale-[0.85] @max-[400px]:scale-[0.75] @max-[320px]:scale-[0.6] @max-[250px]:scale-[0.5]", className)}>
      <p className="text-label text-foreground">On your trips page</p>
      <div className="mt-3">
        <TripCardHeroView
          className="md:w-[420px] md:shadow-hard-3 md:group-data-[lifted]/lift:shadow-hard-4"
          pill={<StatusPill kind={model.pill.kind} label={model.pill.label} />}
          dateLine={model.dateLine ?? undefined}
          name={<Title m={model} />}
          big={<Bottom bottom={model.bottom} />}
          chip={model.chip ? <NextStepChip row={{ id: "preview-first-stop", title: "Add your first stop", href: "#", tone: "coral", icon: "map-pin" }} /> : null}
          cover={
            <Polaroid size="hero">
              {/* Light-only paper (the preview is a light Polaroid in both themes):
                  [data-theme="light"] re-declares the hue ink tokens, so the
                  stamp's three labels take the dark ink shade instead of the
                  dark theme's pale one (W17). */}
              <div data-theme="light" className="light size-full">
                {/* Stamp ↔ photo cross-fade (MOTION N11). */}
                <AnimatePresence mode="wait" initial={false}>
                  <m.div key={coverUrl ?? "stamp"} className="size-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.base }}>
                    {coverUrl ? <Cover m={model} coverUrl={coverUrl} size="hero" /> : <PreviewStamp m={model} />}
                  </m.div>
                </AnimatePresence>
              </div>
            </Polaroid>
          }
        />
      </div>
      <p className="mt-3 text-body font-semibold text-muted-foreground">{model.caption}</p>
    </div>
  );
}

/** Phones, step 1: a 250px tilted mini card (NEW_TRIP.md §7 "Mobile"). */
export function TripPreviewMini(input: PreviewInput) {
  const hero = previewModel(input);
  // Its stamp is the small one, so it takes the small card's word; the full name would spill out of the ring.
  const m = { ...hero, stamp: { ...hero.stamp, place: stampPlace({ stops: [], name: (input.stampName ?? input.name).trim(), size: "small" }) || "TRIP" } };
  return (
    <div data-testid="trip-preview-mini" aria-hidden="true" className="island mx-auto mt-8 flex w-[250px] -rotate-2 gap-3 rounded-lg border-2 border-border bg-coral p-3.5 shadow-hard-2 md:hidden">
      <div className="flex min-w-0 flex-1 flex-col">
        <StatusPill kind={m.pill.kind} label={m.pill.label} className="self-start" />
        <p className={cn("mt-2 font-display text-section font-extrabold leading-[1.05] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden", m.placeholder && "text-foreground/40")}>{m.title}</p>
      </div>
      <div className="w-[70px] shrink-0 rotate-[5deg] self-center rounded-sm border-2 border-border bg-card p-1 pb-3">
        <div className="aspect-[3/4] overflow-hidden rounded-sm border-2 border-border">
          <Cover m={m} size="small" />
        </div>
      </div>
    </div>
  );
}

/** Phones, step 2: the coral countdown strip under the calendar. */
export function CountdownStrip({ startDate, endDate, today }: { startDate: string; endDate: string; today: string }) {
  const big = cardBigNumber({ kind: "up-next", startDate, endDate, today });
  return (
    <div data-testid="countdown-strip" className="island mt-3 flex items-center gap-3 rounded-xl border-2 border-border bg-coral px-4 py-2.5 text-on-accent md:hidden">
      <span className="font-display text-display font-extrabold leading-none tabular-nums">{big.value}</span>
      {big.unit ? (
        <span className="flex flex-col text-meta font-extrabold leading-tight">
          <span>{big.unit[0]}</span>
          <span>{big.unit[1]}</span>
        </span>
      ) : null}
      <span className="ml-auto flex flex-col text-right text-meta font-extrabold leading-tight tabular-nums">
        <span>{formatDateRangeCompact(startDate, endDate)}</span>
        <span>{formatNights(nightsBetween(startDate, endDate))}</span>
      </span>
    </div>
  );
}
