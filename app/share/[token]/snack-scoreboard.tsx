"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ScoreChip } from "@/components/snacks/score-chip";
import { SnackPhotoPlaceholder } from "@/components/snacks/snack-photo-placeholder";
import { cn } from "@/lib/cn";
import { snackHighlights, type SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { PolaroidPhoto } from "./polaroid-photo";
import { SnackScoreboardSheet, placeLine } from "./snack-scoreboard-sheet";

const TONE = { best: "bg-teal", worst: "bg-coral", divisive: "bg-lilac", favourite: "bg-sun" } as const;

const shownScores = (s: SnackView) => s.verdicts.flatMap((v) => (v.hidden ? [] : [v.score]));

interface Tile {
  key: string;
  label: string;
  tone: keyof typeof TONE;
  snack: SnackView;
  score: ReactNode;
}

function highlightTiles(snacks: SnackView[]): Tile[] {
  const h = snackHighlights(snacks);
  if (!h) return [];
  const scores = shownScores(h.divisive);
  return [
    { key: "best", label: "Best", tone: "best", snack: h.best, score: <ScoreChip score={h.best.combined!} /> },
    { key: "worst", label: "Worst", tone: "worst", snack: h.worst, score: <ScoreChip score={h.worst.combined!} /> },
    {
      key: "divisive",
      label: "Most divisive",
      tone: "divisive",
      snack: h.divisive,
      score: (
        <span className="inline-flex items-center gap-1 text-[13px] font-extrabold">
          <ScoreChip score={Math.max(...scores)} />
          {" vs "}
          <ScoreChip score={Math.min(...scores)} />
        </span>
      ),
    },
    ...h.favourites
      .filter((f) => f.snack.id !== h.best.id)
      .map(({ person, snack, score }) => ({
        key: `favourite-${person.id}`,
        label: `${person.name}'s favourite`,
        tone: "favourite" as const,
        snack,
        score: <ScoreChip score={score} />,
      })),
  ];
}

export function SnackScoreboard({ snacks, chips }: { snacks: SnackView[]; chips: ShareSnackChip[] }) {
  const [open, setOpen] = useState(false);
  const [focusSnackId, setFocusSnackId] = useState<string | null>(null);
  const entryPushed = useRef(false);
  const tiles = highlightTiles(snacks);

  useEffect(() => {
    const onPop = () => {
      entryPushed.current = false;
      setOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const openSheet = (snackId: string | null) => {
    setFocusSnackId(snackId);
    setOpen(true);
    if (!entryPushed.current) {
      window.history.pushState({ snackSheet: true }, "");
      entryPushed.current = true;
    }
  };

  const onOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next && entryPushed.current) {
      entryPushed.current = false;
      window.history.back();
    }
  }, []);

  return (
    <section aria-labelledby="snacks-heading" data-testid="share-snacks">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="snacks-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] lg:text-[28px]">
          Snack scoreboard
        </h2>
        <span className="shrink-0 rounded-full border-2 border-border bg-sun px-2.5 py-0.5 text-[13px] font-extrabold tabular-nums text-on-accent">
          {snacks.length} tried
        </span>
      </div>

      {tiles.length > 0 && (
        <ul
          aria-label="Highlights"
          className="-mx-4 mt-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:scroll-px-6 sm:px-6 md:mx-0 md:grid md:snap-none md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-4 lg:gap-5"
        >
          {tiles.map((tile) => (
            <li key={tile.key} className="w-[78%] max-w-[300px] shrink-0 snap-start md:w-auto md:max-w-none md:min-w-0">
              <button
                type="button"
                aria-label={`${tile.label}, ${tile.snack.name}`}
                onClick={() => openSheet(tile.snack.id)}
                className="pressable flex h-full w-full flex-col gap-2 rounded-2xl border-2 border-border bg-card p-2.5 text-left shadow-hard-4"
              >
                <span
                  aria-hidden
                  className={cn(
                    "max-w-full self-start truncate whitespace-nowrap rounded-full border-2 border-border px-2.5 py-0.5 font-display text-[13px] font-extrabold tracking-[-0.01em] text-on-accent",
                    TONE[tile.tone],
                  )}
                >
                  {tile.label}
                </span>
                {tile.snack.photo ? (
                  <PolaroidPhoto src={tile.snack.photo.smallUrl} alt={tile.snack.name} eager={false} className="aspect-[4/3]" />
                ) : (
                  <SnackPhotoPlaceholder tile />
                )}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words font-display text-[15px] font-extrabold leading-tight tracking-[-0.02em]">{tile.snack.name}</p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-muted-foreground">{placeLine(tile.snack)}</p>
                </div>
                <div className="flex">{tile.score}</div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => openSheet(null)}
        className="pressable mt-4 inline-flex min-h-11 items-center rounded-full border-2 border-border bg-card px-4 text-[13px] font-bold"
      >
        See all {snacks.length}
      </button>

      <SnackScoreboardSheet snacks={snacks} chips={chips} open={open} onOpenChange={onOpenChange} focusSnackId={focusSnackId} />
    </section>
  );
}
