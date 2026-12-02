/**
 * Calendar-date helpers for the Trip Planner.
 *
 * "Calendar dates" are YYYY-MM-DD strings. We parse them as midnight UTC to
 * avoid timezone drift (a date like "2026-07-03" should always be 3 Jul 2026
 * regardless of the viewer's local timezone).
 */

// ---------------------------------------------------------------------------
// Parse / format
// ---------------------------------------------------------------------------

/**
 * Parse a YYYY-MM-DD string to a Date (midnight UTC).
 * Throws if the string isn't the expected format.
 */
export function parseISODate(s: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new RangeError(`Expected YYYY-MM-DD, got: ${s}`);
  }
  return new Date(`${s}T00:00:00Z`);
}

/**
 * Format a Date to a YYYY-MM-DD string (UTC calendar date).
 */
export function formatISODate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * True when `s` is a YYYY-MM-DD string naming a real calendar date — rejects
 * overflow like 2026-02-30, which `new Date` would silently roll into March,
 * and anything not in YYYY-MM-DD form. Zod-free so client gates can share it
 * (lib/reminder-input.ts); the zod primitive lives in lib/validations/primitives.ts.
 */
export function isRealCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/**
 * Human night count: "1 night" / "3 nights"; rough estimates get a "~" prefix
 * ("~2 nights"). 0-night stays are shown as "Same-day visit" by the caller, not
 * here — this only formats a night total.
 */
export function formatNights(nights: number, opts?: { rough?: boolean }): string {
  const label = `${nights} ${nights === 1 ? "night" : "nights"}`;
  return opts?.rough ? `~${label}` : label;
}

export const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const MONTH_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Format a YYYY-MM-DD date range into a collapsed string.
 *
 * Examples:
 *   - Same month/year:  "3–6 Jul 2026"
 *   - Different month:  "28 Jun – 4 Jul 2026"
 *   - Different year:   "28 Dec 2025 – 3 Jan 2026"
 */
export function formatDateRange(start: string, end: string): string {
  const s = parseISODate(start);
  const e = parseISODate(end);

  const sd = s.getUTCDate();
  const sm = s.getUTCMonth();
  const sy = s.getUTCFullYear();
  const ed = e.getUTCDate();
  const em = e.getUTCMonth();
  const ey = e.getUTCFullYear();

  if (sy === ey && sm === em) {
    // Same month and year — collapse year and month
    return `${sd}–${ed} ${MONTH_SHORT[sm]} ${sy}`;
  }
  if (sy === ey) {
    // Same year only — collapse year
    return `${sd} ${MONTH_SHORT[sm]} – ${ed} ${MONTH_SHORT[em]} ${sy}`;
  }
  // Different years
  return `${sd} ${MONTH_SHORT[sm]} ${sy} – ${ed} ${MONTH_SHORT[em]} ${ey}`;
}

export function formatDateRangeShort(start: string, end: string): string {
  const sy = parseISODate(start).getUTCFullYear();
  const ey = parseISODate(end).getUTCFullYear();
  const long = formatDateRange(start, end);
  if (sy === ey) return long.replace(/(\d)–(\d)/, "$1 – $2");
  if (ey === sy + 1) return long.replace(` ${sy} –`, " –");
  return long;
}

/**
 * `formatDateRange` with the year(s) dropped — e.g. "10–13 Dec" — for a
 * compact spot like the plan side panel's Stops list (spec §G), where the
 * Trip's year is implied by context.
 */
export function formatDateRangeCompact(start: string, end: string): string {
  return formatDateRange(start, end).replace(/ \d{4}/g, "");
}

/**
 * An Accommodation's set check-in/out times (spec 2026-10-04 §B): short
 * "in 15:00 · out 11:00" for a one-line row, long "Check-in 15:00 ·
 * Check-out 11:00" for the card. Null when neither is set.
 */
