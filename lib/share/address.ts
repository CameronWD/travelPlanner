const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const SHARE_CODE_LENGTH = 12;
const SLUG_MAX = 40;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function newShareCode(): string {
  const limit = 256 - (256 % ALPHABET.length);
  let code = "";
  while (code.length < SHARE_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(SHARE_CODE_LENGTH * 2))) {
      if (byte >= limit) continue;
      code += ALPHABET[byte % ALPHABET.length];
      if (code.length === SHARE_CODE_LENGTH) break;
    }
  }
  return code;
}

export function shareSlug(tripName: string): string {
  const slug = tripName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return "trip";
  if (slug.length <= SLUG_MAX) return slug;
  const cut = slug.slice(0, SLUG_MAX + 1);
  const boundary = cut.lastIndexOf("-");
  const trimmed = boundary > 0 ? cut.slice(0, boundary) : cut.slice(0, SLUG_MAX);
  return trimmed.replace(/-+$/, "");
}

export function isLegacyShareToken(segment: string): boolean {
  return UUID_RE.test(segment);
}

export function shareTokenFromSegment(segment: string): string {
  if (isLegacyShareToken(segment)) return segment;
  return segment.slice(segment.lastIndexOf("-") + 1).toLowerCase();
}

export function sharePath(tripName: string, token: string): string {
  return isLegacyShareToken(token) ? `/share/${token}` : `/share/${shareSlug(tripName)}-${token}`;
}
