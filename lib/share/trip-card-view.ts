import type { Moment } from "@/lib/share/right-now";
import { dayIndex, type ShareStage } from "@/lib/share/view";
import { stopHue } from "@/lib/stop-colours";
import type { Hue } from "@/lib/hues";
import { addDays, daysBetween, formatDayLabel, formatNights, nightsBetween } from "@/lib/dates";
import type { TransportMode } from "@/lib/enum-values";

export function longWordStep(name: string): "1" | "2" | undefined {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  return longest >= 12 ? "2" : longest >= 9 ? "1" : undefined;
}

export type CardPip = "slept" | "tonight" | "ahead";
export type LineEnd = "edge" | "slot" | "here";

export interface CardSlot {
  kind: "stop" | "home";
  label: string;
  name: string;
  line: string;
  hue: Hue | null;
}

export type CardHere =
  | { kind: "pin"; name: string; line: string; pips: CardPip[] | null }
  | { kind: "badge"; mode: TransportMode | null; text: string };

export interface TripCardView {
  state: "before" | "stop" | "transit" | "after";
  pill: string;
  hue: Hue | "coral";
  before: CardSlot | null;
  here: CardHere;
  next: CardSlot | null;
  lineStart: LineEnd;
  lineEnd: LineEnd;
  footerRight: string;
}

export interface TripCardLeg {
  id: string;
  mode: TransportMode;
  toStopId: string | null;
  arrIsHome: boolean;
  arrDateISO: string | null;
}

export interface TripCardStop {
  id: string;
  name: string;
  sortOrder: number;
  arriveDate: string;
  departDate: string;
}

export interface TripCardInput {
  stage: ShareStage;
  moment: Moment;
  todayISO: string;
  startDate: string;
  endDate: string;
  stops: TripCardStop[];
  currentStopId: string | null;
  homeName: string | null;
  roundTrip: boolean;
  legs: TripCardLeg[];
  leavingLine?: string;
}

const MAX_PIPS = 14;
const LEAVING_TODAY = "Leaving today";

