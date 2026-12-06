import { snackStop, type SnackPerson, type SnackView, type StopSpan } from "@/lib/snacks";

export interface ShareSnackRaw {
  id: string;
  date: string;
  name: string;
  where: string;
  stopId: string | null;
  createdAt: string;
  photoId: string | null;
  verdicts: { author: SnackPerson; score: number; comment: string }[];
}

export function shareSnackViews(
  raw: readonly ShareSnackRaw[],
  ctx: { token: string; memberIds: readonly string[]; stops: readonly StopSpan[]; hiddenStopIds: readonly string[] },
): SnackView[] {
  const hidden = new Set(ctx.hiddenStopIds);
  const views: SnackView[] = [];
  for (const r of raw) {
    const chosen = snackStop(r.date, r.stopId, ctx.stops);
    if ((chosen && hidden.has(chosen.id)) || (r.stopId && hidden.has(r.stopId))) continue;

    const given = new Set(r.verdicts.map((v) => v.author.id));
    const allIn = ctx.memberIds.length > 0 && ctx.memberIds.every((id) => given.has(id));
    const scores = r.verdicts.map((v) => v.score);
    const photoUrl = r.photoId ? `/share/${ctx.token}/journal-photo/${r.photoId}` : null;

    views.push({
      id: r.id,
      date: r.date,
      name: r.name,
      where: r.where,
      stop: chosen,
      stopOptions: [],
      photo: r.photoId ? { id: r.photoId, url: photoUrl!, smallUrl: `${photoUrl}?size=sm` } : null,
      addedBy: null,
      createdAt: r.createdAt,
      verdicts: allIn ? r.verdicts.map((v) => ({ author: v.author, mine: false, hidden: false, score: v.score, comment: v.comment })) : [],
      myVerdict: null,
      waitingOnMe: false,
      qualifies: allIn,
      combined: allIn ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
      spread: allIn ? Math.max(...scores) - Math.min(...scores) : null,
    });
  }
  return views;
}

export interface ShareSnackChip {
  key: string;
  label: string;
  count: number;
}

export function shareSnackChips(snacks: readonly SnackView[], stops: readonly StopSpan[]): ShareSnackChip[] {
  const counts = new Map<string, number>();
  let onTheWay = 0;
  for (const s of snacks) {
    if (s.stop) counts.set(s.stop.id, (counts.get(s.stop.id) ?? 0) + 1);
    else onTheWay++;
  }
  const chips: ShareSnackChip[] = [...stops]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((s) => counts.has(s.id))
    .map((s) => ({ key: s.id, label: s.name, count: counts.get(s.id)! }));
  if (onTheWay > 0) chips.push({ key: "on-the-way", label: "On the way", count: onTheWay });
  return chips;
}