export function formatCheckTimes(
  checkInTime?: string | null,
  checkOutTime?: string | null,
  style: "short" | "long" = "short",
): string | null {
  const [inWord, outWord] = style === "long" ? ["Check-in", "Check-out"] : ["in", "out"];
  const parts: string[] = [];
  if (checkInTime) parts.push(`${inWord} ${checkInTime}`);
  if (checkOutTime) parts.push(`${outWord} ${checkOutTime}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Short timezone abbreviation (e.g. "AEST", "GMT+1") for an IANA zone on a
 * given calendar date. Returns null when the zone is missing or invalid.
 */
export function tzAbbrev(
  timezone: string | null | undefined,
  onDateISO: string,
): string | null {
  if (!timezone) return null;
  try {
    const d = parseISODate(onDateISO);
    const parts = new Intl.DateTimeFormat("en-AU", {
      timeZone: timezone,
      timeZoneName: "short",
    }).formatToParts(d);
    const name = parts.find((p) => p.type === "timeZoneName")?.value;
    return name && /^GMT[+-]0(?::00)?$/.test(name) ? "GMT" : (name ?? null);
  } catch {
    return null;
  }
}

/**
 * Format a YYYY-MM-DD string to a long date like "Fri 3 Jul 2026".
 */
export function formatLongDate(s: string): string {
  const d = parseISODate(s);
  const day = DAY_SHORT[d.getUTCDay()];
  const date = d.getUTCDate();
  const month = MONTH_SHORT[d.getUTCMonth()];
  const year = d.getUTCFullYear();
  return `${day} ${date} ${month} ${year}`;
}

/**
 * Format a YYYY-MM-DD string to a short in-trip day label like "Fri 3 Jul".
 * No year — used inside a Stop's day rows where the year is already evident.
 */
export function formatDayLabel(s: string): string {
  const d = parseISODate(s);
  return `${DAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

/** "2 Sep" — a paid date inside the trip's own year context (Money's To pay). */
export function formatDayMonth(s: string): string {
  const d = parseISODate(s);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

/** "Fri 4 Dec – Fri 8 Jan" — a trip's span with weekdays, no year (the share hero). */
export function formatDayRange(start: string, end: string): string {
  return `${formatDayLabel(start)} – ${formatDayLabel(end)}`;
}

/** "Dec 2026 – Jan 2027", "Mar – Apr 2026", "Jul 2026" — the months a trip spanned. */
export function formatMonthSpan(start: string, end: string): string {
  const s = parseISODate(start);
  const e = parseISODate(end);
  const sm = MONTH_SHORT[s.getUTCMonth()];
  const em = MONTH_SHORT[e.getUTCMonth()];
  const sy = s.getUTCFullYear();
  const ey = e.getUTCFullYear();
  if (sy !== ey) return `${sm} ${sy} – ${em} ${ey}`;
  if (sm !== em) return `${sm} – ${em} ${sy}`;
  return `${sm} ${sy}`;
}

/** "Tue". */
export function formatWeekday(s: string): string {
  return DAY_SHORT[parseISODate(s).getUTCDay()];
}

export function formatWeekdayLong(s: string): string {
  return DAY_LONG[parseISODate(s).getUTCDay()];
}

// ---------------------------------------------------------------------------
// Arithmetic helpers
// ---------------------------------------------------------------------------

const MS_PER_DAY = 86_400_000;

/**
 * Number of whole nights between two calendar dates (depart - arrive in days).
 * Returns 0 if dates are equal; never negative (returns 0 if arrive > depart).
 */
export function nightsBetween(arriveDate: string, departDate: string): number {
  const arrive = parseISODate(arriveDate);
  const depart = parseISODate(departDate);
  const diff = Math.round((depart.getTime() - arrive.getTime()) / MS_PER_DAY);
  return Math.max(0, diff);
}

/**
 * Number of whole days between two calendar dates (b - a in days).
 * Can be negative if b < a.
 */
export function daysBetween(a: string, b: string): number {
  const da = parseISODate(a);
  const db = parseISODate(b);
  return Math.round((db.getTime() - da.getTime()) / MS_PER_DAY);
}

/** 1-based day number of `dateISO` within a trip starting on `tripStartDate`. */
export function dayNumberInTrip(dateISO: string, tripStartDate: string): number {
  return daysBetween(tripStartDate, dateISO) + 1;
}

/**
 * Add `n` days to a YYYY-MM-DD string, returning a new YYYY-MM-DD string.
 */
export function addDays(s: string, n: number): string {
  const d = parseISODate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return formatISODate(d);
}

/**
 * Returns true if `date` is within [start, end] (inclusive on both ends).
 */
export function isDateWithin(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

/**
 * Today as a UTC calendar date. WARNING (things-to-fix P0-2): in UTC+X zones
 * this is *yesterday* every morning. For user-facing "today" use
 * `todayLocalISO()` (client, device zone) or `todayISOInZone`/
 * `currentTripTimezone` (`@/lib/tz`, trip zone). Keep this only for
 * server-side aggregation that genuinely wants UTC.
 */
export function todayISO(): string {
  return formatISODate(new Date());
}

/** Today on the DEVICE's clock (local getters). Client components only —
 * on the server this is the server's zone, which is the bug this exists to fix. */
export function todayLocalISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Clamp a YYYY-MM-DD date into the inclusive range [min, max].
 * `min`/`max` are optional; a nullish bound means "no bound on that side".
 */
export function clampISODate(
  date: string,
  min?: string | null,
  max?: string | null,
): string {
  if (min && date < min) return min;
  if (max && date > max) return max;
  return date;
}

// ---------------------------------------------------------------------------
// Month arithmetic helpers
// ---------------------------------------------------------------------------

/** First day (YYYY-MM-DD) of the month containing `s`. */
export function startOfMonthISO(s: string): string {
  const d = parseISODate(s);
  return formatISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
}

/** Last day (YYYY-MM-DD) of the month containing `s`. */
export function endOfMonthISO(s: string): string {
  const d = parseISODate(s);
  // Day 0 of next month = last day of this month.
  return formatISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

/** Add `n` calendar months, clamping the day to the target month's length. */
export function addMonths(s: string, n: number): string {
  const d = parseISODate(s);
  const targetMonthFirst = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const lastDay = new Date(
    Date.UTC(targetMonthFirst.getUTCFullYear(), targetMonthFirst.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const day = Math.min(d.getUTCDate(), lastDay);
  return formatISODate(
    new Date(Date.UTC(targetMonthFirst.getUTCFullYear(), targetMonthFirst.getUTCMonth(), day)),
  );
}

/** "July 2026" for any day in that month. */
export function formatMonthYear(s: string): string {
  const d = parseISODate(s);
  return `${MONTH_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "YYYY-MM" — handy for clamping month navigation by string compare. */
export function monthKey(s: string): string {
  return s.slice(0, 7);
}

/**
 * Suggest sensible default dates for a NEW stop so date pickers open inside the
 * trip window instead of today's month.
 *
 * - With existing stops: arrive where the latest stop departs (so the next leg
 *   picks up where the last one ended), clamped into the trip window.
 * - With no stops yet: arrive on the trip's start date.
 * - Depart defaults to the same day as arrive (the user sets the real length).
 *
 * Returns empty strings when there's no trip start date to anchor to, leaving
 * the inputs blank (no worse than today's default).
 */
export function suggestNextStopDates(
  stops: { departDate: string; sortOrder: number }[],
  tripStartDate?: string | null,
  tripEndDate?: string | null,
): { arriveDate: string; departDate: string } {
  if (!tripStartDate) return { arriveDate: "", departDate: "" };

  let arrive: string;
  if (stops.length > 0) {
    const last = stops.reduce((a, b) => (b.sortOrder > a.sortOrder ? b : a));
    arrive = last.departDate || tripStartDate;
  } else {
    arrive = tripStartDate;
  }

  arrive = clampISODate(arrive, tripStartDate, tripEndDate);
  return { arriveDate: arrive, departDate: arrive };
}
