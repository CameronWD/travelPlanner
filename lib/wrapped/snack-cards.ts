import { formatDayLabel } from "@/lib/dates";

import { COPY } from "./copy";
import { byRecency } from "./people";
import type { CountedSnack, Polaroid, WrappedCard, WrappedCardKey, WrappedPerson, WrappedStop } from "./types";

type SnackCard<K extends WrappedCardKey> = Extract<WrappedCard, { key: K }>;
type Scored = CountedSnack & { combined: number };

const isScored = (s: CountedSnack): s is Scored => s.combined !== null;

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

const stopOf = (snack: CountedSnack, stops: readonly WrappedStop[]) => stops.find((s) => s.id === snack.stopId) ?? null;

const scoreOf = (snack: CountedSnack, person: WrappedPerson) =>
  snack.scores.find((s) => s.person.id === person.id)?.score ?? null;

const commentOf = (snack: CountedSnack, person: WrappedPerson) =>
  snack.verdicts.find((v) => v.authorId === person.id)?.comment ?? "";

export function snackPolaroid(snack: CountedSnack, stops: readonly WrappedStop[], caption: string | null): Polaroid {
  return { photo: snack.photo, tone: stopOf(snack, stops)?.tone ?? null, caption, alt: snack.name };
}

function featured(snack: CountedSnack, stops: readonly WrappedStop[]) {
  const stop = stopOf(snack, stops);
  const day = formatDayLabel(snack.date);
  return {
    tone: stop?.tone ?? ("coral" as const),
    name: snack.name,
    polaroid: snackPolaroid(snack, stops, stop ? `${stop.name} · ${day}` : day),
  };
}

export function jointCard(
  snacks: readonly CountedSnack[],
  stops: readonly WrappedStop[],
): SnackCard<"snack-joint"> | null {
  const shared = snacks.filter(isScored).filter((s) => s.spread !== null);
  const [best] = [...shared].sort((a, b) => b.combined - a.combined || byRecency(a, b));
  if (!best) return null;
  const same = shared.filter((s) => s.spread === 0).length;
  return {
    key: "snack-joint",
    ...featured(best, stops),
    scores: best.scores,
    foot: COPY.joint.foot(same, shared.length, best.spread === 0),
  };
}

function topFive(snacks: readonly CountedSnack[], person: WrappedPerson) {
  return snacks
    .flatMap((snack) => {
      const score = scoreOf(snack, person);
      if (score === null) return [];
      const others = snack.scores.flatMap((s) => (s.person.id !== person.id && s.score !== null ? [s.score] : []));
      return [{ snack, score, others: others.length > 0 ? mean(others) : -1 }];
    })
    .sort((a, b) => b.score - a.score || b.others - a.others || byRecency(a.snack, b.snack))
    .slice(0, 5);
}

export function topCards(
  snacks: readonly CountedSnack[],
  people: readonly WrappedPerson[],
  stops: readonly WrappedStop[],
): SnackCard<"snack-top">[] {
  const averages = people.map((person) => {
    const given = snacks.flatMap((s) => scoreOf(s, person) ?? []);
    return given.length > 0 ? mean(given) : null;
  });
  const [first, second] = averages;
  const gap = people.length === 2 && first !== null && second !== null ? Math.abs(first - second) : null;
  // 8.2 - 7.7 is 0.4999999999999991
  const apart = gap !== null && gap >= 0.5 - 1e-9;

  let lead: { name: string; ids: Set<string> } | null = null;
  const cards: SnackCard<"snack-top">[] = [];
  for (const [personIndex, person] of people.entries()) {
    const average = averages[personIndex];
    if (average === null) continue;
    const picked = topFive(snacks, person);
    const name = people.length === 1 ? null : person.name;
    const higher = average > (averages[1 - personIndex] ?? 0);

    const foot = [COPY.top.average(name, average)];
    if (lead) {
      const { ids } = lead;
      foot.push(COPY.top.overlap(picked.filter((p) => ids.has(p.snack.id)).length, picked.length, lead.name));
      if (gap !== null && !apart) foot.push(COPY.top.apart(gap));
    } else if (personIndex === 0) {
      lead = { name: person.name, ids: new Set(picked.map((p) => p.snack.id)) };
    }

    cards.push({
      key: "snack-top",
      tone: personIndex % 2 === 0 ? "coral" : "ink",
      person,
      personIndex,
      kicker: COPY.top.kicker(name, picked.length),
      headline: COPY.top.headline(name, apart ? (higher ? "high" : "low") : "plain", picked.length),
      rows: picked.map(({ snack, score }) => ({
        name: snack.name,
        stopName: stopOf(snack, stops)?.name ?? null,
        thumb: snackPolaroid(snack, stops, null),
        score,
        otherLine: COPY.top.otherLine(
          snack.scores.filter((s) => s.person.id !== person.id).map((s) => ({ name: s.person.name, score: s.score })),
        ),
      })),
      foot: foot.join(" "),
    });
  }
  return cards;
}

