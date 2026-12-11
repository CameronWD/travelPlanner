export type RunSample = { status: number; ms: number; entries: { key: string; ms: number }[] };
export type PageResult = {
  name: string;
  path: string;
  ok: boolean;
  note?: string;
  queries: number;
  repeated: number;
  dbMs: number;
  serverMs: number;
  unstable: boolean;
};

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function repeatedKeys(sample: RunSample): number {
  const seen = new Set<string>();
  let repeats = 0;
  for (const { key } of sample.entries) {
    if (seen.has(key)) repeats++;
    else seen.add(key);
  }
  return repeats;
}

export function summarisePage(
  name: string,
  path: string,
  samples: RunSample[],
  options: { okStatuses?: number[] } = {},
): PageResult {
  const okStatuses = options.okStatuses ?? [200];
  const bad = samples.find((s) => !okStatuses.includes(s.status));
  const byCount = [...samples].sort((a, b) => a.entries.length - b.entries.length);
  const medianSample = byCount[Math.floor(byCount.length / 2)];
  const counts = samples.map((s) => s.entries.length);
  return {
    name,
    path,
    ok: !bad && samples.length > 0,
    ...(bad ? { note: `status ${bad.status}` } : {}),
    queries: Math.round(median(counts)),
    repeated: medianSample ? repeatedKeys(medianSample) : 0,
    dbMs: Math.round(median(samples.map((s) => s.entries.reduce((sum, e) => sum + e.ms, 0)))),
    serverMs: Math.round(median(samples.map((s) => s.ms))),
    unstable: new Set(counts).size > 1,
  };
}

export function comparePages(
  before: PageResult[],
  after: PageResult[],
): { name: string; queries: [number, number]; serverMs: [number, number]; worse: boolean }[] {
  const prior = new Map(before.map((r) => [r.name, r]));
  return after.flatMap((a) => {
    const b = prior.get(a.name);
    if (!b) return [];
    return [
      {
        name: a.name,
        queries: [b.queries, a.queries] as [number, number],
        serverMs: [b.serverMs, a.serverMs] as [number, number],
        worse: !a.ok || !b.ok || a.queries > b.queries || a.serverMs > b.serverMs * 1.2,
      },
    ];
  });
}

function pad(rows: string[][]): string {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ")).join("\n");
}

export function formatTable(results: PageResult[]): string {
  const rows = [["page", "queries", "repeated", "summed op ms", "server ms", "notes"]];
  for (const r of results) {
    const notes = [r.ok ? "" : `FAILED ${r.note ?? ""}`.trim(), r.unstable ? "unstable" : ""].filter(Boolean).join(", ");
    rows.push([r.name, String(r.queries), String(r.repeated), String(r.dbMs), String(r.serverMs), notes]);
  }
  return pad(rows);
}

export function formatComparison(rows: ReturnType<typeof comparePages>): string {
  const table = [["page", "queries", "server ms", ""]];
  for (const r of rows) {
    table.push([r.name, `${r.queries[0]} -> ${r.queries[1]}`, `${r.serverMs[0]} -> ${r.serverMs[1]}`, r.worse ? "WORSE" : ""]);
  }
  return pad(table);
}
