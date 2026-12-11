export type RequestKind =
  | "document"
  | "route-tree-prefetch"
  | "head-prefetch"
  | "loading-boundary-prefetch"
  | "full-prefetch"
  | "action"
  | "route-handler"
  | "asset"
  | "other";

export type Classified = { kind: RequestKind; route: string };

const ASSET_RESOURCE_TYPES = new Set(["script", "stylesheet", "image", "font", "media", "manifest", "texttrack"]);
const STATIC_FILE = /\.(?:js|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|json|txt|webmanifest)$/i;
const TRIP_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RESERVED_TRIP_SEGMENTS = new Set(["new"]);

function normaliseRoute(rawUrl: string): string {
  const url = new URL(rawUrl);
  url.searchParams.delete("_rsc");
  const segments = url.pathname.split("/");
  if (segments[1] === "trips" && segments[2] && !RESERVED_TRIP_SEGMENTS.has(segments[2])) segments[2] = ":trip";
  for (let i = 0; i < segments.length - 1; i++) {
    if (segments[i] === "day" && TRIP_DATE.test(segments[i + 1])) segments[i + 1] = ":date";
  }
  const query = url.searchParams.toString();
  return segments.join("/") + (query ? `?${query}` : "");
}

export function classify(req: { method: string; url: string; headers: Record<string, string>; resourceType: string }): Classified {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(req.headers)) headers[name.toLowerCase()] = value;
  const route = normaliseRoute(req.url);
  const pathname = new URL(req.url).pathname;
  const get = req.method === "GET";

  if (headers["next-action"] !== undefined) return { kind: "action", route };
  const segment = headers["next-router-segment-prefetch"];
  if (segment === "/_tree") return { kind: "route-tree-prefetch", route };
  const metadataOnly = decodeURIComponent(headers["next-router-state-tree"] ?? "").includes("metadata-only");
  if (headers["next-router-prefetch"] !== undefined || segment !== undefined || metadataOnly) {
    return { kind: metadataOnly || segment === "/_head" ? "head-prefetch" : "loading-boundary-prefetch", route };
  }
  if (get && headers["rsc"] === "1") return { kind: "full-prefetch", route };
  if (pathname.startsWith("/api/")) return { kind: "route-handler", route };
  if (pathname.startsWith("/_next/") || ASSET_RESOURCE_TYPES.has(req.resourceType) || STATIC_FILE.test(pathname)) return { kind: "asset", route };
  if (req.resourceType === "document") return { kind: "document", route };
  return { kind: "other", route };
}

export function summarise(reqs: Classified[]): { kind: RequestKind; route: string; count: number }[] {
  const counts = new Map<string, { kind: RequestKind; route: string; count: number }>();
  for (const { kind, route } of reqs) {
    const key = `${kind}\u0000${route}`;
    const row = counts.get(key);
    if (row) row.count++;
    else counts.set(key, { kind, route, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind) || a.route.localeCompare(b.route));
}
