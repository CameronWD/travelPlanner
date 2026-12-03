import { AlertTriangle, Clock } from "lucide-react";
import { cn } from "@/lib/cn";
import type { DayFlag } from "@/lib/day-view-loader";

export function DayFlagLine({ flag }: { flag: DayFlag }) {
  const warning = flag.severity === "warning";
  return (
    <div
      data-slot="day-flag"
      data-severity={flag.severity}
      className={cn(
        "flex items-start gap-2 text-[13px] font-semibold",
        warning ? "island rounded-xl bg-sun px-3 py-2" : "text-muted-foreground",
      )}
    >
      {warning ? (
        <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} aria-label="Warning" />
      ) : (
        <Clock className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} aria-hidden />
      )}
      <p className="min-w-0 flex-1 break-words">{flag.message}</p>
    </div>
  );
}

export function DayFlagLines({ flags, className }: { flags: readonly DayFlag[] | undefined; className?: string }) {
  if (!flags?.length) return null;
  return (
    <div data-slot="day-flags" className={cn("flex flex-col gap-1.5", className)}>
      {flags.map((f) => (
        <DayFlagLine key={f.id} flag={f} />
      ))}
    </div>
  );
}
