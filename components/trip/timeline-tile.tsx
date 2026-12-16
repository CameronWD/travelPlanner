import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * 28px outlined tile (onthego.jsx Today timeline). `className` sets its fill:
 * an item's category hue (identity, from lib/hues.ts) or neutral paper.
 */
export const tileSize = (large?: boolean) => (large ? "size-10 rounded-sm max-md:size-8" : "size-7 rounded-sm");

export function Tile({ icon: I, className, large }: { icon: LucideIcon | undefined; className: string; large?: boolean }) {
  return (
    <span
      data-testid="timeline-tile"
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center border-2 border-border",
        tileSize(large),
        className,
      )}
    >
      {I ? <I className={large ? "size-[18px] max-md:size-4" : "size-[15px]"} strokeWidth={2.5} /> : null}
    </span>
  );
}

export const NEUTRAL_TILE = "bg-background text-foreground";
/** Day view (large) rows colour by idea (HOME.md §0): sun = transport, lilac = a stay. */
export const TRANSPORT_TILE_LARGE = "island bg-sun text-on-accent";

export function TimeGutter({ time, large }: { time?: string | null; large?: boolean }) {
  // Kit Days.jsx: a 44px `--type-label` column in muted ink. Large (Day
  // view): a 46px 13px/800 column in ink, centred on the 40px tile.
  return (
    <span
      className={cn(
        "shrink-0 tabular-nums",
        large
          ? "w-[46px] text-meta leading-10 font-extrabold text-foreground max-md:w-[38px]"
          : "w-11 text-caption leading-7 font-bold text-muted-foreground",
      )}
    >
      {time ?? ""}
    </span>
  );
}

export function dayRowLayout(large?: boolean, alignTop?: boolean) {
  return large ? cn("gap-3 py-3 max-md:gap-2", alignTop ? "items-start" : "items-center") : "items-start gap-2.5 border-dotted py-2.5";
}
