export type ScoreBand = "low" | "mid" | "high";

export function scoreBand(score: number): ScoreBand {
  const floored = Math.floor(score);
  if (floored <= 4) return "low";
  if (floored <= 7) return "mid";
  return "high";
}

export interface SnackPerson {
  id: string;
  name: string;
  image: string | null;
}

export type VerdictView =
  | { author: SnackPerson; mine: boolean; hidden: true }
  | {
      author: SnackPerson;
      mine: boolean;
      hidden: false;
      score: number | null;
      comment: string;
    };

export interface SnackStopRef {
  id: string;
  name: string;
}

export interface SnackView {
  id: string;
  date: string;
  name: string;
  where: string;
  stop: SnackStopRef | null;
  stopOptions: SnackStopRef[];
  photo: { id: string; url: string; smallUrl: string } | null;
  addedBy: SnackPerson | null;
  createdAt: string;
  verdicts: VerdictView[];
  myVerdict: { score: number | null; comment: string } | null;
  waitingOnMe: boolean;
  qualifies: boolean;
  combined: number | null;
  spread: number | null;
}

export interface RawVerdict {
  author: SnackPerson;
  score: number | null;
  comment: string;
}

/** Didn't have it (a null score) is left out of both. */
export function combinedOf(scores: readonly (number | null)[]): Pick<SnackView, "combined" | "spread"> {
  const given = scores.filter((s): s is number => s !== null);
  return {
    combined: given.length > 0 ? Math.round((given.reduce((a, b) => a + b, 0) / given.length) * 10) / 10 : null,
    spread: given.length >= 2 ? Math.max(...given) - Math.min(...given) : null,
  };
}

/** The only place a Verdict is masked. Hidden entries carry no score or comment key at all. */
export function viewVerdicts(
  raw: readonly RawVerdict[],
  viewerId: string,
): Pick<
  SnackView,
  "verdicts" | "myVerdict" | "waitingOnMe" | "qualifies" | "combined" | "spread"
> {
  const mineRaw = raw.find((v) => v.author.id === viewerId) ?? null;
  const verdicts: VerdictView[] = raw.map((v) => {
    const mine = v.author.id === viewerId;
    if (!mine && !mineRaw) return { author: v.author, mine, hidden: true };
    return {
      author: v.author,
      mine,
      hidden: false,
      score: v.score,
      comment: v.comment,
    };
  });
  const qualifies = mineRaw !== null && raw.length >= 2;
  return {
    verdicts,
    myVerdict: mineRaw
      ? { score: mineRaw.score, comment: mineRaw.comment }
      : null,
    waitingOnMe: mineRaw === null,
    qualifies,
    ...(qualifies ? combinedOf(raw.map((v) => v.score)) : { combined: null, spread: null }),
  };
}

export interface StopSpan {
  id: string;
  name: string;
  arriveDate: string | null;
  departDate: string | null;
  sortOrder: number;
}

