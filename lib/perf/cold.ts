type Mark = { name: string; ms: number; cpu: number };

let marks: Mark[] = [];
let taken = false;

export function coldOn(): boolean {
  return (
    (process.env.PERF_COLD === "1" || process.env.VERCEL_ENV === "preview") &&
    process.env.VERCEL_ENV !== "production"
  );
}

export function markCold(name: string): void {
  if (!coldOn()) return;
  const usage = process.cpuUsage();
  const mark = { name, ms: process.uptime() * 1000, cpu: (usage.user + usage.system) / 1000 };
  marks.push(mark);
  if (process.env.PERF_COLD === "1") console.log(`[cold] ${name} ${mark.ms} ${mark.cpu}`);
}

export function takeColdTiming(): string | null {
  if (!coldOn() || taken) return null;
  taken = true;
  return marks
    .map((m) => `${m.name};dur=${m.ms.toFixed(1)};desc="cpu ${m.cpu.toFixed(1)}"`)
    .join(", ");
}

export function withColdTiming<A extends unknown[]>(
  handler: (...a: A) => Promise<Response>,
): (...a: A) => Promise<Response> {
  if (!coldOn()) return handler;
  return async (...a: A) => {
    markCold("handler-start");
    const res = await handler(...a);
    markCold("handler-end");
    const timing = takeColdTiming();
    if (timing === null) return res;
    const headers = new Headers(res.headers);
    headers.set("Server-Timing", timing);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}

export function resetColdForTests(): void {
  marks = [];
  taken = false;
}
