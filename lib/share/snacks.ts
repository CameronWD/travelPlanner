import { db } from "@/lib/db";
import { REAL_PLAN } from "@/lib/plan-scope";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import type { SnackView, StopSpan } from "@/lib/snacks";
import { shareTraveller } from "./share-traveller";
import { shareSnackChips, shareSnackViews, type ShareSnackChip } from "./snacks-view";

export type ShareSnackContext = { stops: StopSpan[]; hiddenStopIds: readonly string[] };

async function loadShareSnackViews(
  tripId: string,
  token: string,
  opts: { showPhoto: boolean; snackId?: string },
  ctx?: ShareSnackContext,
): Promise<{ snacks: SnackView[]; stops: StopSpan[] }> {
  const [rows, members, stops, hiddenStopIds] = await Promise.all([
    db.snack.findMany({
      where: { tripId, ...(opts.snackId && { id: opts.snackId }) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        date: true,
        name: true,
        where: true,
        stopId: true,
        createdAt: true,
        verdicts: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { score: true, comment: true, author: { select: TRAVELLER_SELECT } },
        },
      },
    }),
    db.tripMember.findMany({ where: { tripId }, orderBy: { createdAt: "asc" }, select: { userId: true } }),
    ctx
      ? ctx.stops
      : db.stop.findMany({
          where: { tripId, ...REAL_PLAN, arriveDate: { not: null } },
          orderBy: { sortOrder: "asc" },
          select: { id: true, name: true, arriveDate: true, departDate: true, sortOrder: true },
        }),
    ctx ? ctx.hiddenStopIds : loadSurpriseVisibility(tripId, null).then((v) => v.hiddenStopIds),
  ]);

  const attachments = rows.length
    ? await db.attachment.findMany({
        where: { tripId, targetType: "SNACK", targetId: { in: rows.map((r) => r.id) } },
        orderBy: { createdAt: "desc" },
        select: { id: true, targetId: true },
      })
    : [];
  const photoBySnack = new Map<string, string>();
  for (const a of attachments) {
    if (a.targetId && !photoBySnack.has(a.targetId)) photoBySnack.set(a.targetId, a.id);
  }

  const snacks = shareSnackViews(
    rows.map((r) => ({
      id: r.id,
      date: r.date,
      name: r.name,
      where: r.where,
      stopId: r.stopId,
      createdAt: r.createdAt.toISOString(),
      photoId: photoBySnack.get(r.id) ?? null,
      verdicts: r.verdicts.map((v) => {
        const t = shareTraveller(v.author, { token, showPhoto: opts.showPhoto });
        return { author: { id: t.id, name: t.name, image: t.image }, score: v.score, comment: v.comment };
      }),
    })),
    { token, memberIds: members.map((m) => m.userId), stops, hiddenStopIds },
  );

  return { snacks, stops };
}

/** Callers have already resolved `token` to `tripId` and checked the link's includeJournal. */
export async function loadShareSnacks(
  tripId: string,
  token: string,
  opts: { showPhoto: boolean },
  ctx?: ShareSnackContext,
): Promise<{ snacks: SnackView[]; chips: ShareSnackChip[] }> {
  const { snacks, stops } = await loadShareSnackViews(tripId, token, opts, ctx);
  return { snacks, chips: shareSnackChips(snacks, stops) };
}

export async function shareShowsSnackPhoto(tripId: string, attachmentId: string, snackId: string): Promise<boolean> {
  const { snacks } = await loadShareSnackViews(tripId, "", { showPhoto: false, snackId });
  return snacks[0]?.photo?.id === attachmentId;
}