/** Stops covering `date` (arriveDate <= date <= departDate), in sortOrder. */
export function stopsCovering(
  date: string,
  stops: readonly StopSpan[],
): StopSpan[] {
  return stops
    .filter(
      (s) =>
        s.arriveDate !== null &&
        s.departDate !== null &&
        s.arriveDate <= date &&
        date <= s.departDate,
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

const ref = (s: StopSpan): SnackStopRef => ({ id: s.id, name: s.name });

/** The Stop a Snack lands on when none is chosen: the arriving Stop when several cover the date, else the only one, else null. */
export function defaultSnackStop(
  date: string,
  stops: readonly StopSpan[],
): SnackStopRef | null {
  const covering = stopsCovering(date, stops);
  if (covering.length === 0) return null;
  const arriving =
    covering.length === 1
      ? covering[0]
      : (covering.find((s) => s.arriveDate === date) ?? covering[covering.length - 1]);
  return ref(arriving);
}

/** `overrideStopId` when it still covers the date; else `defaultSnackStop`. */
export function snackStop(
  date: string,
  overrideStopId: string | null,
  stops: readonly StopSpan[],
): SnackStopRef | null {
  const chosen = overrideStopId
    ? stopsCovering(date, stops).find((s) => s.id === overrideStopId)
    : undefined;
  return chosen ? ref(chosen) : defaultSnackStop(date, stops);
}

export interface SnackStopOption extends SnackStopRef {
  isDefault?: boolean;
}

/** Every Stop covering the date when more than one covers it, else []; the one `defaultSnackStop` picks is marked. */
export function snackStopOptions(
  date: string,
  stops: readonly StopSpan[],
): SnackStopOption[] {
  const covering = stopsCovering(date, stops);
  if (covering.length < 2) return [];
  const fallback = defaultSnackStop(date, stops);
  return covering.map((s) => ({ ...ref(s), isDefault: s.id === fallback?.id }));
}

export type SnackSort = "newest" | "best" | "worst" | "divisive";

const byNewest = (a: SnackView, b: SnackView) =>
  b.createdAt.localeCompare(a.createdAt);

const measureOf = (s: SnackView, sort: Exclude<SnackSort, "newest">) =>
  s.qualifies ? (sort === "divisive" ? s.spread : s.combined) : null;

/** newest: createdAt desc. Others: qualifying Snacks with the measure first, ties to the more recent; the rest after, newest first. */
export function sortSnacks(
  snacks: readonly SnackView[],
  sort: SnackSort,
): SnackView[] {
  if (sort === "newest") return [...snacks].sort(byNewest);
  const direction = sort === "worst" ? 1 : -1;
  const ranked = snacks
    .filter((s) => measureOf(s, sort) !== null)
    .sort((a, b) => direction * (measureOf(a, sort)! - measureOf(b, sort)!) || byNewest(a, b));
  const rest = snacks.filter((s) => measureOf(s, sort) === null).sort(byNewest);
  return [...ranked, ...rest];
}

export interface SnackHighlights {
  best: SnackView;
  worst: SnackView;
  divisive: SnackView | null;
  favourites: { person: SnackPerson; snack: SnackView; score: number }[];
}

export const HIGHLIGHTS_MIN = 3;

/** null until HIGHLIGHTS_MIN qualifying Snacks have a combined score; divisive is null while none has a spread. Ties go to the more recent Snack. One favourite per person with a visible score on a qualifying Snack, viewer first. */
export function snackHighlights(
  snacks: readonly SnackView[],
): SnackHighlights | null {
  const qualifying = snacks.filter((s) => s.qualifies && s.combined !== null);
  if (qualifying.length < HIGHLIGHTS_MIN) return null;
  const widest = sortSnacks(qualifying, "divisive")[0];
  const divisive = widest.spread === null ? null : widest;
  const pick = (sort: Exclude<SnackSort, "newest">) =>
    sortSnacks(qualifying, sort)[0];

  const favourites = new Map<
    string,
    { person: SnackPerson; snack: SnackView; score: number; mine: boolean }
  >();
  for (const snack of qualifying) {
    for (const v of snack.verdicts) {
      if (v.hidden || v.score === null) continue;
      const current = favourites.get(v.author.id);
      const better =
        !current ||
        v.score > current.score ||
        (v.score === current.score &&
          snack.createdAt > current.snack.createdAt);
      if (better) {
        favourites.set(v.author.id, {
          person: v.author,
          snack,
          score: v.score,
          mine: v.mine,
        });
      }
    }
  }

  return {
    best: pick("best"),
    worst: pick("worst"),
    divisive,
    favourites: [...favourites.values()]
      .sort(
        (a, b) =>
          Number(b.mine) - Number(a.mine) ||
          a.person.name.localeCompare(b.person.name),
      )
      .map(({ person, snack, score }) => ({ person, snack, score })),
  };
}
