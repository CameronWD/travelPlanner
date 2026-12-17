export type SkeletonShape = "home" | "day" | "list";

const TRIP_PATH = /^\/trips\/([^/]+)(\/.*)?$/;

function tripPage(pathname: string): { ref: string; page: string } | null {
  const match = TRIP_PATH.exec(pathname);
  if (!match) return null;
  return { ref: match[1], page: (match[2] ?? "").replace(/\/$/, "") };
}

function isDay(page: string): boolean {
  return page === "/day" || page.startsWith("/day/");
}

export function skeletonFor(currentPathname: string, pendingPathname: string | null): SkeletonShape | null {
  if (pendingPathname == null || pendingPathname === currentPathname) return null;
  const from = tripPage(currentPathname);
  const to = tripPage(pendingPathname);
  if (!from || !to || from.ref !== to.ref || from.page === to.page) return null;
  if (isDay(to.page)) return isDay(from.page) ? null : "day";
  if (to.page === "" || to.page === "/tomorrow") return "home";
  return "list";
}
