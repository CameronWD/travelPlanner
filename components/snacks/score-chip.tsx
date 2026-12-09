import { cn } from "@/lib/cn";
import { scoreBand, type ScoreBand } from "@/lib/snacks";

export const BAND_CLASS: Record<ScoreBand, string> = {
  low: "bg-coral text-on-accent",
  mid: "bg-sun text-on-accent",
  high: "bg-teal text-on-accent",
};

const SIZE_CLASS = {
  sm: "h-6 min-w-7 px-1.5 text-meta",
  md: "h-8 min-w-10 px-2.5 text-body",
} as const;

export const SKIPPED_VERDICT = "Skipped";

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

export function VerdictChip({ score, size = "md" }: { score: number | null; size?: "sm" | "md" }) {
  if (score !== null) return <ScoreChip score={score} size={size} />;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border-2 border-dashed border-border-soft font-display font-extrabold leading-none text-muted-foreground",
        SIZE_CLASS[size],
        size === "sm" && "px-2",
      )}
    >
      {SKIPPED_VERDICT}
    </span>
  );
}
