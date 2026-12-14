import type { SurpriseView } from "@/lib/surprise";
import type { PlaceholderItem, SurpriseVisibility } from "@/lib/surprise-visibility";

/**
 * Pure: visible Item rows + the placeholders, each with `surprise`.
 * Placeholders are appended; callers sort as they render.
 */
export function mergePlanItems<T extends { id: string }>(
  rows: T[],
  v: SurpriseVisibility,
): Array<(T | PlaceholderItem) & { surprise: SurpriseView | null }> {
  return [
    ...rows.map((r) => ({ ...r, surprise: v.views.items.get(r.id) ?? null })),
    ...v.placeholderItems,
  ];
}
