/**
 * Pure "Next steps" engine for the trip Home.
 *
 * Combines detected Flags (problems) with forward-looking nudges (gaps that
 * aren't problems yet) into one ranked, deep-linked to-do list. See CONTEXT.md
 * ("Next steps") and ADR 0010. PURE — no Prisma/React.
 */
import type { Route } from "next";
import { canMarkFine, flagDisplayMessage, flagMissingLeg, type Flag } from "@/lib/flags";
import { tripSubPath } from "@/lib/trip-path";
import type { TripPhase } from "@/lib/trip-phase";

export interface NextStep {
  id: string;
  title: string;
  /** Optional secondary detail line shown below the title. */
  subtitle?: string;
  href: Route;
  severity: "warning" | "info";
  source: "flag" | "nudge";
  /**
   * Presentational discriminator for chip-colour selection.
   * "transport" → coral (bg-primary); absent/other → fall through to severity.
   */
  kind?: "transport";
  /** A Flag that can be Marked fine: what its This is fine control sends. */
  fine?: { flagId: string; fingerprint: string; message: string };
}

/** Forward-looking gaps that detectFlags does not already cover. */
export interface NudgeInput {
  hasDates: boolean;
  undatedChapterCount: number;
  hasPackingList: boolean;
  hasPretripList: boolean;
  unbookedTransportCount: number;
  bookingConfirmationsToAdd: number;
  // Home base
  hasHomeBase: boolean;
  hasOutboundLeg: boolean;
  hasReturnLeg: boolean;
  roundTrip: boolean;
  homeName: string | null;
  firstStopName: string | null;
  lastStopName: string | null;
  /** First/last Stop ids, for the outbound/return nudges' Add-transport deep link (spec 2026-10-06 §F). */
  firstStopId?: string | null;
  lastStopId?: string | null;
  /**
   * The viewer's own live Surprises whose day has come (a Stop's arrive date
   * or an Item's day is today or past), CONTEXT.md Surprise: "The planner's
   * Home nudges them to reveal it". Omitted or empty: no reveal nudge.
   */
  surprisesToReveal?: SurpriseToReveal[];
}

/** One of the planner's Surprises the Home nudges them to reveal. */
export interface SurpriseToReveal {
  id: string;
  kind: "STOP" | "ITEM";
  /** The Stop's name or the Item's title. */
  label: string;
  /** The Stop to open: the Stop itself, or the Item's Stop (null for an Item with none). */
  stopId: string | null;
}

export interface BuildNextStepsInput {
  flags: Flag[];
  phase: TripPhase;
  nudges: NudgeInput;
  tripBasePath: string; // e.g. "/trips/abc"
  limit?: number;
}

// Lower priority = more important (sorts earlier).
const WARNING_PRIORITY = 10;
const INFO_PRIORITY = 30;

