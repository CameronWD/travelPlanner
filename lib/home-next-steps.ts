import type { Route } from "next";
import { addDays, formatDayLabel } from "@/lib/dates";
import type { NextStep } from "@/lib/next-steps";
import type { StillToBookRow } from "@/lib/still-to-book";
import type { UpcomingPayment } from "@/lib/money/upcoming-payments";
import { reminderAboutLabel, type ReminderItem } from "@/lib/reminder-about";
import { tripSubPath } from "@/lib/trip-path";

export type SortTone = "coral" | "sun" | "teal" | "lilac" | "pink" | "stone";
export type SortIcon =
  | "bell"
  | "plane"
  | "list-checks"
  | "clipboard-list"
  | "calendar"
  | "circle-alert"
  | "map-pin"
  | "check";

export type HomeStepKind =
  | "nudge-first"
  | "book-overdue"
  | "payment"
  | "reminder"
  | "book"
  | "flag"
  | "nudge"
  | "confirmation";

export interface HomeStepRow {
  id: string;
  kind: HomeStepKind;
  title: string;
  subtitle?: string;
  href: Route | null;
  tone: SortTone;
  icon: SortIcon;
  reminderId?: string;
  notes?: string;
  members?: HomeStepRow[];
  fine?: NextStep["fine"];
  /** The rank it was ordered by; rows of one rank group together. */
  rank: number;
}

export interface HomeNextSteps {
  rows: HomeStepRow[];
  all: HomeStepRow[];
  total: number;
  more: HomeStepRow[];
}

export const HOME_NEXT_STEPS_LIMIT = 5;

const PAYMENT_WINDOW_DAYS = 7;
const GROUP_OVER = 2;
const DROPPED_NUDGES = new Set(["nudge-unbooked-transport", "nudge-booking-confirmations"]);
const BOOK_FLAG = /^(book-by-overdue|book-by-soon|still-to-book)-(.+)$/;

export function isBookFlagId(id: string): boolean {
  return BOOK_FLAG.test(id);
}

/** A Flag Home counts in its "warnings to check" row: warning severity, and not a book-by Flag (those are Home's "Book N things" rows). */
export function isWarningToCheck(flag: { id: string; severity: string }): boolean {
  return flag.severity === "warning" && !isBookFlagId(flag.id);
}
const EMPTY_DAY = /^empty-day-(\d{4}-\d{2}-\d{2})$/;

export interface BuildHomeNextStepsInput {
  steps: NextStep[];
  moreFlags: NextStep[];
  stillToBook: StillToBookRow[];
  reminders: ReminderItem[];
  payments: UpcomingPayment[];
  confirmations: { kind: string; id: string; label: string; href: Route }[];
  today: string;
  basePath: string;
}

type Unranked = Omit<HomeStepRow, "rank">;

interface Ranked {
  rank: number;
  row: Unranked;
}

function stepRow(step: NextStep, kind: "nudge-first" | "flag" | "nudge"): Unranked {
  const base = { id: step.id, kind, title: step.title, subtitle: step.subtitle, href: step.href, ...(step.fine && !isWarningToCheck(step) ? { fine: step.fine } : {}) };
  if (step.id === "nudge-set-dates") return { ...base, tone: "pink", icon: "calendar" };
  if (step.id.startsWith("nudge-reveal-surprise-")) return { ...base, tone: "lilac", icon: "circle-alert" };
  if (step.kind === "transport") return { ...base, tone: "sun", icon: "plane" };
  const id = step.id.replace(/^nudge-/, "");
  if (id.startsWith("packing")) return { ...base, tone: "teal", icon: "list-checks" };
  if (id.startsWith("pretrip")) return { ...base, tone: "lilac", icon: "clipboard-list" };
  if (id.startsWith("first-stop")) return { ...base, tone: "teal", icon: "map-pin" };
  const empty = EMPTY_DAY.exec(step.id);
  if (empty) {
    return { ...base, title: `Plan ${formatDayLabel(empty[1])}`, subtitle: "Nothing scheduled that day", tone: "pink", icon: "calendar" };
  }
  return { ...base, tone: step.severity === "warning" ? "sun" : "stone", icon: "circle-alert" };
}

function bookRow(row: StillToBookRow, overdue: boolean): Unranked {
  return {
    id: `book-${row.id}`,
    kind: overdue ? "book-overdue" : "book",
    title: row.title,
    subtitle: row.subtitle,
    href: row.href,
    tone: overdue ? "coral" : "sun",
    icon: row.kind === "TRANSPORT" ? "plane" : "clipboard-list",
  };
}

const TIDY_RANK = 5.5;

// Remaining nudges and info Flags share one group, so the list never shows two "to tidy up" rows.
function groupKey(rank: number): number {
  return rank >= TIDY_RANK && rank < 6 ? TIDY_RANK : rank;
}

export function groupTitle(kind: HomeStepKind, n: number, rank: number): string {
  if (groupKey(rank) === TIDY_RANK) return `${n} things to tidy up`;
  switch (kind) {
    case "book-overdue":
      return `Book ${n} overdue things`;
    case "book":
      return `Book ${n} things`;
    case "payment":
      return `${n} payments due`;
    case "reminder":
      return `${n} Reminders`;
    case "confirmation":
      return `Add ${n} booking confirmations`;
    case "nudge-first":
      return `${n} things to do first`;
    case "flag":
      return `${n} warnings to check`;
    case "nudge":
      return `${n} things to tidy up`;
  }
}

