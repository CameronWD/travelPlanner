export type QueryEntry = { model: string | null; operation: string; key: string; ms: number };

const CAP = 5000;

const globalForLog = globalThis as unknown as { perfQueryLog: QueryEntry[] | undefined };

function log(): QueryEntry[] {
  return (globalForLog.perfQueryLog ??= []);
}

export function perfHarnessOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PERF_HARNESS === "1" && env.NODE_ENV !== "production";
}

export function recordQuery(entry: QueryEntry): void {
  const entries = log();
  entries.push(entry);
  if (entries.length > CAP) entries.splice(0, entries.length - CAP);
}

export function takeQueryLog(): QueryEntry[] {
  const taken = log();
  globalForLog.perfQueryLog = [];
  return taken;
}

type Extendable = {
  $extends(ext: unknown): unknown;
};

export function withQueryLog<T extends object>(client: T): T {
  if (!perfHarnessOn()) return client;
  return (client as unknown as Extendable).$extends({
    query: {
      $allModels: {
        async $allOperations({
          model,
          operation,
          args,
          query,
        }: {
          model?: string;
          operation: string;
          args: unknown;
          query: (args: unknown) => Promise<unknown>;
        }) {
          const start = performance.now();
          try {
            return await query(args);
          } finally {
            recordQuery({
              model: model ?? null,
              operation,
              key: `${model}.${operation}:${JSON.stringify(args)}`,
              ms: performance.now() - start,
            });
          }
        },
      },
    },
  }) as T;
}
