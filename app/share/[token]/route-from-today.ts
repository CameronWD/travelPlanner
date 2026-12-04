interface RouteStop {
  id: string;
  departDate: string;
  days: { dateISO: string; isToday: boolean }[];
}

export interface RouteFromToday {
  todayISO: string;
  /** The Stop being reached, or else the Stop whose day list holds today. */
  todayId: string;
  /** On a travel day, the Stop being left (or left earlier today). */
  leftId: string | null;
  /** The finished Stops, folded into "Earlier". */
  earlierIds: string[];
}

export const EARLIER_FOLD = "earlier";
export const earlierDaysFold = (stopId: string) => `days:${stopId}`;

/** R3: the route starts at today. Null when no Stop's days hold today. */
export function routeFromToday(stops: readonly RouteStop[], hereId: string | null): RouteFromToday | null {
  const holds = stops.findIndex((s) => s.days.some((d) => d.isToday));
  if (holds < 0) return null;
  const todayISO = stops[holds].days.find((d) => d.isToday)!.dateISO;
  // An overnight leg: the Stop left today is still the one whose days hold today; the next is being reached.
  const at = stops[holds].departDate === todayISO && holds + 1 < stops.length ? holds + 1 : holds;
  const prev = stops[at - 1];
  const leftId = prev && (prev.id === hereId || prev.departDate === todayISO) ? prev.id : null;
  return { todayISO, todayId: stops[at].id, leftId, earlierIds: stops.slice(0, leftId ? at - 1 : at).map((s) => s.id) };
}

/**
 * What opens at first, and what must open to see a Stop or a day. Without R3, the one Stop the
 * server picked opens and a day needs only its Stop.
 */
export function routeFolds(stops: readonly RouteStop[], route: RouteFromToday | null, initialOpenId: string | null) {
  if (!route) {
    return {
      initialOpenIds: initialOpenId ? [initialOpenId] : [],
      stopFolds: {},
      dayFolds: Object.fromEntries(stops.flatMap((s) => s.days.map((d) => [d.dateISO, [s.id]]))),
    };
  }
  const earlier = new Set(route.earlierIds);
  const todayFirst = new Set([route.leftId, route.todayId]);
  return {
    initialOpenIds: [route.leftId, route.todayId].filter((id): id is string => id !== null),
    stopFolds: Object.fromEntries(route.earlierIds.map((id) => [id, [EARLIER_FOLD]])),
    dayFolds: Object.fromEntries(
      stops.flatMap((s) =>
        s.days.map((d) => [
          d.dateISO,
          [
            ...(earlier.has(s.id) ? [EARLIER_FOLD] : []),
            s.id,
            ...(todayFirst.has(s.id) && d.dateISO < route.todayISO ? [earlierDaysFold(s.id)] : []),
          ],
        ]),
      ),
    ),
  };
}
