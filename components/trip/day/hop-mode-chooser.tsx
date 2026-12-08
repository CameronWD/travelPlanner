"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Check, ChevronDown } from "lucide-react";
import { ResponsiveMenu, ResponsiveMenuContent, ResponsiveMenuItem, ResponsiveMenuTrigger } from "@/components/ui/responsive-menu";
import { toastRefused, toastRejected } from "@/components/ui/action-failure";
import { setHopMode } from "@/server/actions/hop-modes";
import type { HopModeChoice } from "@/lib/travel-times/hops";

// Wraps to two lines at most and never outgrows its column; a long "from …" name ends in an ellipsis.
export const HOP_PILL = "inline-flex min-w-0 max-w-full items-center rounded-sm bg-muted px-2.5 py-0.5 text-left text-meta font-bold text-muted-foreground";
export const HOP_PILL_TEXT = "line-clamp-2 min-w-0 break-words";

const HOP_MODE_LABEL: Record<HopModeChoice, string> = { WALK: "Walk", TRANSIT: "Public transport", DRIVE: "Drive" };
const OPTIONS: { value: HopModeChoice | null; label: string }[] = [
  { value: null, label: "Automatic" },
  { value: "WALK", label: HOP_MODE_LABEL.WALK },
  { value: "TRANSIT", label: HOP_MODE_LABEL.TRANSIT },
  { value: "DRIVE", label: HOP_MODE_LABEL.DRIVE },
];

export interface HopModeChooserProps {
  fromItemId: string;
  toItemId: string;
  mode: HopModeChoice;
  modeSetByHand: boolean;
}

export function HopModeChooser({ fromItemId, toItemId, mode, modeSetByHand, pill }: HopModeChooserProps & { pill?: string }) {
  const [isPending, startTransition] = React.useTransition();
  const current = modeSetByHand ? mode : null;

  function choose(next: HopModeChoice | null) {
    if (next === current) return;
    startTransition(async () => {
      try {
        const r = await setHopMode(fromItemId, toItemId, next);
        if (!r.success) toastRefused(r, "Couldn’t change how that hop is travelled.");
      } catch {
        toastRejected("Couldn’t change how that hop is travelled.");
      }
    });
  }

  return (
    <ResponsiveMenu>
      <ResponsiveMenuTrigger
        disabled={isPending}
        aria-busy={isPending || undefined}
        aria-label={`${pill ? `${pill}. ` : ""}How this hop is travelled: ${current ? HOP_MODE_LABEL[current] : "Automatic"}`}
        className={cn(
          "tap-target inline-flex items-center gap-1 text-meta font-bold focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
          pill ? HOP_PILL : "shrink-0 rounded-md border-2 border-border bg-card px-2 py-0.5",
        )}
      >
        {pill ? <span className={HOP_PILL_TEXT}>{pill}</span> : current ? HOP_MODE_LABEL[current] : "Automatic"}
        <ChevronDown className="size-3 shrink-0" strokeWidth={2.5} aria-hidden />
      </ResponsiveMenuTrigger>
      <ResponsiveMenuContent align="end" title="How you travel this hop">
        {OPTIONS.map((o) => (
          <ResponsiveMenuItem key={o.label} onSelect={() => choose(o.value)} aria-current={o.value === current ? "true" : undefined}>
            <span className="w-4">{o.value === current ? <Check className="size-4" aria-hidden /> : null}</span>
            {o.label}
          </ResponsiveMenuItem>
        ))}
      </ResponsiveMenuContent>
    </ResponsiveMenu>
  );
}