export function tripCardView(i: TripCardInput): TripCardView {
  const { stops, todayISO: today, moment: m } = i;
  const tomorrow = addDays(today, 1);
  const first = stops[0] ?? null;
  const last = stops.at(-1) ?? null;
  const { day, total, nightsLeft } = dayIndex({ startDate: i.startDate, endDate: i.endDate, today });
  const current = stops.find((s) => s.id === i.currentStopId) ?? null;
  const legById = (id: string | null) => i.legs.find((l) => l.id === id) ?? null;
  const at = (s: TripCardStop) => stops.indexOf(s);

  const home = (line: string): CardSlot => ({ kind: "home", label: "Home", name: i.homeName ?? "Home", line, hue: null });
  const slot = (s: TripCardStop, label: string, line: string): CardSlot => ({ kind: "stop", label, name: s.name, line, hue: stopHue(s.sortOrder) });
  const beforeStop = (s: TripCardStop, line: string, homeward: boolean) =>
    slot(s, s === first ? "First stop" : s === last && homeward ? "Last stop" : "Before", line);
  const leftHome = () => (i.startDate === today ? "left today" : `left ${formatDayLabel(i.startDate)}`);
  const from = (date: string) => (date === tomorrow ? "from tomorrow" : `from ${formatDayLabel(date)}`);
  const back = (date: string) =>
    date <= today ? "back today" : date === tomorrow ? "back tomorrow" : `back ${formatDayLabel(date)}`;
  const homeArrival = () => i.legs.findLast((l) => l.arrIsHome)?.arrDateISO ?? i.endDate;

  const startOf = (before: CardSlot | null, s: TripCardStop | null): LineEnd =>
    !before ? "here" : before.kind === "home" || s === first ? "slot" : "edge";
  const endOf = (next: CardSlot | null, s: TripCardStop | null): LineEnd =>
    !next ? "here" : next.kind === "home" || (s === last && !i.roundTrip) ? "slot" : "edge";

  const duringFooter = nightsLeft === 0 ? "Last day" : nightsLeft === 1 ? "1 night to go" : `${nightsLeft} nights to go`;
  const onTheRoad = { pill: `On the road · Day ${day} of ${total}`, footerRight: duringFooter };

  if (i.stage === "before") {
    const days = daysBetween(today, i.startDate);
    const next = first ? slot(first, "First stop", from(first.arriveDate)) : null;
    return {
      state: "before",
      pill: days === 1 ? "1 day to go" : `${days} days to go`,
      hue: "coral",
      before: null,
      here: { kind: "pin", name: i.homeName ?? "Home", line: "At home for now", pips: null },
      next,
      lineStart: "here",
      lineEnd: endOf(next, first),
      footerRight: `Leaving ${formatDayLabel(i.startDate)}`,
    };
  }

  if (i.stage === "after" || m.kind === "home") {
    const ended = i.roundTrip ? null : last;
    const prior = ended ? (stops[at(ended) - 1] ?? null) : last;
    const before = prior ? beforeStop(prior, formatNights(nightsBetween(prior.arriveDate, prior.departDate)), true) : null;
    return {
      state: "after",
      pill: `${i.roundTrip ? "Home again" : "Trip over"} · ${total} ${total === 1 ? "day" : "days"}`,
      hue: "coral",
      before,
      here: ended
        ? { kind: "pin", name: ended.name, line: "Where it ended", pips: null }
        : { kind: "pin", name: i.homeName ?? "Home", line: "Home again", pips: null },
      next: null,
      lineStart: startOf(before, prior),
      lineEnd: "here",
      footerRight: `All ${formatNights(nightsBetween(i.startDate, i.endDate))} done`,
    };
  }

  // A `leaving` moment always comes from the journey out of Home, while the itinerary
  // already names the first Stop as today's Stop when it is reached on day 1.
  const leavingHome = m.kind === "leaving" && (!current || current.arriveDate >= today);

  if (current && !leavingHome && (m.kind === "stop" || m.kind === "leaving" || m.kind === "none")) {
    const leaving = m.kind === "leaving" || today >= current.departDate;
    const n = nightsBetween(current.arriveDate, current.departDate);
    const k = nightsBetween(current.arriveDate, today) + 1;
    const pips: CardPip[] | null =
      n === 0 || n > MAX_PIPS ? null : Array.from({ length: n }, (_, j) => (leaving || j < k - 1 ? "slept" : j === k - 1 ? "tonight" : "ahead"));
    const idx = at(current);
    const prior = stops[idx - 1] ?? null;
    const following = stops[idx + 1] ?? null;
    const before = prior ? beforeStop(prior, formatNights(nightsBetween(prior.arriveDate, prior.departDate)), false) : home(leftHome());
    const leavingLine = i.leavingLine ?? LEAVING_TODAY;
    const nextLine = (date: string) => {
      if (!(leaving && leavingLine === LEAVING_TODAY)) return from(date);
      if (date <= today) return "arriving today";
      return date === tomorrow ? "arriving tomorrow" : from(date);
    };
    const next = following
      ? slot(following, "Next", nextLine(following.arriveDate))
      : i.roundTrip
        ? home(back(homeArrival()))
        : null;
    return {
      state: "stop",
      ...onTheRoad,
      hue: stopHue(current.sortOrder),
      before,
      here: { kind: "pin", name: current.name, line: leaving ? leavingLine : n === 1 ? "1 night only" : `Night ${k} of ${n}`, pips },
      next,
      lineStart: startOf(before, prior),
      lineEnd: endOf(next, following),
    };
  }

  const momentLeg = m.kind === "leg" ? legById(m.legId) : null;
  const stopById = (id: string | null) => stops.find((s) => s.id === id) ?? null;
  const toHome = momentLeg?.arrIsHome || (m.kind === "layover" && m.toHome);
  const dest: TripCardStop | "home" | null = toHome
    ? "home"
    : (stopById(momentLeg?.toStopId ?? null) ??
      (m.kind === "layover" ? stopById(m.toStopId) : null) ??
      stops.find((s) => s.arriveDate >= today) ??
      (i.roundTrip ? "home" : null));
  const destStop = dest === "home" ? null : dest;

  const into = i.legs.filter((l) => (dest === "home" ? l.arrIsHome : l.toStopId === destStop?.id));
  const nextLeg = m.kind === "layover" || m.kind === "leaving" ? legById(m.nextLegId) : null;
  const mode = (momentLeg ?? nextLeg ?? into.at(-1))?.mode ?? null;

  const prior = dest === "home" ? last : destStop ? (stops[at(destStop) - 1] ?? null) : last;
  const before = prior
    ? beforeStop(prior, m.kind === "leg" || prior.departDate === today ? "left today" : formatNights(nightsBetween(prior.arriveDate, prior.departDate)), dest === "home")
    : home(leavingHome ? "leaving today" : m.kind === "leg" ? "left today" : leftHome());

  const arrival = into.at(-1)?.arrDateISO ?? null;
  const destDate = dest === "home" ? i.endDate : (destStop?.arriveDate ?? i.endDate);
  const arrivingLine =
    arrival === tomorrow ? (dest === "home" ? "back tomorrow" : "arriving tomorrow")
    : (arrival ?? destDate) <= today ? "arriving today"
    : `from ${formatDayLabel(arrival ?? destDate)}`;
  const next = dest === "home" ? home(arrivingLine) : destStop ? slot(destStop, destStop === first ? "First stop" : "Next", arrivingLine) : null;

  return {
    state: "transit",
    ...onTheRoad,
    hue: "coral",
    before,
    here: { kind: "badge", mode, text: dest === "home" ? "On the way home" : destStop ? `On the way to ${destStop.name}` : "Travelling" },
    next,
    lineStart: startOf(before, prior),
    lineEnd: endOf(next, destStop),
  };
}
