import { addDays, daysBetween } from "@/lib/dates";

export interface PlannedEntry { date: string; author: 0 | 1; photo: number; caption: string }

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], r: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const LINES = [
  (p: string) => `Slow morning in ${p}.`,
  (p: string) => `${p}, finally.`,
  (p: string) => `Lunch somewhere in ${p}, no regrets.`,
  (p: string) => `Got a bit lost in ${p}. Worth it.`,
  (p: string) => `Golden hour over ${p}.`,
  (p: string) => `Coffee number three in ${p}.`,
  (p: string) => `Feet are done. ${p} is not.`,
  (p: string) => `Best view in ${p} so far.`,
];

export function planJournal(o: {
  startDate: string;
  endDate: string;
  photoCount: number;
  placeFor: (date: string) => string | null;
}): PlannedEntry[] {
  const r = rng(20261203);
  const days = Array.from({ length: daysBetween(o.startDate, o.endDate) + 1 }, (_, i) => addDays(o.startDate, i));
  const total = Math.min(o.photoCount, 40);
  const rest = total - 3;
  const later = days.slice(3);
  const twos = rest >= later.length - 1 ? rest - (later.length - 2) : Math.floor(rest / 6);
  const ones = rest - 2 * twos;
  const kinds = shuffle(
    [...Array<number>(twos).fill(2), ...Array<number>(ones).fill(1), ...Array<number>(later.length - twos - ones).fill(0)],
    r,
  );
  const slots: { date: string; author: 0 | 1 }[] = [
    { date: days[0], author: 0 },
    { date: days[1], author: 1 },
    { date: days[2], author: 0 },
  ];
  later.forEach((date, i) => {
    if (kinds[i] === 2) slots.push({ date, author: 0 }, { date, author: 1 });
    else if (kinds[i] === 1) slots.push({ date, author: r() < 0.5 ? 0 : 1 });
  });
  const photos = [0, 1, 2, ...shuffle(Array.from({ length: o.photoCount - 3 }, (_, i) => i + 3), r)];
  return slots.map((s, i) => {
    const place = o.placeFor(s.date) ?? "On the way";
    const roll = r();
    const lineCount = roll < 1 / 3 ? 0 : roll < 0.7 ? 1 : roll < 0.9 ? 2 : 3;
    const caption = shuffle(LINES, r)
      .slice(0, lineCount)
      .map((l) => l(place))
      .join("\n");
    return { ...s, photo: photos[i], caption };
  });
}
