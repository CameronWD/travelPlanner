"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { ScoreChip } from "@/components/snacks/score-chip";
import { SnackPhotoPlaceholder } from "@/components/snacks/snack-photo-placeholder";
import { cn } from "@/lib/cn";
import { snackHighlights, sortSnacks, type SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { PolaroidPhoto } from "./polaroid-photo";

const ALL = "all";
const TILTS = [-1.5, 1, -1, 1.5];
const TONE = { best: "bg-teal", worst: "bg-coral", divisive: "bg-lilac", favourite: "bg-sun" } as const;

const placeLine = (s: SnackView) => [s.stop?.name ?? "On the way", s.where.trim()].filter(Boolean).join(" · ");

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
  const [filter, setFilter] = useState(ALL);
  const panelId = useId();
  const tiles = highlightTiles(snacks);
  const shown = sortSnacks(
    filter === ALL ? snacks : snacks.filter((s) => (s.stop?.id ?? "on-the-way") === filter),
    "best",
  );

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
                  <p className="mt-0.5 line-clamp-1 break-words text-xs font-semibold text-muted-foreground">{placeLine(tile.snack)}</p>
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
        {open && (
          <>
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
            <ul aria-label="All snacks" className="mt-3 grid gap-3 lg:grid-cols-2 lg:gap-5">
              {shown.map((s) => (
                <SnackRow key={s.id} snack={s} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function SnackRow({ snack }: { snack: SnackView }) {
  const verdicts = snack.verdicts.flatMap((v) => (v.hidden ? [] : [v]));
  return (
    <li className="min-w-0 rounded-2xl border-2 border-border bg-card p-3 shadow-hard-4">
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
