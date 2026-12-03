const TERMINAL = /\s*Terminal:\s*\S*$/i;
const CODE = /\s*\([A-Z0-9]{3,4}\)$/;
const AIRPORT_CODE = /^[A-Z]{3}$/;

const titleCase = (s: string) => s.toLowerCase().replace(/\p{L}+/gu, (w) => w[0].toUpperCase() + w.slice(1));

export function sharePlaceName(raw: string | null | undefined): string {
  const name = (raw ?? "").trim().replace(TERMINAL, "").replace(CODE, "").trim();
  const allCaps = /\p{Lu}/u.test(name) && !/\p{Ll}/u.test(name);
  return allCaps && !AIRPORT_CODE.test(name) ? titleCase(name) : name;
}

export function shareArrivalName(
  t: { mode: string; arrPlace?: string | null; arrIsHome?: boolean | null },
  stopName: string | null | undefined,
): string | null {
  if (t.arrIsHome) return null;
  const place = sharePlaceName(t.arrPlace);
  return (t.mode === "FLIGHT" ? place || stopName : stopName || place) || null;
}
