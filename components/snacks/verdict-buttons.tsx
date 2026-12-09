"use client";

import * as React from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { scoreBand } from "@/lib/snacks";
import { VERDICT_COMMENT_MAX } from "@/lib/snack-limits";
import { BAND_CLASS, DIDNT_HAVE_IT } from "@/components/snacks/score-chip";

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export type VerdictPick = number | "didnt-have-it";

export function pickOf(verdict: { score: number | null } | null | undefined): VerdictPick | null {
  return verdict ? (verdict.score ?? "didnt-have-it") : null;
}

export function scoreOf(pick: VerdictPick): number | null {
  return pick === "didnt-have-it" ? null : pick;
}

export function VerdictButtons({
  value,
  onChange,
  disabled = false,
}: {
  value: VerdictPick | null;
  onChange: (pick: VerdictPick) => void;
  disabled?: boolean;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const focusable = typeof value === "number" ? value : 1;
  const didnt = value === "didnt-have-it";

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, score: number) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const target = e.key === "Home" ? 1 : e.key === "End" ? 10 : step ? Math.min(10, Math.max(1, score + step)) : null;
    if (target === null) return;
    e.preventDefault();
    onChange(target);
    refs.current[target - 1]?.focus();
  }

  return (
    <div className="@container flex flex-col gap-2">
      <div role="radiogroup" aria-label="Score out of 10" aria-disabled={disabled || undefined} className="grid grid-cols-5 gap-2 @[30rem]:grid-cols-10">
        {SCORES.map((score) => {
          const checked = value === score;
          return (
            <button
              key={score}
              ref={(el) => {
                refs.current[score - 1] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={score === focusable ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(score)}
              onKeyDown={(e) => onKeyDown(e, score)}
              className={cn(
                "h-11 min-w-10 rounded-md border-2 font-display text-body font-extrabold tabular-nums transition-[transform,box-shadow,background-color] duration-fast ease-pop",
                "focus-visible:outline-[3px] focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-45",
                checked
                  ? cn("-translate-x-px -translate-y-px border-border shadow-hard-1", BAND_CLASS[scoreBand(score)])
                  : "border-border-soft bg-card text-foreground hover:border-border active:translate-x-px active:translate-y-px",
              )}
            >
              {score}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-pressed={didnt}
        disabled={disabled}
        onClick={() => onChange("didnt-have-it")}
        className={cn(
          "h-11 self-start rounded-full border-2 border-dashed px-4 font-display text-meta font-extrabold transition-[transform,box-shadow,background-color] duration-fast ease-pop",
          "focus-visible:outline-[3px] focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-45",
          didnt
            ? "-translate-x-px -translate-y-px border-solid border-border bg-muted text-foreground shadow-hard-1"
            : "border-border-soft bg-card text-muted-foreground hover:border-border active:translate-x-px active:translate-y-px",
        )}
      >
        {DIDNT_HAVE_IT}
      </button>
    </div>
  );
}

export function VerdictComment({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (comment: string) => void;
  disabled?: boolean;
}) {
  const id = React.useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>Comment (optional)</Label>
        <span id={`${id}-count`} className="text-caption font-semibold tabular-nums text-muted-foreground">
          {value.length}/{VERDICT_COMMENT_MAX}
        </span>
      </div>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={VERDICT_COMMENT_MAX}
        aria-describedby={`${id}-count`}
        rows={2}
        disabled={disabled}
        className="min-h-16 resize-none"
      />
    </div>
  );
}