/** Rows of one rank fold into one row once there are more than two; capped at HOME_NEXT_STEPS_LIMIT. */
export function groupHomeSteps(all: HomeStepRow[]): HomeStepRow[] {
  const out: HomeStepRow[] = [];
  const groups = new Map<number, HomeStepRow[]>();
  for (const row of all) {
    const key = groupKey(row.rank);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const members of groups.values()) {
    if (members.length <= GROUP_OVER) {
      out.push(...members);
      continue;
    }
    const first = members[0];
    out.push({
      id: `group-${first.id}`,
      kind: first.kind,
      title: groupTitle(first.kind, members.length, first.rank),
      ...(first.kind === "book-overdue" ? { subtitle: `${members.length} are past their book-by date` } : {}),
      href: null,
      tone: first.tone,
      icon: first.icon,
      rank: first.rank,
      members,
    });
  }
  return out.slice(0, HOME_NEXT_STEPS_LIMIT);
}

export function buildHomeNextSteps(input: BuildHomeNextStepsInput): HomeNextSteps {
  const { today, basePath } = input;
  const ranked: Ranked[] = [];

  const overdueFlagIds = new Set<string>();
  const bookFlags: { entityId: string; overdue: boolean; step: NextStep }[] = [];
  const stillById = new Map(input.stillToBook.map((s) => [s.id, s] as const));

  for (const step of input.steps) {
    if (DROPPED_NUDGES.has(step.id)) continue;
    const book = BOOK_FLAG.exec(step.id);
    if (book) {
      const overdue = book[1] === "book-by-overdue";
      if (overdue) overdueFlagIds.add(book[2]);
      bookFlags.push({ entityId: book[2], overdue, step });
      continue;
    }
    if (step.id === "nudge-set-dates" || step.id.startsWith("nudge-reveal-surprise-")) {
      ranked.push({ rank: 0, row: stepRow(step, "nudge-first") });
    } else if (step.source === "nudge") {
      ranked.push({ rank: TIDY_RANK, row: stepRow(step, "nudge") });
    } else {
      ranked.push({ rank: isWarningToCheck(step) ? 5 : 5.9, row: stepRow(step, "flag") });
    }
  }

  const seen = new Set<string>();
  const addBook = (entityId: string, overdue: boolean, row: Unranked) => {
    if (seen.has(entityId)) return;
    seen.add(entityId);
    ranked.push({ rank: overdue ? 1 : 4, row });
  };
  for (const s of input.stillToBook) {
    const overdue = overdueFlagIds.has(s.id) || (s.bookBy !== null && s.bookBy < today);
    addBook(s.id, overdue, bookRow(s, overdue));
  }
  for (const f of bookFlags) {
    if (stillById.has(f.entityId)) continue;
    addBook(f.entityId, f.overdue, {
      id: `book-${f.entityId}`,
      kind: f.overdue ? "book-overdue" : "book",
      title: f.step.title,
      href: f.step.href,
      tone: f.overdue ? "coral" : "sun",
      icon: "clipboard-list",
    });
  }

  for (const p of input.payments.filter((p) => p.daysUntil <= PAYMENT_WINDOW_DAYS)) {
    const overdue = p.daysUntil < 0;
    ranked.push({
      rank: 2,
      row: {
        id: `payment-${p.costId}`,
        kind: "payment",
        title: p.label,
        subtitle: `${overdue ? "Overdue, due" : "Due"} ${formatDayLabel(p.dueDate)}`,
        href: tripSubPath(basePath, "/budget"),
        tone: overdue ? "coral" : "sun",
        icon: "calendar",
      },
    });
  }

  const tomorrow = addDays(today, 1);
  for (const r of input.reminders.filter((r) => r.date >= today && r.date <= tomorrow).sort((a, b) => a.date.localeCompare(b.date))) {
    const about = reminderAboutLabel(r);
    ranked.push({
      rank: 3,
      row: {
        id: `reminder-${r.id}`,
        kind: "reminder",
        reminderId: r.id,
        title: r.title,
        subtitle: `Due ${formatDayLabel(r.date)}${about ? ` · ${about}` : ""}`,
        href: r.stopId ? tripSubPath(basePath, `/plan#stop-${r.stopId}`) : tripSubPath(basePath, "/plan"),
        tone: "coral",
        icon: "bell",
        ...(r.notes ? { notes: r.notes } : {}),
      },
    });
  }

  for (const c of input.confirmations) {
    ranked.push({
      rank: 6,
      row: {
        id: `confirmation-${c.kind}-${c.id}`,
        kind: "confirmation",
        title: c.label,
        subtitle: "Booked, but no ticket or confirmation attached.",
        href: c.href,
        tone: "lilac",
        icon: "clipboard-list",
      },
    });
  }

  ranked.sort((a, b) => a.rank - b.rank);
  const all: HomeStepRow[] = ranked.map((x) => ({ ...x.row, rank: x.rank }));
  const more: HomeStepRow[] = input.moreFlags.map((step) => ({ ...stepRow(step, "flag"), rank: 5.9 }));
  return { rows: groupHomeSteps(all), all, total: all.length, more };
}
