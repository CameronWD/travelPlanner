import type { PlanId } from "@/lib/plan-scope";
import type { SurpriseView } from "@/lib/surprise";
import type { PlaceholderItem, SurpriseVisibility } from "@/lib/surprise-visibility";

/**
 * Pure: visible Item rows + this plan's placeholders, each with `surprise`.
 * Placeholders are appended (visibility is loaded across every fork, so only
 * the ones whose forkId is this plan belong); callers sort as they render.
 */
export function mergePlanItems<T extends { id: string }>(
  rows: T[],
  v: SurpriseVisibility,
  plan: PlanId,
): Array<(T | PlaceholderItem) & { surprise: SurpriseView | null }> {
  const forkId = plan ?? null;
  return [
    ...rows.map((r) => ({ ...r, surprise: v.views.items.get(r.id) ?? null })),
    ...v.placeholderItems.filter((p) => p.forkId === forkId),
  ];
}
