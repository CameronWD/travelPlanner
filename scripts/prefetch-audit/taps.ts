export type TapRun = { from: string; to: string; urlMs: number; contentMs: number };
export type TapResult = {
  name: string;
  viewport: string;
  runs: TapRun[];
  failures: string[];
  medianUrlMs: number | null;
  medianContentMs: number | null;
};

export const DAY_HREF = /^\/trips\/[^/]+\/day\/(\d{4}-\d{2}-\d{2})$/;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function nextDateAfter(dates: string[], day: string): string | null {
  return [...new Set(dates)].filter((d) => d > day).sort()[0] ?? null;
}

export function otherDate(dates: string[], day: string): string | null {
  return nextDateAfter(dates, day) ?? [...new Set(dates)].filter((d) => d < day).sort().at(-1) ?? null;
}

export function summariseTaps(name: string, viewport: string, runs: TapRun[], failures: string[]): TapResult {
  return {
    name,
    viewport,
    runs,
    failures,
    medianUrlMs: median(runs.map((r) => r.urlMs)),
    medianContentMs: median(runs.map((r) => r.contentMs)),
  };
}

export function formatTaps(results: TapResult[]): string {
  const ms = (n: number | null) => (n === null ? "-" : `${Math.round(n)} ms`);
  const nameWidth = Math.max(8, ...results.map((r) => r.name.length));
  const lines = [`Tap timings (median of successful runs)`, `  ${"scenario".padEnd(nameWidth)}  viewport   url        content    runs`];
  for (const r of results) {
    lines.push(`  ${r.name.padEnd(nameWidth)}  ${r.viewport.padEnd(9)}  ${ms(r.medianUrlMs).padEnd(9)}  ${ms(r.medianContentMs).padEnd(9)}  ${r.runs.length}/${r.runs.length + r.failures.length}`);
  }
  return lines.join("\n");
}
