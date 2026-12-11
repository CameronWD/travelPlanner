/**
 * Presentational component for trip flags.
 *
 * Groups flags by severity (warnings first, then info), renders each
 * with an appropriate icon + color, and links to the relevant page
 * where possible.
 */

import type { Route } from "next";
import { AppLink } from "@/components/navigation/app-link";
import { AlertTriangle, Info, CheckCircle2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { flagDisplayMessage, flagMissingLeg, canMarkFine, type Flag } from "@/lib/flags";
import { flagHref } from "@/lib/next-steps";
import { groupFlagsByDay, type FlagDayGroup, type FlagDayLookup } from "@/lib/flag-days";
import { formatDayLabel } from "@/lib/dates";
import { tripSubPath } from "@/lib/trip-path";
import { MarkFineButton } from "@/components/trip/marked-fine";
import { SetArrivalButton } from "@/components/trip/set-arrival-button";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface FlagListProps {
  flags: Flag[];
  tripId: string;
  /** Base path for this trip, e.g. "/trips/abc123". Used to build deep links. */
  tripBasePath: Route;
  dayLookup?: FlagDayLookup;
}

// ---------------------------------------------------------------------------
// Severity config
// ---------------------------------------------------------------------------

const SEVERITY_CONFIG = {
  warning: {
    containerClass: "bg-warning/10 border-warning/40",
    iconClass: "text-sun-text",
    labelClass: "text-sun-text",
    icon: AlertTriangle,
    label: "Warning",
  },
  info: {
    containerClass: "bg-hue-sky/25 border-border",
    // Not text-hue-sky-text: that token is tuned for text on paper/card, and
    // on a tint of the same hue (containerClass, above) it fails contrast in
    // dark mode — same root cause as the hue-ramp's soft+text composition
    // (see lib/hues.ts's HueClasses.onSoft).
    iconClass: "text-foreground",
    labelClass: "text-foreground",
    icon: Info,
    label: "Info",
  },
} as const;

// ---------------------------------------------------------------------------
// Link builder
// ---------------------------------------------------------------------------

function buildLink(flag: Flag, basePath: Route): Route | null {
  switch (flag.targetType) {
    case "STOP":
    case "TRANSPORT":
    case "ACCOMMODATION":
    case "ITEM":
      // Spec 2026-10-06 §F: land on the Stop (or the missing leg's form), not the Home. An Item Flag opens its day (spec 2026-10-17 R7).
      return flagHref(flag, basePath);
    case "DAY":
      if (flag.date) {
        return tripSubPath(basePath, `/day/${flag.date}`);
      }
      return null;
    case "TRIP":
      return basePath;
    default: {
      // Exhaustive: a new FlagTargetType fails to compile here until it has a link.
      const unhandled: never = flag.targetType;
      return unhandled;
    }
  }
}

// ---------------------------------------------------------------------------
// Single flag row
// ---------------------------------------------------------------------------

const ROW_CONTAINER = "flex items-start gap-3 rounded-xl border px-4 py-3 text-body transition-colors";
const ACTION_CHIP =
  "tap-target inline-flex shrink-0 items-center rounded-md border-2 border-border bg-card px-2 py-0.5 text-meta font-bold focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring";

function FlagRow({ flag, tripId, tripBasePath }: { flag: Flag; tripId: string; tripBasePath: Route }) {
  const config = SEVERITY_CONFIG[flag.severity];
  const Icon = config.icon;
  const link = buildLink(flag, tripBasePath);
  const icon = <Icon className={cn("mt-0.5 size-4 shrink-0", config.iconClass)} aria-hidden="true" />;
  const message = flagDisplayMessage(flag);
  const markFine = canMarkFine(flag);
  const missingLeg = link ? flagMissingLeg(flag) : null;

  if (markFine || missingLeg) {
    const text = cn("leading-snug", config.labelClass);
    return (
      <div className={cn(ROW_CONTAINER, config.containerClass)}>
        {icon}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          {link ? (
            <AppLink href={link} className={cn(text, "hover:underline")}>
              {message}
            </AppLink>
          ) : (
            <span className={text}>{message}</span>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {missingLeg && link ? (
              <AppLink href={link} className={ACTION_CHIP} pendingClassName="translate-y-px bg-coral shadow-none">
                {missingLeg.label}
              </AppLink>
            ) : null}
            {flag.rearrive ? <SetArrivalButton tripId={tripId} rearrive={flag.rearrive} /> : null}
            {markFine ? (
              <MarkFineButton
                tripId={tripId}
                target={flag.between ? { flagId: flag.id, fingerprint: flag.fingerprint, between: flag.between } : { flagId: flag.id, fingerprint: flag.fingerprint, message }}
              />
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const content = (
    <div className={cn(ROW_CONTAINER, config.containerClass, link && "hover:opacity-80")}>
      {icon}
      <span className={cn("leading-snug", config.labelClass)}>{message}</span>
    </div>
  );
  return link ? (
    <AppLink href={link} className="block">
      {content}
    </AppLink>
  ) : (
    content
  );
}

// ---------------------------------------------------------------------------
// Day group
// ---------------------------------------------------------------------------

const SUMMARY_CLASS = "flex cursor-pointer list-none items-center gap-2 text-body font-semibold [&::-webkit-details-marker]:hidden";

function count(n: number, one: string, many: string): string | null {
  if (n === 0) return null;
  return `${n} ${n === 1 ? one : many}`;
}

function DayGroup({
  group,
  tripId,
  tripBasePath,
}: {
  group: FlagDayGroup;
  tripId: string;
  tripBasePath: Route;
}) {
  const label = group.dateISO ? formatDayLabel(group.dateISO) : "Whole trip";
  const tally = [
    count(group.warnings.length, "warning", "warnings"),
    count(group.notes.length, "note", "notes"),
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <details open={group.warnings.length > 0} className="group rounded-xl border border-border bg-card px-4 py-3 lg:mb-3 lg:break-inside-avoid">
      <summary className={SUMMARY_CLASS}>
        <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          {label} · {tally}
        </span>
      </summary>
      <div className="mt-3 flex flex-col gap-2">
        {group.dateISO && (
          <AppLink
            href={tripSubPath(tripBasePath, `/day/${group.dateISO}`)}
            className="text-meta font-semibold text-muted-foreground hover:underline"
          >
            Open the day
          </AppLink>
        )}
        {group.warnings.map((flag) => (
          <FlagRow key={flag.id} flag={flag} tripId={tripId} tripBasePath={tripBasePath} />
        ))}
        {group.notes.length > 0 && (
          <details className="group/notes">
            <summary className={cn(SUMMARY_CLASS, "text-muted-foreground")}>
              <ChevronRight className="size-4 shrink-0 transition-transform group-open/notes:rotate-90" aria-hidden="true" />
              {count(group.notes.length, "note", "notes")}
            </summary>
            <div className="mt-2 flex flex-col gap-2">
              {group.notes.map((flag) => (
                <FlagRow key={flag.id} flag={flag} tripId={tripId} tripBasePath={tripBasePath} />
              ))}
            </div>
          </details>
        )}
      </div>
    </details>
  );
}

// ---------------------------------------------------------------------------
// Main FlagList
// ---------------------------------------------------------------------------

const NO_LOOKUP: FlagDayLookup = { stopArrive: {}, transportDepart: {} };

export function FlagList({ flags, tripId, tripBasePath, dayLookup = NO_LOOKUP }: FlagListProps) {
  if (flags.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 dark:border-green-800/50 dark:bg-green-950/20">
        <CheckCircle2
          className="size-5 shrink-0 text-green-600 dark:text-green-400"
          aria-hidden="true"
        />
        <p className="text-body font-semibold text-green-800 dark:text-green-300">
          No issues spotted. Looks like a well-planned trip!
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 lg:block lg:columns-2 lg:gap-3">
      {groupFlagsByDay(flags, dayLookup).map((group) => (
        <DayGroup key={group.dateISO ?? "whole-trip"} group={group} tripId={tripId} tripBasePath={tripBasePath} />
      ))}
    </div>
  );
}
