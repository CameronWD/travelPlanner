/**
 * Server-only, deliberately NOT in a "use server" module (see the docblock in
 * lib/journal-window-loader.ts): callers have already access-checked `tripId`.
 */

import { db } from "@/lib/db";
import { REAL_PLAN } from "@/lib/plan-scope";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { smallPhotoUrl } from "@/lib/attachment-url";
import { TRAVELLER_SELECT, travellerImageUrl, travellerName, type TravellerLike } from "@/lib/traveller";
import { snackStop, snackStopOptions, viewVerdicts, type SnackPerson, type SnackView } from "@/lib/snacks";

const person = (u: TravellerLike): SnackPerson => ({ id: u.id, name: travellerName(u), image: travellerImageUrl(u) });

/** Every Snack of the Trip (or only those on `dates`), oldest first, as the viewer may see them. */
export async function loadSnacks(tripId: string, viewerId: string, opts?: { dates?: readonly string[] }): Promise<SnackView[]> {
  const [rows, stops, visibility] = await Promise.all([
    db.snack.findMany({
      where: { tripId, ...(opts?.dates ? { date: { in: [...opts.dates] } } : {}) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        date: true,
        name: true,
        where: true,
        stopId: true,
        createdAt: true,
        addedBy: { select: TRAVELLER_SELECT },
        // Never by score: the order must not let a viewer infer a hidden one.
        verdicts: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { score: true, comment: true, author: { select: TRAVELLER_SELECT } },
        },
      },
    }),
    db.stop.findMany({
      where: { tripId, ...REAL_PLAN, arriveDate: { not: null } },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, arriveDate: true, departDate: true, sortOrder: true },
    }),
    loadSurpriseVisibility(tripId, viewerId),
  ]);

  const attachments = rows.length
    ? await db.attachment.findMany({
        where: { tripId, targetType: "SNACK", targetId: { in: rows.map((r) => r.id) } },
        orderBy: { createdAt: "desc" },
        select: { id: true, url: true, targetId: true },
      })
    : [];
  const photoBySnack = new Map<string, { id: string; url: string; smallUrl: string }>();
  for (const a of attachments) {
    if (a.targetId && !photoBySnack.has(a.targetId)) {
      photoBySnack.set(a.targetId, { id: a.id, url: a.url, smallUrl: smallPhotoUrl(a.url) });
    }
  }

  const hidden = new Set(visibility.hiddenStopIds);

  return rows.map((r) => {
    const chosen = snackStop(r.date, r.stopId, stops);
    const options = snackStopOptions(r.date, stops);
    return {
      id: r.id,
      date: r.date,
      name: r.name,
      where: r.where,
      stop: chosen && !hidden.has(chosen.id) ? chosen : null,
      stopOptions: options.some((o) => hidden.has(o.id)) ? [] : options,
      photo: photoBySnack.get(r.id) ?? null,
      addedBy: r.addedBy ? person(r.addedBy) : null,
      createdAt: r.createdAt.toISOString(),
      ...viewVerdicts(
        r.verdicts.map((v) => ({ author: person(v.author), score: v.score, comment: v.comment })),
        viewerId,
      ),
    };
  });
}

/** How many of the Trip's Snacks the viewer has given no Verdict. */
export function countSnacksWaiting(tripId: string, viewerId: string): Promise<number> {
  return db.snack.count({ where: { tripId, verdicts: { none: { authorId: viewerId } } } });
}
