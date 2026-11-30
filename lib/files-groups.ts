import type { AttachmentView } from "@/lib/attachment-view";
import { attachmentName } from "@/lib/attachment-name";
import { addDays } from "@/lib/dates";

export interface FilesGroup {
  key: string;
  heading: string;
  files: AttachmentView[];
}

export const WHOLE_TRIP_KEY = "whole-trip";
export const SOON_KEY = "soon";

function byDateThenName(a: AttachmentView, b: AttachmentView): number {
  const ad = a.place?.date ?? null;
  const bd = b.place?.date ?? null;
  if (ad !== bd) return ad === null ? 1 : bd === null ? -1 : ad.localeCompare(bd);
  return attachmentName(a).localeCompare(attachmentName(b));
}

export function groupFilesByTrip(
  files: AttachmentView[],
  stops: { id: string; name: string; arriveDate: string | null; sortOrder: number }[],
  today: string | null,
): FilesGroup[] {
  const tomorrow = today ? addDays(today, 1) : null;
  const isSoon = (date: string, until: string | null) => today !== null && tomorrow !== null && date <= tomorrow && (until ?? date) >= today;
  const known = new Set(stops.map((s) => s.id));
  const soonFiles: AttachmentView[] = [];
  const wholeTrip: AttachmentView[] = [];
  const byStop = new Map<string, AttachmentView[]>();
  for (const f of files) {
    const date = f.place?.date ?? null;
    const stopId = f.place?.stopId ?? null;
    if (date && isSoon(date, f.place?.until ?? null)) soonFiles.push(f);
    else if (stopId && known.has(stopId)) byStop.set(stopId, [...(byStop.get(stopId) ?? []), f]);
    else wholeTrip.push(f);
  }
  const groups: FilesGroup[] = [];
  if (soonFiles.length > 0) groups.push({ key: SOON_KEY, heading: "Today and tomorrow", files: soonFiles.sort(byDateThenName) });
  if (wholeTrip.length > 0) groups.push({ key: WHOLE_TRIP_KEY, heading: "Whole trip", files: wholeTrip.sort(byDateThenName) });
  for (const s of [...stops].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const list = byStop.get(s.id);
    if (list) groups.push({ key: s.id, heading: s.name, files: list.sort(byDateThenName) });
  }
  return groups;
}
