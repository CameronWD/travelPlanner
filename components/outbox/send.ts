import { sendOutboxJournal, sendOutboxSnack } from "@/server/actions/outbox";
import { saveVerdict } from "@/server/actions/snacks";
import type { OutboxItem, OutboxPhoto, SendResult } from "@/lib/outbox/types";

const VERDICT_REFUSED = "Couldn't save your Verdict.";

// IndexedDB may hand a Blob back without its type, and the server checks both File and type.
function appendPhoto(fd: FormData, photo: OutboxPhoto) {
  fd.set("photoId", photo.id);
  fd.set("file", new File([photo.file], photo.name, { type: photo.type }));
  if (photo.small) fd.set("small", new File([photo.small], "small.webp", { type: "image/webp" }));
}

function formFor(item: OutboxItem): FormData {
  const fd = new FormData();
  fd.set("tripId", item.tripId);
  fd.set("id", item.id);
  return fd;
}

export async function sendOutboxItem(item: OutboxItem): Promise<SendResult> {
  switch (item.kind) {
    case "snack": {
      const fd = formFor(item);
      fd.set("date", item.snack.date);
      fd.set("name", item.snack.name);
      fd.set("where", item.snack.where);
      fd.set("stopId", item.snack.stopId ?? "");
      if (item.photo) appendPhoto(fd, item.photo);
      if (item.verdict) {
        fd.set("score", String(item.verdict.score));
        fd.set("comment", item.verdict.comment);
      }
      return sendOutboxSnack(fd);
    }
    case "journal": {
      const fd = formFor(item);
      fd.set("date", item.date);
      fd.set("caption", item.caption);
      if (item.hiddenFromShares) fd.set("hiddenFromShares", "1");
      appendPhoto(fd, item.photo);
      return sendOutboxJournal(fd);
    }
    case "verdict": {
      const result = await saveVerdict(item.tripId, item.snackId, { score: item.score, comment: item.comment });
      if (result.success) return { ok: true };
      return { ok: false, retry: false, message: Object.values(result.errors).flat()[0] ?? VERDICT_REFUSED };
    }
  }
}
