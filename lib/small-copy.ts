import "server-only";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { scheduleBlobDeletion } from "@/lib/blob-retention";
import { reportError } from "@/lib/error-sink";
import { isWebpBytes } from "@/lib/cover-save";

const MAX_SMALL_COPY_BYTES = 200_000;

export async function acceptSmallCopy(entry: unknown): Promise<Buffer | null> {
  if (!(entry instanceof File)) return null;
  if (entry.type !== "image/webp" || entry.size <= 0 || entry.size > MAX_SMALL_COPY_BYTES) return null;
  const bytes = Buffer.from(await entry.arrayBuffer());
  return isWebpBytes(bytes) ? bytes : null;
}

export async function saveSmallCopy(opts: {
  attachmentId: string;
  storageKey: string;
  small: Buffer;
  route: string;
}): Promise<void> {
  const smallKey = `${opts.storageKey}-sm`;
  try {
    await getStorage().save(smallKey, opts.small, "image/webp");
    await db.attachment.update({ where: { id: opts.attachmentId }, data: { smallKey } });
  } catch (err) {
    await scheduleBlobDeletion([smallKey]);
    await reportError(err, { route: opts.route, source: "server" });
  }
}
