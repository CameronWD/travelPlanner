import type { LocalMode } from "@/lib/travel-times/hops";

/**
 * Pure map/directions URL builders.
 *
 * No React, no network — fully unit-testable.
 */

export interface MapLinkParams {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  label?: string | null;
  placeId?: string | null;
}

/**
 * Build a Google Maps search URL.
 *
 * Without a placeId, `query` prefers:
 *   1. lat + lng → `<lat>,<lng>`
 *   2. address   → `<encoded address>`
 *   3. label     → `<encoded label>`
 *
 * With a placeId, `query` (required by Maps URLs, shown only as a fallback)
 * prefers label → address → lat,lng, and `query_place_id` opens the venue.
 *
 * Returns null if no query text is available.
 */
export function mapsUrl({ lat, lng, address, label, placeId }: MapLinkParams): string | null {
  const base = "https://www.google.com/maps/search/?api=1&query=";

  if (placeId) {
    const query = label || address || (lat != null && lng != null ? `${lat},${lng}` : null);
    if (!query) return null;
    return `${base}${encodeURIComponent(query)}&query_place_id=${encodeURIComponent(placeId)}`;
  }

  if (lat != null && lng != null) {
    return `${base}${encodeURIComponent(`${lat},${lng}`)}`;
  }

  const text = address || label;
  if (text) {
    return `${base}${encodeURIComponent(text)}`;
  }

  return null;
}

/**
 * Build an Apple Maps URL.
 *
 * Preference order:
 *   1. lat + lng → `?ll=<lat>,<lng>&q=<label or coords>`
 *   2. address   → `?q=<encoded address>`
 *   3. label     → `?q=<encoded label>`
 *
 * Returns null if none of the above are available.
 */
export function appleMapsUrl({ lat, lng, address, label }: MapLinkParams): string | null {
  const base = "https://maps.apple.com/";

  if (lat != null && lng != null) {
    const q = label || `${lat},${lng}`;
    return `${base}?ll=${encodeURIComponent(`${lat},${lng}`)}&q=${encodeURIComponent(q)}`;
  }

  const text = address || label;
  if (text) {
    return `${base}?q=${encodeURIComponent(text)}`;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Multi-stop directions builders
// ---------------------------------------------------------------------------

export interface DirectionsPoint {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  label?: string | null;
  placeId?: string | null;
}

function coordsText(p: DirectionsPoint): string | null {
  return p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : null;
}

/** Google shows the text it is given when it cannot resolve a place ID, so it leads with the address, then the name, then coordinates (coordinates before the name when there is no place ID). */
function googleText(p: DirectionsPoint): string | null {
  if (p.placeId) return p.address || p.label || coordsText(p);
  return p.address || coordsText(p) || p.label || null;
}

function googleWaypointText(p: DirectionsPoint, allHavePlaceIds: boolean): string | null {
  if (allHavePlaceIds) return googleText(p);
  return coordsText(p) || p.address || p.label || null;
}

function appleText(p: DirectionsPoint): string | null {
  return p.address || coordsText(p) || p.label || null;
}

/**
 * Google Maps multi-stop directions URL through the points in order
 * (origin = first, destination = last, waypoints = the middle). Returns null
 * if fewer than 2 points resolve to usable text. A place ID travels with the
 * point's name or address so Google opens the place, not an anonymous pin; a
 * waypoint list is only given place IDs when every waypoint has one, because
 * the two lists must stay aligned.
 */
export function googleDirectionsUrl(points: DirectionsPoint[]): string | null {
  const usable = points.filter((p) => googleText(p) != null);
  if (usable.length < 2) return null;
  const first = usable[0];
  const last = usable[usable.length - 1];
  const middle = usable.slice(1, -1);
  const params = new URLSearchParams({ api: "1", origin: googleText(first)!, destination: googleText(last)! });
  if (first.placeId) params.set("origin_place_id", first.placeId);
  if (last.placeId) params.set("destination_place_id", last.placeId);
  if (middle.length) {
    const allHavePlaceIds = middle.every((p) => p.placeId);
    const texts = middle.map((p) => googleWaypointText(p, allHavePlaceIds)!.replaceAll("|", " "));
    params.set("waypoints", texts.join("|"));
    if (allHavePlaceIds) params.set("waypoint_place_ids", middle.map((p) => p.placeId).join("|"));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Apple Maps directions URL. Apple does not reliably support intermediate
 * waypoints, so a multi-point route degrades to first→last (saddr/daddr).
 * Returns null if fewer than 2 points resolve.
 */
export function appleDirectionsUrl(points: DirectionsPoint[]): string | null {
  const texts = points.map(appleText).filter((t): t is string => t != null);
  if (texts.length < 2) return null;
  const params = new URLSearchParams({ saddr: texts[0], daddr: texts[texts.length - 1] });
  return `https://maps.apple.com/?${params.toString()}`;
}

const GOOGLE_TRAVEL_MODE: Record<LocalMode, string> = { DRIVE: "driving", TRANSIT: "transit", WALK: "walking" };

/**
 * Directions to a destination from wherever the Traveller is standing: no
 * origin is sent, so both apps start from the device's current location.
 * An unset Local travel mode is transit, the same default the travel times use.
 * Null when the destination has no coordinates, address or label.
 */
export function directionsFromHereUrl(
  dest: DirectionsPoint,
  mode: LocalMode | null,
): { google: string; apple: string } | null {
  const googleDestination = googleText(dest);
  const appleDestination = appleText(dest);
  if (!googleDestination || !appleDestination) return null;
  const google = new URLSearchParams({ api: "1", destination: googleDestination });
  if (dest.placeId) google.set("destination_place_id", dest.placeId);
  google.set("travelmode", GOOGLE_TRAVEL_MODE[mode ?? "TRANSIT"]);
  const apple = new URLSearchParams({ daddr: appleDestination, dirflg: mode === "DRIVE" ? "d" : mode === "WALK" ? "w" : "r" });
  return {
    google: `https://www.google.com/maps/dir/?${google.toString()}`,
    apple: `https://maps.apple.com/?${apple.toString()}`,
  };
}

export function directionsBackUrl(
  accommodation: {
    lat?: number | null;
    lng?: number | null;
    address?: string | null;
    name?: string | null;
    placeId?: string | null;
  } | null,
  mode: LocalMode | null,
): string | null {
  if (!accommodation) return null;
  const { name, ...rest } = accommodation;
  return directionsFromHereUrl({ ...rest, label: name }, mode)?.google ?? null;
}
