import type { Flag } from "@/lib/flags";

export interface FlagDayLookup {
  stopArrive: Record<string, string | null>;
  transportDepart: Record<string, string>;
}

export interface FlagDayGroup {
  dateISO: string | null;
  warnings: Flag[];
  notes: Flag[];
}

function dayOf(flag: Flag, lookup: FlagDayLookup): string | null {
  if (flag.date) return flag.date;
  const stopId =
    flag.stopId ??
    (flag.targetType === "STOP" || flag.targetType === "ACCOMMODATION" ? flag.targetId : undefined);
  const arrive = stopId ? lookup.stopArrive[stopId] : null;
  if (arrive) return arrive;
  if (flag.targetType === "TRANSPORT" && flag.targetId) {
    return lookup.transportDepart[flag.targetId] ?? null;
  }
  return null;
}

export function groupFlagsByDay(flags: Flag[], lookup: FlagDayLookup): FlagDayGroup[] {
  const groups = new Map<string | null, FlagDayGroup>();
  for (const flag of flags) {
    const dateISO = dayOf(flag, lookup);
    let group = groups.get(dateISO);
    if (!group) {
      group = { dateISO, warnings: [], notes: [] };
      groups.set(dateISO, group);
    }
    (flag.severity === "warning" ? group.warnings : group.notes).push(flag);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.dateISO === b.dateISO) return 0;
    if (a.dateISO === null) return -1;
    if (b.dateISO === null) return 1;
    return a.dateISO < b.dateISO ? -1 : 1;
  });
}
