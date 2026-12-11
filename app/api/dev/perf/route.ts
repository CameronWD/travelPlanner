import { perfHarnessOn, takeQueryLog } from "@/lib/perf/query-log";

export async function GET(): Promise<Response> {
  if (!perfHarnessOn()) return new Response(null, { status: 404 });
  return Response.json({ entries: takeQueryLog() }, { headers: { "Cache-Control": "no-store" } });
}
