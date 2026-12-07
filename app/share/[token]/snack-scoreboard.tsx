"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { ScoreChip } from "@/components/snacks/score-chip";
import { SnackPhotoPlaceholder } from "@/components/snacks/snack-photo-placeholder";
import { cn } from "@/lib/cn";
import { snackHighlights, type SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { PolaroidPhoto } from "./polaroid-photo";
import { SnackScoreboardSheet, placeLine } from "./snack-scoreboard-sheet";

const TILTS = [-1.5, 1, -1, 1.5];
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
  const panelId = useId();
  const tiles = highlightTiles(snacks);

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
        <ul aria-label="Highlights" className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
          {tiles.map((tile, i) => (
            <li key={tile.key} className="min-w-0">
              <div
                role="group"
                aria-label={tile.label}
                style={{ "--tp-tilt": `${TILTS[i % TILTS.length]}deg` } as CSSProperties}
                className="flex h-full flex-col gap-2 rounded-2xl border-2 border-border bg-card p-2.5 shadow-hard-4 [rotate:var(--tp-tilt)]"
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
              </div>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="pressable mt-4 inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-border bg-card px-4 text-[13px] font-bold"
      >
        All snacks
        <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>

      <div id={panelId}>
        <SnackScoreboardSheet snacks={snacks} chips={chips} open={open} onOpenChange={setOpen} focusSnackId={null} />
      </div>
    </section>
  );
}
