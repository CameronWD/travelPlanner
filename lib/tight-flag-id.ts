const TIGHT_PREFIX = "tight-";

export function tightFlagId(prevId: string, nextId: string): string {
  return `${TIGHT_PREFIX}${prevId}-${nextId}`;
}

// Item ids are cuids, so never hyphenated.
export function tightFlagItems(flagId: string): { fromItemId: string; toItemId: string } | null {
  if (!flagId.startsWith(TIGHT_PREFIX)) return null;
  const parts = flagId.slice(TIGHT_PREFIX.length).split("-");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { fromItemId: parts[0], toItemId: parts[1] };
}
