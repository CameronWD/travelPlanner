import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordQuery, takeQueryLog } from "@/lib/perf/query-log";
import { GET } from "./route";

beforeEach(() => {
  takeQueryLog();
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/dev/perf", () => {
  it("answers 404 when the harness is off", async () => {
    vi.stubEnv("PERF_HARNESS", "");
    expect((await GET()).status).toBe(404);
  });

  it("answers 404 in production even with PERF_HARNESS=1", async () => {
    vi.stubEnv("PERF_HARNESS", "1");
    vi.stubEnv("NODE_ENV", "production");
    expect((await GET()).status).toBe(404);
  });

  it("hands over the recorded entries once, uncached", async () => {
    vi.stubEnv("PERF_HARNESS", "1");
    vi.stubEnv("NODE_ENV", "development");
    recordQuery({ model: "Trip", operation: "findMany", key: "k", ms: 2 });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ entries: [{ model: "Trip", operation: "findMany", key: "k", ms: 2 }] });

    expect(await (await GET()).json()).toEqual({ entries: [] });
  });
});
