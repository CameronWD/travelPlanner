"use client";

import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { ScoreChip } from "@/components/snacks/score-chip";
import { cn } from "@/lib/cn";
import { sortSnacks, type SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { PolaroidPhoto } from "./polaroid-photo";

const ALL = "all";

export const placeLine = (s: SnackView) => [s.stop?.name ?? "On the way", s.where.trim()].filter(Boolean).join(" · ");

interface SnackScoreboardSheetProps {
  snacks: SnackView[];
  chips: ShareSnackChip[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  focusSnackId: string | null;
}

export function SnackScoreboardSheet({ snacks, chips, open, onOpenChange, focusSnackId }: SnackScoreboardSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="p-0">
        <SheetBody snacks={snacks} chips={chips} focusSnackId={focusSnackId} />
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ snacks, chips, focusSnackId }: Pick<SnackScoreboardSheetProps, "snacks" | "chips" | "focusSnackId">) {
  const [filter, setFilter] = useState(ALL);
  const listRef = useRef<HTMLUListElement>(null);
  const shown = sortSnacks(
    filter === ALL ? snacks : snacks.filter((s) => (s.stop?.id ?? "on-the-way") === filter),
    "best",
  );

  useEffect(() => {
    if (!focusSnackId) return;
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-snack-row]");
    Array.from(rows ?? [])
      .find((r) => r.dataset.snackRow === focusSnackId)
      ?.scrollIntoView({ block: "start" });
  }, [focusSnackId]);

  return (
    <>
      <div className="px-4 pb-2 pt-5">
        <SheetTitle className="font-display text-2xl font-extrabold tracking-[-0.03em]">Snack scoreboard</SheetTitle>
        <SheetDescription className="sr-only">Every Snack, best first.</SheetDescription>
        <div role="group" aria-label="Filter by Stop" className="mt-3 flex flex-wrap gap-2">
          {[{ key: ALL, text: "All" }, ...chips.map((c) => ({ key: c.key, text: `${c.label} (${c.count})` }))].map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={filter === c.key}
              onClick={() => setFilter(c.key)}
              className={cn(
                "pressable inline-flex min-h-10 items-center rounded-full border-2 border-border px-3.5 text-[13px] font-bold",
                filter === c.key ? "bg-foreground text-background" : "bg-card",
              )}
            >
              {c.text}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2">
        <ul ref={listRef} aria-label="All snacks" className="grid gap-3 lg:grid-cols-2 lg:gap-5">
          {shown.map((s) => (
            <SnackRow key={s.id} snack={s} />
          ))}
        </ul>
      </div>
    </>
  );
}

function SnackRow({ snack }: { snack: SnackView }) {
  const verdicts = snack.verdicts.flatMap((v) => (v.hidden ? [] : [v]));
  return (
    <li data-snack-row={snack.id} className="min-w-0 rounded-2xl border-2 border-border bg-card p-3 shadow-hard-4">
      <div className="flex items-start gap-3">
        {snack.photo && <PolaroidPhoto src={snack.photo.smallUrl} alt={snack.name} eager={false} className="size-14 shrink-0" />}
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-display text-[17px] font-extrabold leading-tight tracking-[-0.02em]">{snack.name}</h3>
          <p className="mt-0.5 break-words text-[13px] font-semibold text-muted-foreground">{placeLine(snack)}</p>
          {snack.combined === null && (
            <p className="mt-1.5 inline-flex rounded-full border-2 border-dashed border-border px-2.5 py-0.5 text-xs font-bold text-muted-foreground">
              Verdicts pending
            </p>
          )}
        </div>
        {snack.combined !== null && <ScoreChip score={snack.combined} />}
      </div>
      {verdicts.length > 0 && (
        <ul aria-label={`Verdicts on ${snack.name}`} className="mt-3 grid gap-2.5 border-t-2 border-dashed border-border pt-3">
          {verdicts.map((v) => (
            <li key={v.author.id} className="flex items-start gap-2">
              <TravellerAvatar traveller={v.author} size={24} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-extrabold leading-6">{v.author.name}</p>
                {v.comment.trim() && <p className="whitespace-pre-wrap break-words text-sm font-medium leading-[1.4]">{v.comment}</p>}
              </div>
              <ScoreChip score={v.score} size="sm" />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
