import { sortItemsByVotes, type SortableItem } from "@/lib/votes";

export type WishlistGroupKey = "all-want" | "some-want" | "unvoted" | "not-for-us";

export interface WishlistGroup<T> {
  key: WishlistGroupKey;
  heading: string;
  ideas: T[];
}

function groupKeyFor(votes: SortableItem["votes"], travellerCount: number): WishlistGroupKey {
  if (votes.length === 0) return "unvoted";
  const wanting = votes.filter((v) => v.level !== "MEH").length;
  if (wanting === 0) return "not-for-us";
  if (wanting === votes.length && votes.length >= travellerCount) return "all-want";
  return "some-want";
}

export function groupIdeasByVotes<T extends SortableItem>(ideas: readonly T[], travellerCount: number): WishlistGroup<T>[] {
  const headings: Record<WishlistGroupKey, string> = {
    "all-want": travellerCount > 2 ? "You all want this" : "You both want this",
    "some-want": "One of you wants this",
    unvoted: "Not voted yet",
    "not-for-us": "Not for us",
  };
  const order: WishlistGroupKey[] = ["all-want", "some-want", "unvoted", "not-for-us"];
  const buckets = new Map<WishlistGroupKey, T[]>();
  for (const idea of sortItemsByVotes(ideas)) {
    const key = groupKeyFor(idea.votes, travellerCount);
    buckets.set(key, [...(buckets.get(key) ?? []), idea]);
  }
  return order.flatMap((key) => (buckets.has(key) ? [{ key, heading: headings[key], ideas: buckets.get(key)! }] : []));
}