const addTransportHref = (base: string, from: string, to: string) =>
  tripSubPath(base, `/plan?add=transport&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

/** Where a Flag is fixed (spec 2026-10-06 §F): its day, its missing leg's form, or its Stop on the plan. An Item Flag opens the Item's day at the Item (spec 2026-10-17 R7; `?item=`, components/trip/day/focus-day-item.tsx); an undated thing to do, its Stop. */
export function flagHref(flag: Flag, base: string): Route {
  if (flag.targetType === "DAY") return flag.date ? tripSubPath(base, `/day/${flag.date}`) : tripSubPath(base, "/calendar");
  if (flag.targetType === "ITEM" && flag.date) {
    return tripSubPath(base, `/day/${flag.date}${flag.targetId ? `?item=${encodeURIComponent(flag.targetId)}` : ""}`);
  }
  const missingLeg = flagMissingLeg(flag);
  if (missingLeg) return tripSubPath(base, `/plan?add=transport&ready=${missingLeg.direction}`);
  if (flag.connection) return addTransportHref(base, flag.connection.from, flag.connection.to);
  const stopId = flag.targetType === "STOP" ? flag.targetId : flag.stopId;
  if (stopId && flag.targetType !== "TRIP") return tripSubPath(base, `/plan?stop=${encodeURIComponent(stopId)}`);
  return tripSubPath(base, "/plan");
}

/**
 * The reveal nudge for one of the planner's Surprises (CONTEXT.md Surprise):
 * the same wording and link wherever a Home shows it (Next steps on the
 * Planning Home, the reveal list on the Travelling Home).
 */
export function revealSurpriseStep(
  s: SurpriseToReveal,
  tripBasePath: string,
): { id: string; title: string; subtitle: string; href: Route } {
  return {
    id: `nudge-reveal-surprise-${s.id}`,
    title: s.kind === "STOP" ? `Reveal the surprise in ${s.label}?` : `Reveal the surprise: ${s.label}?`,
    subtitle: "It's time. Open the stop and choose Reveal the surprise.",
    href: tripSubPath(tripBasePath, `/plan?stop=${encodeURIComponent(s.stopId ?? s.id)}`),
  };
}

interface Candidate extends NextStep {
  priority: number;
}

export function buildNextSteps({
  flags,
  phase,
  nudges,
  tripBasePath,
  limit = 4,
}: BuildNextStepsInput): NextStep[] {
  const candidates: Candidate[] = [];

  // 1. Flags become steps.
  for (const flag of flags) {
    const title = flagDisplayMessage(flag);
    candidates.push({
      id: flag.id,
      title,
      href: flagHref(flag, tripBasePath),
      severity: flag.severity,
      source: "flag",
      priority: flag.severity === "warning" ? WARNING_PRIORITY : INFO_PRIORITY,
      ...(canMarkFine(flag) ? { fine: { flagId: flag.id, fingerprint: flag.fingerprint, message: title } } : {}),
    });
  }

  // Nudge priority table (lower = earlier). Warnings anchor at 10, info flags
  // at 30, so a nudge < 10 outranks all flags and one in (10,30) sits between
  // warnings and info flags:
  //                       normal   final-prep
  //   set-dates             1         1
  //   unbooked-transport   20         9
  //   booking-confirmations 21        7
  //   undated-chapters     22        22
  //   packing              26         6   (boosted to the top in final-prep)
  //   pretrip              28         8
  //   reveal-surprise       5         5   (the planner's own, on the day)

  // 2. Forward nudges. In final-prep, prep nudges are boosted above info flags.
  const isFinalPrep = phase === "final-prep";
  const push = (
    cond: boolean,
    id: string,
    title: string,
    href: Route,
    priority: number,
    subtitle?: string,
    kind?: NextStep["kind"],
  ) => {
    if (cond) candidates.push({ id, title, subtitle, href, severity: "info", source: "nudge", kind, priority });
  };

  push(!nudges.hasDates, "nudge-set-dates", "Set your trip dates", tripSubPath(tripBasePath, "/plan"), 1, "Start firming up the itinerary.");
  push(nudges.undatedChapterCount > 0, "nudge-undated-chapters", `Date ${nudges.undatedChapterCount} chapter${nudges.undatedChapterCount === 1 ? "" : "s"}`, tripSubPath(tripBasePath, "/plan"), 22, "Still rough. Set their dates to add them to the itinerary.");
  push(nudges.unbookedTransportCount > 0, "nudge-unbooked-transport", `Book transport (${nudges.unbookedTransportCount} leg${nudges.unbookedTransportCount === 1 ? "" : "s"} missing times)`, tripSubPath(tripBasePath, "/plan"), isFinalPrep ? 9 : 20, "No times booked yet.", "transport");
  push(
    nudges.bookingConfirmationsToAdd > 0,
    "nudge-booking-confirmations",
    `Add booking confirmations (${nudges.bookingConfirmationsToAdd})`,
    tripSubPath(tripBasePath, "/files"),
    isFinalPrep ? 7 : 21,
    "Booked, but no ticket or confirmation attached.",
  );
  push(!nudges.hasPackingList, "nudge-packing", "Start your packing list", tripSubPath(tripBasePath, "/checklists"), isFinalPrep ? 6 : 26, "Nothing added yet.");
  push(!nudges.hasPretripList, "nudge-pretrip", "Add pre-trip to-dos", tripSubPath(tripBasePath, "/checklists"), isFinalPrep ? 8 : 28, "Visas, insurance, eSIM and more.");
  push(
    !nudges.hasHomeBase,
    "nudge-set-home-base",
    "Set your home base",
    tripSubPath(tripBasePath, "/settings"),
    12,
    "Needed to plan your outbound and return flights.",
  );
  push(
    nudges.hasHomeBase && !!nudges.firstStopName && !nudges.hasOutboundLeg,
    "nudge-add-outbound-flight",
    `Add outbound flight to ${nudges.firstStopName}`,
    nudges.firstStopId ? addTransportHref(tripBasePath, "home", nudges.firstStopId) : tripSubPath(tripBasePath, "/plan"),
    13,
    `No flight booked from ${nudges.homeName} yet.`,
    "transport",
  );
  push(
    nudges.hasHomeBase && nudges.roundTrip && !!nudges.lastStopName && !nudges.hasReturnLeg,
    "nudge-add-return-flight",
    `Add return flight from ${nudges.lastStopName}`,
    nudges.lastStopId ? addTransportHref(tripBasePath, nudges.lastStopId, "home") : tripSubPath(tripBasePath, "/plan"),
    14,
    `No flight home to ${nudges.homeName} yet.`,
    "transport",
  );

  for (const s of nudges.surprisesToReveal ?? []) {
    const step = revealSurpriseStep(s, tripBasePath);
    push(true, step.id, step.title, step.href, 5, step.subtitle);
  }

  candidates.sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.id.localeCompare(b.id)));

  return candidates.slice(0, limit).map((c) => {
    const step: NextStep = {
      id: c.id,
      title: c.title,
      href: c.href,
      severity: c.severity,
      source: c.source,
    };
    if (c.subtitle !== undefined) step.subtitle = c.subtitle;
    if (c.kind !== undefined) step.kind = c.kind;
    if (c.fine !== undefined) step.fine = c.fine;
    return step;
  });
}