export function bottomCard(
  snacks: readonly CountedSnack[],
  stops: readonly WrappedStop[],
): SnackCard<"snack-bottom"> | null {
  const scored = snacks.filter(isScored);
  if (scored.length < 8) return null;
  const lowest = [...scored].sort((a, b) => a.combined - b.combined || byRecency(a, b)).slice(0, 5);

  const owned = new Map<string, { name: string; n: number }>();
  for (const snack of lowest) {
    const stop = stopOf(snack, stops);
    if (stop) owned.set(stop.id, { name: stop.name, n: (owned.get(stop.id)?.n ?? 0) + 1 });
  }
  const [worst] = [...owned.values()].sort((a, b) => b.n - a.n);

  return {
    key: "snack-bottom",
    tone: "cream",
    rows: lowest.map((snack) => {
      const [harshest] = snack.scores
        .flatMap(({ person, score }) => (score === null ? [] : [{ person, score }]))
        .sort((a, b) => a.score - b.score);
      const comment = commentOf(snack, harshest.person);
      return {
        name: snack.name,
        sub: comment ? COPY.bottom.quote(harshest.person.name, comment) : (stopOf(snack, stops)?.name ?? ""),
        thumb: snackPolaroid(snack, stops, null),
        scores: snack.scores,
      };
    }),
    foot: worst && worst.n >= 2 ? COPY.bottom.foot(worst.name, worst.n) : null,
  };
}

export function splitCard(
  snacks: readonly CountedSnack[],
  people: readonly WrappedPerson[],
  stops: readonly WrappedStop[],
): SnackCard<"split"> | null {
  if (people.length < 2) return null;
  const [widest, next] = snacks
    .flatMap((snack) => (snack.spread === null ? [] : [{ snack, gap: snack.spread }]))
    .sort((a, b) => b.gap - a.gap || byRecency(a.snack, b.snack));
  if (!widest || widest.gap < 2) return null;

  const given = widest.snack.scores.flatMap(({ person, score }) => (score === null ? [] : [{ person, score }]));
  const values = given.map((g) => g.score);
  const sides = [
    given.find((g) => g.score === Math.max(...values))!,
    given.find((g) => g.score === Math.min(...values))!,
  ];

  return {
    key: "split",
    ...featured(widest.snack, stops),
    sides: sides.map((side) => ({ ...side, comment: commentOf(widest.snack, side.person) })),
    foot: COPY.split.foot(widest.gap, next && next.gap > 0 ? { gap: next.gap, name: next.snack.name } : null),
  };
}

export function ateBestCard(
  snacks: readonly CountedSnack[],
  people: readonly WrappedPerson[],
  stops: readonly WrappedStop[],
): SnackCard<"ate-best"> | null {
  const ranked = stops
    .map((stop) => {
      const eaten = snacks
        .filter(isScored)
        .filter((s) => s.stopId === stop.id)
        .sort((a, b) => b.combined - a.combined || byRecency(a, b));
      return { stop, eaten, average: mean(eaten.map((s) => s.combined)) };
    })
    .filter((s) => s.eaten.length >= 3)
    .sort((a, b) => b.average - a.average);
  const [best, ...rest] = ranked;
  if (!best) return null;

  return {
    key: "ate-best",
    tone: best.stop.tone,
    stopName: best.stop.name,
    line: COPY.ateBest.line(best.eaten.length, best.average, people.length),
    polaroids: best.eaten
      .filter((s) => s.photo)
      .slice(0, 6)
      .map((s) => snackPolaroid(s, stops, s.name)),
    tags: rest.slice(0, 3).map((s) => COPY.ateBest.tag(s.stop.name, s.average)),
  };
}
