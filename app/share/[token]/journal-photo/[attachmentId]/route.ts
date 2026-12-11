import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { findShareLink } from "@/lib/share/lookup";
import { canWriteJournal } from "@/lib/journal-window";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import { serveAttachment } from "@/lib/attachment-serve";
import { shareShowsSnackPhoto } from "@/lib/share/snacks";
import { markCold, withColdTiming } from "@/lib/perf/cold";

markCold("route-module");

/**
 * GET /share/:token/journal-photo/:attachmentId
 *
 * Share-link-scoped serve route for a Journal photo (spec L / ADR 0051
 * amendment) or a Snack photo. Deliberately NO auth — Share links are public
 * bearer URLs, the same trust model as the rest of `app/share/[token]`. Never imports a
 * server action (every export of a "use server" module is a publicly
 * callable endpoint on its own, with no path-derived scoping) — only plain
 * lib modules, so this route does its own scoping start to finish.
 *
 * 404 unless ALL of:
 *   1. the token resolves to a link that exists (not revoked/rotated — a
 *      rotated link's old token simply matches no row) with its
 *      `includeJournal` dial on
 *   2. the attachment is a JOURNAL *photo* of THAT link's trip (never
 *      another trip's, never a ticket/passport-scan/other Attachment, and
 *      never a non-image Journal upload — `mime` must start with "image/")
 *   3. its date (`targetId`) is an arrived Trip day — `canWriteJournal` with
 *      the Trip's own reference-timezone "today" (the controller ruling:
 *      this check IS the "day has arrived" check here, not just for writes)
 *   4. it is the photo of a JournalEntry on that trip and date that is not
 *      `hiddenFromShares` (ADR 0081: an entry is its photo, so a Journal
 *      upload that is no entry's photo never shows)
 *
 * A SNACK photo 404s unless the link has `includeJournal` on, it is an image
 * of THAT trip, and it is the current photo of a Snack the Share page shows
 * (`shareShowsSnackPhoto`, which looks up only that Snack: a Snack inside a
 * live Surprise, or a replaced older photo, never matches). The Journal
 * checks 3 and 4 do not apply to it.
 *
 * The 302 is CDN-cached for up to an hour (spec 2026-12-10 P1), so checks 1-4
 * and the Snack rule run only on a CDN miss.
 *
 * Every 404 is `Cache-Control: no-store` so a browser never heuristically
 * caches "not found" for a token that later gets a fresh photo, or a link
 * whose dial gets turned on.
 */
function notFoundResponse() {
  return NextResponse.json(
    { error: "Not found" },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = withColdTiming(async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string; attachmentId: string }> },
) {
  const { token, attachmentId } = await params;

  // 1. Token → link, dial on. The one Share-link lookup (lib/share/lookup.ts):
  // an unknown, revoked or rotated token, or a Trip in Recently deleted
  // (ADR 0067), matches nothing and 404s the same.
  const shareLink = await findShareLink(token);
  if (!shareLink || !shareLink.includeJournal) return notFoundResponse();
  const tripId = shareLink.trip.id;

  // 2. Attachment is a JOURNAL photo of this link's trip.
  const attachment = await db.attachment.findUnique({
    where: { id: attachmentId },
    select: {
      id: true,
      tripId: true,
      targetType: true,
      targetId: true,
      filename: true,
      mime: true,
      storageKey: true,
      smallKey: true,
    },
  });
  if (
    !attachment ||
    (attachment.targetType !== "JOURNAL" && attachment.targetType !== "SNACK") ||
    attachment.tripId !== tripId ||
    !attachment.targetId ||
    !attachment.mime.startsWith("image/")
  ) {
    return notFoundResponse();
  }

  const small = req.nextUrl.searchParams.get("size") === "sm" && attachment.smallKey;
  const served = small ? { ...attachment, storageKey: small, mime: "image/webp" } : attachment;

  if (attachment.targetType === "SNACK") {
    if (!(await shareShowsSnackPhoto(tripId, attachment.id, attachment.targetId))) return notFoundResponse();
    return serveAttachment(served, { cdnCache: true });
  }

  // 3. The day has arrived (canWriteJournal IS the "day has arrived" check).
  const window = await loadJournalWindow(tripId);
  if (!canWriteJournal({ ...window, date: attachment.targetId })) {
    return notFoundResponse();
  }

  // 4. It is the photo of an entry on this trip and date not marked "Keep off
  // Share links".
  const entry = await db.journalEntry.findFirst({
    where: { photoId: attachment.id, tripId, date: attachment.targetId, hiddenFromShares: false },
    select: { id: true },
  });
  if (!entry) return notFoundResponse();

  return serveAttachment(served, { cdnCache: true });
});
