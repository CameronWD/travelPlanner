import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn";
import type { DayFlag } from "@/lib/day-view-loader";
import { MarkFineButton } from "@/components/trip/marked-fine";
import { SetArrivalButton } from "@/components/trip/set-arrival-button";

export function DayFlagLine({ tripId, flag }: { tripId?: string; flag: DayFlag }) {
  const actions = tripId && (flag.fine || flag.rearrive);
  return (
    <div data-slot="day-flag" className="island flex items-start gap-2 rounded-xl bg-sun px-3 py-2 text-meta font-semibold">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} aria-label="Warning" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <p className="min-w-0 break-words">{flag.message}</p>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">
            {flag.rearrive ? <SetArrivalButton tripId={tripId} rearrive={flag.rearrive} /> : null}
            {flag.fine ? <MarkFineButton tripId={tripId} target={flag.fine} /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function DayFlagLines({ tripId, flags, className }: { tripId?: string; flags: readonly DayFlag[] | undefined; className?: string }) {
  if (!flags?.length) return null;
  return (
    <div data-slot="day-flags" className={cn("flex flex-col gap-1.5", className)}>
      {flags.map((f) => (
        <DayFlagLine key={f.id} tripId={tripId} flag={f} />
      ))}
    </div>
  );
}
