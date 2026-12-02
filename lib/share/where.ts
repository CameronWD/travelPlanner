import type { Moment } from "./right-now";

export interface ShareWhere {
  currentStopId: string | null;
  moving: { fromId: string | null; toId: string | null } | null;
  finished: boolean;
}

export function shareWhere(i: {
  moment: Moment;
  clockStopId: string | null;
  stopIds: readonly string[];
  journey: { fromHome: boolean; toHome: boolean; toStopId: string | null } | null;
  baseStopId: string | null;
}): ShareWhere {
  const { moment, journey, stopIds } = i;
  if (moment.kind === "home") return { currentStopId: null, moving: null, finished: true };
  if (moment.kind !== "leg" && moment.kind !== "layover") return { currentStopId: i.clockStopId, moving: null, finished: false };
  if (moment.kind === "leg" && i.baseStopId !== null) return { currentStopId: i.baseStopId, moving: null, finished: false };

  const toHome = journey ? journey.toHome : moment.kind === "layover" && moment.toHome;
  if (toHome) return { currentStopId: null, moving: { fromId: stopIds.at(-1) ?? null, toId: null }, finished: false };
  if (journey?.fromHome) return { currentStopId: null, moving: { fromId: null, toId: stopIds[0] ?? null }, finished: false };

  const toId = journey?.toStopId ?? (moment.kind === "layover" ? moment.toStopId : null);
  const at = toId === null ? -1 : stopIds.indexOf(toId);
  if (at < 0) return { currentStopId: null, moving: null, finished: false };
  return { currentStopId: null, moving: { fromId: at > 0 ? stopIds[at - 1] : null, toId }, finished: false };
}
