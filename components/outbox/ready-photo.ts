import { compressImage, compressJournalSmall, oversizeUploadMessage } from "@/lib/image-compress";
import { newClientId } from "@/lib/outbox/client-id";
import type { OutboxPhoto } from "@/lib/outbox/types";

export const PICKED_PHOTO_UNREADABLE = "This phone can’t read that photo. Pick another.";
export const PHOTO_GETTING_READY = "Getting photo ready…";

async function keepInMemory(file: File): Promise<File> {
  return new File([await file.arrayBuffer()], file.name, { type: file.type });
}

export async function readyPhoto(file: File): Promise<OutboxPhoto | string> {
  try {
    const [compressed, small] = await Promise.all([compressImage(file), compressJournalSmall(file)]);
    const oversize = oversizeUploadMessage(compressed);
    if (oversize) return oversize;
    const keptSmall = small && !oversizeUploadMessage(compressed, small) ? small : null;
    const [kept, keptSmallCopy] = await Promise.all([
      keepInMemory(compressed),
      keptSmall ? keepInMemory(keptSmall) : null,
    ]);
    return { id: newClientId(), file: kept, small: keptSmallCopy, name: kept.name, type: kept.type };
  } catch {
    return PICKED_PHOTO_UNREADABLE;
  }
}
