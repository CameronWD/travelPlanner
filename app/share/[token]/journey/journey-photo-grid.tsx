"use client";

import { Fragment, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { avatarInput } from "@/lib/share/share-traveller";
import { formatDateRangeCompact, formatDayLabel, formatDayMonth } from "@/lib/dates";
import { HUE_CLASSES } from "@/lib/hues";
import { cn } from "@/lib/cn";
import type { JournalCard } from "../journal-polaroids";
import { NewTag } from "../share-visit";
import type { PhotoGroup } from "./journey-groups";

export type { PhotoGroup };

export interface JourneyPhotoGridProps {
  groups: PhotoGroup[];
  dayTitles?: Record<string, string>;
}

const EAGER = 6;

function useMedia(query: string, serverValue: boolean): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function JourneyPhotoGrid({ groups, dayTitles = {} }: JourneyPhotoGridProps) {
  const cols = useMedia("(min-width: 1024px)", false) ? 6 : 3;
  const reduced = useMedia("(prefers-reduced-motion: reduce)", false);
  const panelId = useId();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const thumbs = useRef(new Map<string, HTMLButtonElement>());

  const order = groups.flatMap((g) => g.photos);
  const openIndex = order.findIndex((c) => c.key === openKey);
  const open = openIndex >= 0 ? order[openIndex] : null;

  useEffect(() => {
    const hit = order.find((c) => c.anchor === window.location.hash.slice(1));
    // The hash is only readable after hydration; reading it in initial state would mismatch the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (hit) setOpenKey(hit.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const panel = panelRef.current;
    if (!openKey || !panel) return;
    const active = document.activeElement;
    // A Previous or Next that just became disabled, or a panel that moved rows, has dropped focus.
    if (!panel.contains(active) || (active instanceof HTMLButtonElement && active.disabled)) panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [openKey, reduced]);

  const close = () => {
    const key = openKey;
    setOpenKey(null);
    if (key) thumbs.current.get(key)?.focus();
  };
  const go = (i: number) => {
    if (i >= 0 && i < order.length) setOpenKey(order[i].key);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") go(openIndex - 1);
    else if (e.key === "ArrowRight") go(openIndex + 1);
    else if (e.key === "Escape") close();
    else return;
    e.preventDefault();
  };

  return (
    <div>
      {groups.map((g) => {
        const openHere = g.photos.findIndex((c) => c.key === openKey);
        const panelAfter = openHere < 0 ? -1 : Math.min(g.photos.length - 1, Math.floor(openHere / cols) * cols + cols - 1);
        return (
          <section key={g.key} className="mt-6">
            <h2 className="flex items-baseline gap-2">
              <span aria-hidden className={cn("inline-block size-3.5 shrink-0 translate-y-0.5 rounded-full", HUE_CLASSES[g.hue].dot)} />
              <span className="font-display text-section font-extrabold tracking-[-0.02em]">{g.stopName}</span>
              <span className="text-body font-semibold text-muted-foreground">
                {g.arriveDate && g.departDate ? `${formatDateRangeCompact(g.arriveDate, g.departDate)} · ` : ""}
                {plural(g.photos.length, "photo")}
              </span>
            </h2>
            <ul className="mt-2 grid grid-cols-3 gap-1.5 lg:grid-cols-6 lg:gap-2">
              {g.photos.map((card, i) => (
                <Fragment key={card.key}>
                  <li>
                    <button
                      ref={(el) => {
                        if (el) thumbs.current.set(card.key, el);
                        else thumbs.current.delete(card.key);
                      }}
                      id={card.anchor}
                      type="button"
                      onClick={() => setOpenKey(openKey === card.key ? null : card.key)}
                      aria-expanded={openKey === card.key}
                      aria-controls={openKey === card.key ? panelId : undefined}
                      className={cn(
                        "relative block aspect-square w-full scroll-mt-20 overflow-hidden rounded-md border-2 border-border bg-muted",
                        openKey === card.key && "outline outline-[3px] outline-offset-1 outline-coral",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={card.thumbUrl}
                        alt=""
                        loading={order.indexOf(card) < EAGER ? "eager" : "lazy"}
                        decoding="async"
                        width={200}
                        height={200}
                        className="block size-full object-cover"
                      />
                      <span className="sr-only">{`Open ${card.author.firstName}’s photo from ${formatDayLabel(card.dateISO)} `}</span>
                      <span className="absolute right-1 top-1 flex">
                        <NewTag createdAt={card.createdAt} />
                      </span>
                      <span aria-hidden className="absolute bottom-1 left-1 rounded-sm bg-background/90 px-1 text-caption font-extrabold leading-tight">
                        {formatDayMonth(card.dateISO)}
                      </span>
                    </button>
                  </li>
                  {i === panelAfter && open && (
                    <li className="col-span-3 lg:col-span-6">
                      <OpenPhoto
                        ref={panelRef}
                        id={panelId}
                        card={open}
                        title={dayTitles[open.dateISO]}
                        position={`${openIndex + 1} of ${order.length}`}
                        onPrev={openIndex > 0 ? () => go(openIndex - 1) : null}
                        onNext={openIndex < order.length - 1 ? () => go(openIndex + 1) : null}
                        onClose={close}
                        onKeyDown={onKeyDown}
                      />
                    </li>
                  )}
                </Fragment>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function OpenPhoto({
  ref,
  id,
  card,
  title,
  position,
  onPrev,
  onNext,
  onClose,
  onKeyDown,
}: {
  ref: React.Ref<HTMLDivElement>;
  id: string;
  card: JournalCard;
  title?: string;
  position: string;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  onClose: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}) {
  return (
    <div
      ref={ref}
      id={id}
      role="region"
      aria-label={`Photo ${position}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="my-1 scroll-mt-20 overflow-hidden rounded-xl border-2 border-border bg-card shadow-hard-4 outline-none focus-visible:ring-[3px] focus-visible:ring-coral lg:flex"
    >
      <div className="relative bg-muted lg:w-2/3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={card.photoUrl}
          alt={`Photo from ${card.author.firstName}`}
          decoding="async"
          width={800}
          height={600}
          className="block h-[44svh] w-full object-contain lg:h-[min(70vh,640px)]"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photo"
          className="absolute right-2 top-2 inline-flex size-10 items-center justify-center rounded-full border-2 border-border bg-card"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="flex flex-col border-t-2 border-border p-3 lg:w-1/3 lg:border-l-2 lg:border-t-0 lg:p-5">
        <div className="flex items-center gap-2">
          <TravellerAvatar traveller={avatarInput(card.author)} size={32} />
          <p className="min-w-0 text-body font-extrabold">
            {card.author.firstName}
            <span className="block text-meta font-semibold text-muted-foreground">
              {formatDayLabel(card.dateISO)}
              {title ? ` · ${title}` : ""}
            </span>
          </p>
          <NewTag createdAt={card.createdAt} />
        </div>
        {card.body && <p className="mt-2 whitespace-pre-wrap text-body font-semibold leading-[1.5]">{card.body}</p>}
        <div className="mt-3 flex items-center justify-between gap-2 lg:mt-auto lg:pt-4">
          <Button variant="secondary" size="md" onClick={onPrev ?? undefined} disabled={!onPrev}>
            <ChevronLeft aria-hidden />
            Previous
          </Button>
          <span aria-hidden className="text-meta font-bold text-muted-foreground">
            {position}
          </span>
          <Button variant="secondary" size="md" onClick={onNext ?? undefined} disabled={!onNext}>
            Next
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
