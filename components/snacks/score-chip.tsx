import { cn } from "@/lib/cn";
import { scoreBand, type ScoreBand } from "@/lib/snacks";

export const BAND_CLASS: Record<ScoreBand, string> = {
  low: "bg-coral text-on-accent",
  mid: "bg-sun text-on-accent",
  high: "bg-teal text-on-accent",
};

const SIZE_CLASS = {
  sm: "h-6 min-w-7 px-1.5 text-xs",
  md: "h-8 min-w-10 px-2.5 text-[15px]",
} as const;

export function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function ScoreChip({ score, size = "md", className }: { score: number; size?: "sm" | "md"; className?: string }) {
  const band = scoreBand(score);
  const label = formatScore(score);
  return (
    <span
      role="img"
      aria-label={`Score ${label}`}
      data-band={band}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border-2 border-border font-display font-extrabold leading-none tabular-nums",
        BAND_CLASS[band],
        SIZE_CLASS[size],
        className,
      )}
    >
      {label}
    </span>
  );
}
