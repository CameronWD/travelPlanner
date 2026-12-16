import { sendOutboxJournal, sendOutboxSnack, sendOutboxUnplanned, sendOutboxVerdict } from "@/server/actions/outbox";
import type { ActionResult } from "@/lib/action-result";
import { noteStaleApp } from "@/lib/stale-app";
import { explainSendFailure } from "@/components/outbox/send-failure";
import { firstErrorMessage } from "@/components/ui/action-failure";
import { photoUnreadable, UNREADABLE_PHOTO, WAIT_FOR_AUTHOR, type OutboxItem, type OutboxPhoto, type SendResult } from "@/lib/outbox/types";

// IndexedDB may hand a Blob back without its type, and the server checks both File and type.
function appendPhoto(fd: FormData, photo: OutboxPhoto) {
  fd.set("photoId", photo.id);
  fd.set("file", new File([photo.file], photo.name, { type: photo.type }));
  if (photo.small) fd.set("small", new File([photo.small], "small.webp", { type: "image/webp" }));
}

function appendVerdict(fd: FormData, verdict: { score: number | null; comment: string }) {
  if (verdict.score === null) fd.set("skipped", "1");
  else fd.set("score", String(verdict.score));
  fd.set("comment", verdict.comment);
}

function formFor(item: OutboxItem): FormData {
  const fd = new FormData();
  fd.set("tripId", item.tripId);
  fd.set("id", item.id);
  fd.set("userId", item.userId);
  return fd;
}

function toSendResult(result: ActionResult): SendResult {
  if (!result.success && result.code === WAIT_FOR_AUTHOR) throw new Error(firstErrorMessage(result, WAIT_FOR_AUTHOR));
  return result.success ? { ok: true } : { ok: false, retry: false, message: firstErrorMessage(result, "That didn't send. Discard it and add it again.") };
}

const UNREADABLE_REFUSAL: SendResult = { ok: false, retry: false, message: UNREADABLE_PHOTO };

export async function sendOutboxItem(item: OutboxItem): Promise<SendResult> {
  if (photoUnreadable(item)) return UNREADABLE_REFUSAL;
  let result: ActionResult;
  try {
    result = await dispatch(item);
  } catch (error) {
    if (noteStaleApp(error)) return { ok: false, stale: true };
    const explained = await explainSendFailure(item, error);
    if (explained.message === UNREADABLE_PHOTO) return UNREADABLE_REFUSAL;
    throw explained;
  }
  try {
    return toSendResult(result);
  } catch (error) {
    throw await explainSendFailure(item, error, { checkPhoto: false });
  }
}

async function dispatch(item: OutboxItem): Promise<ActionResult> {
  switch (item.kind) {
    case "snack": {
      const fd = formFor(item);
      fd.set("date", item.snack.date);
      fd.set("name", item.snack.name);
      fd.set("where", item.snack.where);
      fd.set("stopId", item.snack.stopId ?? "");
      if (item.photo) appendPhoto(fd, item.photo);
      if (item.verdict) appendVerdict(fd, item.verdict);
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
      const fd = formFor(item);
      fd.set("snackId", item.snackId);
      appendVerdict(fd, item);
      return sendOutboxVerdict(fd);
    }
    case "unplanned": {
      const fd = formFor(item);
      fd.set("date", item.item.date);
      fd.set("title", item.item.title);
      fd.set("stopId", item.item.stopId ?? "");
      const { place } = item.item;
      if (place) {
        fd.set("address", place.address ?? "");
        fd.set("lat", String(place.lat));
        fd.set("lng", String(place.lng));
        fd.set("placeId", place.placeId);
        fd.set("countryCode", place.countryCode ?? "");
      }
      return sendOutboxUnplanned(fd);
    }
  }
}
