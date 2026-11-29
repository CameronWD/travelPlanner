import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * 28px outlined tile (onthego.jsx Today timeline). `className` sets its fill:
 * an item's category hue (identity, from lib/hues.ts) or neutral paper.
 */
export function Tile({ icon: I, className, large }: { icon: LucideIcon | undefined; className: string; large?: boolean }) {
  return (
    <span
      data-testid="timeline-tile"
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center border-2 border-border",
        // Explicit 12px: this repo's rounded-xl is 24px (a circle at 40px).
        large ? "size-10 rounded-[12px] max-md:size-8 max-md:rounded-[10px]" : "size-7 rounded-sm",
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
