import { groupJourney } from "@/lib/share/journal-view";
import { stopHue } from "@/lib/stop-colours";
import type { Hue } from "@/lib/hues";
import type { ShareStage } from "@/lib/share/view";
import type { JournalCard } from "../journal-polaroids";

export interface PhotoGroup {
  key: string;
  stopName: string;
  hue: Hue;
  arriveDate: string | null;
  departDate: string | null;
  photos: JournalCard[];
}

export function journeyPhotoGroups(
  cards: readonly JournalCard[],
  stops: readonly { id: string; name: string; arriveDate: string; departDate: string; sortOrder: number }[],
  stage: ShareStage,
): PhotoGroup[] {
  const newestFirst = stage === "during";
  const groups = groupJourney(cards, stops).map((g, i): PhotoGroup => {
    const stop = stops.find((s) => s.id === g.stopId);
    const days = newestFirst ? [...g.days].reverse() : g.days;
    return {
      key: `${g.stopId}:${i}`,
      stopName: g.name ?? "On the way",
      hue: stop ? stopHue(stop.sortOrder) : "stone",
      arriveDate: g.arriveDate,
      departDate: g.departDate,
      photos: days.flatMap((d) => (newestFirst ? [...d.cards].reverse() : d.cards)),
    };
  });
  return newestFirst ? groups.reverse() : groups;
}
