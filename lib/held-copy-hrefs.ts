import { tripPath } from "@/lib/trip-path";

export function heldCopyHrefs(tripRef: string, tomorrow: string | null): string[] {
  const home = tripPath(tripRef);
  return tomorrow ? [home, tripPath(tripRef, "/tomorrow")] : [home];
}
