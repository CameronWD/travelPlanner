import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { ScoreChip } from "@/components/snacks/score-chip";
import { SnackPhotoPlaceholder } from "@/components/snacks/snack-photo-placeholder";
import { cn } from "@/lib/cn";
import { snackHighlights, sortSnacks, type SnackView } from "@/lib/snacks";
import { PolaroidPhoto } from "./polaroid-photo";

const TONE = { best: "bg-teal", worst: "bg-coral", divisive: "bg-lilac", favourite: "bg-sun" } as const;

const RECENT_COUNT = 4;

const shownScores = (s: SnackView) => s.verdicts.flatMap((v) => (v.hidden || v.score === null ? [] : [v.score]));

export const placeLine = (s: SnackView) => [s.stop?.name ?? "On the way", s.where.trim()].filter(Boolean).join(" · ");

export interface SnackTileModel {
  key: string;
  label: string | null;
  tone: keyof typeof TONE | null;
  snack: SnackView;
  score: ReactNode;
}

export function highlightTiles(snacks: SnackView[]): SnackTileModel[] {
  const h = snackHighlights(snacks);
  if (!h) return [];
  const divisive = h.divisive;
  const scores = divisive ? shownScores(divisive) : [];
  return [
    { key: "best", label: "Best", tone: "best", snack: h.best, score: <ScoreChip score={h.best.combined!} /> },
    { key: "worst", label: "Worst", tone: "worst", snack: h.worst, score: <ScoreChip score={h.worst.combined!} /> },
    ...(divisive
      ? [
          {
            key: "divisive",
            label: "Most divisive",
            tone: "divisive" as const,
            snack: divisive,
            score: (
              <span className="inline-flex items-center gap-1 text-meta font-extrabold">
                <ScoreChip score={Math.max(...scores)} />
                {" vs "}
                <ScoreChip score={Math.min(...scores)} />
              </span>
            ),
          },
        ]
      : []),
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

export function recentTiles(snacks: SnackView[]): SnackTileModel[] {
  return sortSnacks(snacks, "newest")
    .slice(0, RECENT_COUNT)
    .map((snack) => ({
      key: snack.id,
      label: null,
      tone: null,
      snack,
      score:
        snack.combined !== null ? (
          <ScoreChip score={snack.combined} />
        ) : (
          <span className="inline-flex rounded-full border-2 border-dashed border-border px-2.5 py-0.5 text-meta font-bold text-muted-foreground">
            Verdicts pending
          </span>
        ),
    }));
}

export function SnackTile({ tile, href }: { tile: SnackTileModel; href: string }) {
  return (
    <Link
      href={href as Route}
      aria-label={tile.label ? `${tile.label}, ${tile.snack.name}` : tile.snack.name}
      className="pressable flex h-full w-full flex-col gap-2 rounded-xl border-2 border-border bg-card p-2.5 text-left shadow-hard-4"
    >
      {tile.label && tile.tone && (
        <span
          aria-hidden
          className={cn(
            "max-w-full self-start truncate whitespace-nowrap rounded-full border-2 border-border px-2.5 py-0.5 font-display text-meta font-extrabold tracking-[-0.01em] text-on-accent",
            TONE[tile.tone],
          )}
        >
          {tile.label}
        </span>
      )}
      {tile.snack.photo ? (
        <PolaroidPhoto src={tile.snack.photo.smallUrl} alt={tile.snack.name} eager={false} className="aspect-[4/3]" />
      ) : (
        <SnackPhotoPlaceholder tile />
      )}
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words font-display text-body font-extrabold leading-tight tracking-[-0.02em]">{tile.snack.name}</p>
        <p className="mt-0.5 truncate text-meta font-semibold text-muted-foreground">{placeLine(tile.snack)}</p>
      </div>
      <div className="flex">{tile.score}</div>
    </Link>
  );
}
