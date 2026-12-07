import Link from "next/link";
import type { Route } from "next";
import type { SnackView } from "@/lib/snacks";
import type { ShareStage } from "@/lib/share/view";
import { SnackTile, highlightTiles, recentTiles } from "./snack-tiles";

export function SnackScoreboard({ token, stage, snacks }: { token: string; stage: ShareStage; snacks: SnackView[] }) {
  const highlights = stage === "after" ? highlightTiles(snacks) : [];
  const showingHighlights = highlights.length > 0;
  const tiles = showingHighlights ? highlights : recentTiles(snacks);
  const snacksHref = `/share/${token}/snacks`;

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
          aria-label={showingHighlights ? "Highlights" : "Latest"}
          className="-mx-4 mt-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:scroll-px-6 sm:px-6 md:mx-0 md:grid md:snap-none md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-4 lg:gap-5"
        >
          {tiles.map((tile) => (
            <li key={tile.key} className="w-[78%] max-w-[300px] shrink-0 snap-start md:w-auto md:max-w-none md:min-w-0">
              <SnackTile tile={tile} href={`${snacksHref}#snack-${tile.snack.id}`} />
            </li>
          ))}
        </ul>
      )}

      <Link
        href={snacksHref as Route}
        className="pressable mt-4 inline-flex min-h-11 items-center rounded-full border-2 border-border bg-card px-4 text-[13px] font-bold"
      >
        See all {snacks.length}
      </Link>
    </section>
  );
}
