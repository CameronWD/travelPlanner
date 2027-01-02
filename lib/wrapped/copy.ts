import { oneDecimal } from "./people";

type Unit = "night" | "Stop" | "Snack" | "photo" | "day" | "Journal day" | "train" | "flight" | "bus" | "car" | "ferry" | "walk";
type ModeUnit = Extract<Unit, "train" | "flight" | "bus" | "car" | "ferry" | "walk">;

const PLURALS: Partial<Record<Unit, string>> = { bus: "buses", ferry: "ferries" };

const MODES: Record<string, { label: string; unit: ModeUnit } | undefined> = {
  FLIGHT: { label: "in the air", unit: "flight" },
  TRAIN: { label: "on trains", unit: "train" },
  BUS: { label: "on buses", unit: "bus" },
  CAR: { label: "in a car", unit: "car" },
  FERRY: { label: "on a ferry", unit: "ferry" },
  WALK: { label: "on foot", unit: "walk" },
};

const thousands = (n: number) => Math.round(n).toLocaleString("en-GB");

const count = (n: number, unit: Unit) => `${thousands(n)} ${n === 1 ? unit : (PLURALS[unit] ?? `${unit}s`)}`;

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${thousands(n)} times`);

const list = (items: readonly (string | number)[], last: "&" | "and") =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${last} ${items[items.length - 1]}`;

const dated = (longDate: string, stop: string | null) => (stop ? `${longDate}, ${stop}` : longDate);

