import { db } from "@/lib/db";
import { attachmentBlobKeys } from "@/lib/attachment-blob-keys";

/** The keys among `keys` that a live Attachment or Trip row still points at. */
export async function stillReferencedBlobKeys(keys: string[]): Promise<Set<string>> {
  const [liveAttachments, liveCovers] = await Promise.all([
    db.attachment.findMany({
      where: { OR: [{ storageKey: { in: keys } }, { smallKey: { in: keys } }] },
      select: { storageKey: true, smallKey: true },
    }),
    db.trip.findMany({
      where: { OR: [{ coverImageKey: { in: keys } }, { coverSmallKey: { in: keys } }] },
      select: { coverImageKey: true, coverSmallKey: true },
    }),
  ]);
  return new Set<string>([
    ...liveAttachments.flatMap(attachmentBlobKeys),
    ...liveCovers.flatMap((t) => [t.coverImageKey, t.coverSmallKey]).filter((k): k is string => k != null),
  ]);
}
