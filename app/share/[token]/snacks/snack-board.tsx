"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { ScoreChip } from "@/components/snacks/score-chip";
import { cn } from "@/lib/cn";
import { sortSnacks, type SnackSort, type SnackView } from "@/lib/snacks";
import type { ShareSnackChip } from "@/lib/share/snacks-view";
import { PolaroidPhoto } from "../polaroid-photo";
import { SnackTile, highlightTiles, placeLine } from "../snack-tiles";

const ALL = "all";

const SORTS: { key: SnackSort; text: string }[] = [
  { key: "newest", text: "Newest" },
  { key: "best", text: "Best" },
];

const pillClass = (pressed: boolean) =>
  cn(
    "pressable inline-flex min-h-10 items-center rounded-full border-2 border-border px-3.5 text-meta font-bold",
    pressed ? "bg-foreground text-background" : "bg-card",
  );

const hashSnackId = () => {
  if (typeof window === "undefined") return null;
  return /^#snack-(.+)$/.exec(window.location.hash)?.[1] ?? null;
};

export function SnackBoard({ snacks, chips }: { snacks: SnackView[]; chips: ShareSnackChip[] }) {
  const [filter, setFilter] = useState(ALL);
  const [sort, setSort] = useState<SnackSort>("newest");
  const [focus, setFocus] = useState<{ id: string } | null>(() => {
    const id = hashSnackId();
    return id ? { id } : null;
  });
  const [openSnackId, setOpenSnackId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const tiles = highlightTiles(snacks);
  const shown = sortSnacks(filter === ALL ? snacks : snacks.filter((s) => (s.stop?.id ?? "on-the-way") === filter), sort);

  useEffect(() => {
    if (!focus) return;
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-snack-row]");
    Array.from(rows ?? [])
      .find((r) => r.dataset.snackRow === focus.id)
      ?.scrollIntoView({ block: "start" });
  }, [focus]);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-section font-extrabold tracking-[-0.03em] lg:text-page">Snack scoreboard</h1>
        <span className="shrink-0 rounded-full border-2 border-border bg-sun px-2.5 py-0.5 text-meta font-extrabold tabular-nums text-on-accent">
          {snacks.length} tried
        </span>
      </div>

      {snacks.length === 0 ? (
        <p className="mt-4 text-body font-semibold text-muted-foreground">No Snacks yet.</p>
      ) : (
        <>
          {tiles.length > 0 && (
            <ul
              aria-label="Highlights"
              className="-mx-4 mt-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:scroll-px-6 sm:px-6 md:mx-0 md:grid md:snap-none md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-4 lg:gap-5"
            >
              {tiles.map((tile) => (
                <li
                  key={tile.key}
                  onClick={() => {
                    setFilter(ALL);
                    setFocus({ id: tile.snack.id });
                  }}
                  className="w-[78%] max-w-[300px] shrink-0 snap-start md:w-auto md:max-w-none md:min-w-0"
                >
                  <SnackTile tile={tile} href={`#snack-${tile.snack.id}`} />
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Filter by Stop" className="flex flex-wrap gap-2">
              {[{ key: ALL, text: "All" }, ...chips.map((c) => ({ key: c.key, text: `${c.label} (${c.count})` }))].map((c) => (
                <button key={c.key} type="button" aria-pressed={filter === c.key} onClick={() => setFilter(c.key)} className={pillClass(filter === c.key)}>
                  {c.text}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Sort" className="flex gap-2">
              {SORTS.map((s) => (
                <button key={s.key} type="button" aria-pressed={sort === s.key} onClick={() => setSort(s.key)} className={pillClass(sort === s.key)}>
                  {s.text}
                </button>
              ))}
            </div>
          </div>

          <ul ref={listRef} aria-label="All snacks" className="mt-4 grid gap-3 lg:grid-cols-2 lg:gap-5">
            {shown.map((s) => (
              <SnackRow key={s.id} snack={s} open={openSnackId === s.id} onToggle={() => setOpenSnackId(openSnackId === s.id ? null : s.id)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function SnackRow({ snack, open, onToggle }: { snack: SnackView; open: boolean; onToggle: () => void }) {
  const verdicts = snack.verdicts.flatMap((v) => (v.hidden ? [] : [v]));
  return (
    <li id={`snack-${snack.id}`} data-snack-row={snack.id} className="min-w-0 scroll-mt-20 rounded-xl border-2 border-border bg-card p-3 shadow-hard-4">
      {snack.photo && open && (
        <div className="flex justify-center">
          <div className="relative mx-auto mb-3 w-fit max-w-full">
            <button type="button" onClick={onToggle} aria-label={`Close photo of ${snack.name}`} className="block max-w-full">
              <PolaroidPhoto
                src={snack.photo.url}
                alt={snack.name}
                eager
                className="inline-block w-auto max-w-full"
                imgClassName="h-auto w-auto max-w-full max-h-[44svh] lg:max-h-[min(70vh,640px)] object-contain"
              />
            </button>
            <button
              type="button"
              onClick={onToggle}
              aria-label="Close photo"
              className="absolute right-2 top-2 inline-flex size-10 items-center justify-center rounded-full border-2 border-border bg-card"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
        </div>
      )}
      <div className="flex items-start gap-3">
        {snack.photo && !open && (
          <button type="button" onClick={onToggle} aria-expanded={false} aria-label={`Open photo of ${snack.name}`} className="shrink-0">
            <PolaroidPhoto src={snack.photo.smallUrl} alt={snack.name} eager={false} className="size-14" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-display text-title font-extrabold leading-tight tracking-[-0.02em]">{snack.name}</h3>
          <p className="mt-0.5 break-words text-meta font-semibold text-muted-foreground">{placeLine(snack)}</p>
          {snack.combined === null && (
            <p className="mt-1.5 inline-flex rounded-full border-2 border-dashed border-border px-2.5 py-0.5 text-meta font-bold text-muted-foreground">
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
                <p className="text-meta font-extrabold leading-6">{v.author.name}</p>
                {v.comment.trim() && <p className="whitespace-pre-wrap break-words text-body font-semibold leading-[1.4]">{v.comment}</p>}
              </div>
              {v.score !== null && <ScoreChip score={v.score} size="sm" />}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
