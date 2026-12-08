import path from "node:path";

export const DESIGN_EXEMPT: readonly string[] = [
  "app/landing/sample-cards.tsx",
  "components/trips/polaroid.tsx",
  "components/trips/cover-stamp.tsx",
  "components/weather/**",
];

export function isDesignExempt(file: string): boolean {
  const rel = (path.isAbsolute(file) ? path.relative(process.cwd(), file) : path.normalize(file)).split(path.sep).join("/");
  return DESIGN_EXEMPT.some((glob) => path.posix.matchesGlob(rel, glob));
}
