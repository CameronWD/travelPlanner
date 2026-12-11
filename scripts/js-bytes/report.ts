export type RouteBytes = { route: string; bytes: number; chunks: number };
export type Summary = { routes: RouteBytes[]; shellBytes: number };

type RouteStats = { route: string; firstLoadUncompressedJsBytes: number; firstLoadChunkPaths: string[] };

function isRouteStats(value: unknown): value is RouteStats {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.route === "string" &&
    typeof r.firstLoadUncompressedJsBytes === "number" &&
    Array.isArray(r.firstLoadChunkPaths) &&
    r.firstLoadChunkPaths.every((p) => typeof p === "string")
  );
}

export function summarise(stats: unknown, routes: string[], chunkBytes: (path: string) => number): Summary {
  if (!Array.isArray(stats)) throw new Error("route-bundle-stats.json is not a list of routes");
  const byRoute = new Map<string, RouteStats>();
  for (const entry of stats) if (isRouteStats(entry)) byRoute.set(entry.route, entry);

  const found = routes.map((route) => {
    const entry = byRoute.get(route);
    if (!entry) throw new Error(`Route ${route} is missing from the stats, or has an unexpected shape`);
    return entry;
  });

  const signedIn = found.filter((r) => !r.route.startsWith("/share"));
  const common = signedIn.length
    ? signedIn.map((r) => new Set(r.firstLoadChunkPaths)).reduce((a, b) => new Set([...a].filter((p) => b.has(p))))
    : new Set<string>();

  return {
    routes: found.map((r) => ({ route: r.route, bytes: r.firstLoadUncompressedJsBytes, chunks: r.firstLoadChunkPaths.length })),
    shellBytes: [...common].reduce((sum, p) => sum + chunkBytes(p), 0),
  };
}

export function compare(
  before: { route: string; bytes: number }[],
  after: { route: string; bytes: number }[],
): { route: string; before: number | null; after: number; grew: boolean }[] {
  const prior = new Map(before.map((r) => [r.route, r.bytes]));
  return after.map((a) => {
    const b = prior.get(a.route);
    return b === undefined
      ? { route: a.route, before: null, after: a.bytes, grew: false }
      : { route: a.route, before: b, after: a.bytes, grew: a.bytes > b * 1.01 };
  });
}

export const kb = (bytes: number): string => `${Math.round(bytes / 1024).toLocaleString("en-US")} KB`;
