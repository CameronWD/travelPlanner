import path from "node:path";
import exempt from "./design-exempt.json";

export const DESIGN_EXEMPT: readonly string[] = exempt;

export function isDesignExempt(file: string): boolean {
  const rel = (path.isAbsolute(file) ? path.relative(process.cwd(), file) : path.normalize(file)).split(path.sep).join("/");
  return DESIGN_EXEMPT.some((glob) => path.posix.matchesGlob(rel, glob));
}