export const COPY = {
  pill: "TRIP WRAPPED",
  tapToStart: "Tap to start",
  closeLabel: "Close Trip wrapped",
  readOnly: "Read only",
  names: (names: string[]) => list(names, "&"),
  count,
  times,
  thousands,
  openingLine: (nights: number, stops: number, argument: string | null) =>
    argument
      ? `${count(nights, "night")}, ${count(stops, "Stop")} and one argument about ${argument}.`
      : `${count(nights, "night")} and ${count(stops, "Stop")}.`,
  route: {
    kicker: "The route",
    headline: "The first photo at every Stop.",
    more: (n: number) => `${thousands(n)} more ${n === 1 ? "Stop" : "Stops"} ↓`,
    leg: (mode: string, km: number) =>
      `${mode.charAt(0).toUpperCase()}${mode.slice(1).toLowerCase()} · ${thousands(km)} km`,
  },
  numbers: {
    kicker: "The numbers",
    km: (n: number) => `${thousands(n)} km`,
    hours: (minutes: number, approx: boolean) => {
      const whole = Math.round(minutes);
      return `${approx ? "≈" : ""}${whole < 60 ? `${whole} min` : `${thousands(whole / 60)} h`}`;
    },
    earth: (ratio: number) =>
      ratio >= 1
        ? `${oneDecimal(ratio)} times round the Earth. Mostly sitting down.`
        : `${Math.round(ratio * 100)}% of the way round the Earth. Mostly sitting down.`,
    onceRound: "Once round the Earth",
    footnote: "Times marked ≈ are estimates from distance and type of travel.",
    modeLabel: (mode: string): string | null => MODES[mode]?.label ?? null,
    modeUnit: (mode: string): ModeUnit | null => MODES[mode]?.unit ?? null,
    longest: "longest leg",
    shortest: "shortest leg",
    fromTo: (a: string, b: string) => `${a} → ${b}`,
  },
  journal: {
    kicker: "The Journal",
    headline: "Every photo, start to finish.",
    headlineSampled: "The Journal, start to finish.",
    foot: (photos: number, days: number) => `${count(photos, "photo")} over ${count(days, "day")}.`,
  },
  sameDay: {
    kicker: "Same day, two views",
    heading: dated,
    foot: (people: number) => (people >= 3 ? "The day most of you posted." : "The day you both wrote the most."),
  },
  joint: {
    kicker: "Your joint favourite",
    foot: (same: number, total: number, thisOne: boolean) => {
      if (same === 0) return `${count(total, "Snack")}, and you never once gave the same score.`;
      const line = `You gave the same score ${times(same)} in ${count(total, "Snack")}.`;
      return thisOne ? `${line} This was the best of them.` : line;
    },
  },
  top: {
    kicker: (name: string | null, rows: number) => (name ? `${name}’s top ${rows}` : `Your top ${rows}`),
    headline: (name: string | null, mood: "high" | "low" | "plain", rows: number) => {
      if (name && mood === "high") return `${name} liked nearly everything.`;
      if (name && mood === "low") return `${name}, harder to please.`;
      const whose = name ? `${name}’s` : "Your";
      return rows >= 5 ? `${whose} five best.` : `${whose} favourites.`;
    },
    otherLine: (others: { name: string; score: number | null }[]): string | null => {
      if (others.length === 0) return null;
      if (others.length === 1) {
        const [{ name, score }] = others;
        return score === null ? `${name} skipped it` : `${name} gave it ${score}`;
      }
      const given = others.flatMap((o) => (o.score === null ? [] : [o.score]));
      return given.length === 0 ? "Others skipped it" : `Others gave it ${list(given, "and")}`;
    },
    average: (name: string | null, avg: number) =>
      `${name ? `${name}’s` : "Your"} average: ${oneDecimal(avg)}.`,
    overlap: (n: number, rows: number, firstName: string) => {
      if (n === 0) return `None of these made ${firstName}’s top 5.`;
      if (n === rows) return `All ${n} made ${firstName}’s top 5.`;
      const rest = rows - n === 1 ? "The other one is" : `The other ${rows - n} are`;
      return `${n} of these made ${firstName}’s top 5. ${rest} why you argue.`;
    },
    apart: (diff: number) => `Your averages are ${oneDecimal(diff)} apart.`,
  },
  bottom: {
    kicker: "The bottom five",
    headline: "Lessons were learned.",
    quote: (name: string, comment: string) => `${name}: “${comment}”`,
    foot: (stop: string, n: number) => `${stop} owns ${n} of these. Sorry, ${stop}.`,
  },
  split: {
    kicker: "The one you argued about",
    foot: (gap: number, next: { gap: number; name: string } | null) => {
      const line = `${gap} points apart.`;
      return next ? `${line} The next biggest split was ${next.gap}, over ${next.name}.` : line;
    },
  },
  ateBest: {
    kicker: "Where you ate best",
    line: (snacks: number, avg: number, people: number) => {
      const from = people === 1 ? "" : people === 2 ? " from both of you" : " from all of you";
      return `${count(snacks, "Snack")}. Average ${oneDecimal(avg)}${from}.`;
    },
    tag: (stop: string, avg: number) => `${stop} ${oneDecimal(avg)}`,
  },
  busiest: {
    kicker: "Busiest day",
    heading: (longDate: string, stop: string | null, things: number) =>
      `${dated(longDate, stop)}. ${thousands(things)} things.`,
    more: (n: number) => `+ ${thousands(n)} more`,
  },
  closing: {
    title: "That’s the Trip.",
    line: (people: number) =>
      people === 1 ? "The last photo you took." : "The last photo each of you took.",
    send: "Send to family",
    again: "Watch again",
    seeAll: (n: number) => `See all ${thousands(n)} Journal ${n === 1 ? "photo" : "photos"}`,
    madeWith: "Made with Teepee",
    counted: "Teepee counts visits to this page.",
    privacy: "Privacy",
  },
  wayIn: {
    title: "Trip wrapped",
    line: (nights: number, stops: number) =>
      `${count(nights, "night")} and ${count(stops, "Stop")}, looked back on.`,
    button: "Watch it",
  },
  wrap: {
    stillToFinish: "Still to finish before you wrap it:",
    personLine: (name: string | null, days: number, snacks: number) => {
      const parts = [days > 0 && count(days, "Journal day"), snacks > 0 && count(snacks, "Snack")];
      return `${name ?? "You"}: ${list(parts.filter((p) => p !== false), "and")}`;
    },
    allIn: (nights: number, stops: number) =>
      `Everything’s in. ${count(nights, "night")} and ${count(stops, "Stop")}, ready to look back on.`,
    finishYours: "Finish yours",
    asItIs: "Wrap it as it is",
    wrapIt: "Wrap it",
    family: "Once it’s wrapped, family with a Share link can watch it too.",
    notYet: "You can wrap the Trip once it’s over.",
  },
  sheet: {
    title: "Send to family",
    none: "No Share link shows the Journal yet.",
    setUp: "Set up a Share link",
    copied: "Link copied",
    copyFailed: "Couldn’t copy the link.",
  },
};
