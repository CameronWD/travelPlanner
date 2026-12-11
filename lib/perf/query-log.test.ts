import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { perfHarnessOn, recordQuery, takeQueryLog, withQueryLog, type QueryEntry } from "./query-log";

const entry = (n: number): QueryEntry => ({ model: "Trip", operation: "findMany", key: `k${n}`, ms: n });

type Handler = (p: { model?: string; operation: string; args: unknown; query: (a: unknown) => Promise<unknown> }) => Promise<unknown>;

function fakeClient() {
  const captured: { handler?: Handler } = {};
  const client = {
    $extends: vi.fn((ext: { query: { $allOperations: Handler } }) => {
      captured.handler = ext.query.$allOperations;
      return { extended: true };
    }),
  };
  return { client, captured };
}

beforeEach(() => {
  takeQueryLog();
});
afterEach(() => vi.unstubAllEnvs());

describe("perfHarnessOn", () => {
  it("is on only for PERF_HARNESS=1 outside production", () => {
    expect(perfHarnessOn({ PERF_HARNESS: "1", NODE_ENV: "development" })).toBe(true);
    expect(perfHarnessOn({ PERF_HARNESS: "1", NODE_ENV: "production" })).toBe(false);
    expect(perfHarnessOn({ NODE_ENV: "development" })).toBe(false);
  });
});

describe("the query log", () => {
  it("returns entries in order and clears on take", () => {
    recordQuery(entry(1));
    recordQuery(entry(2));
    recordQuery(entry(3));
    expect(takeQueryLog().map((e) => e.key)).toEqual(["k1", "k2", "k3"]);
    expect(takeQueryLog()).toEqual([]);
  });

  it("keeps the newest 5,000 and drops the oldest", () => {
    for (let i = 0; i <= 5000; i++) recordQuery(entry(i));
    const log = takeQueryLog();
    expect(log).toHaveLength(5000);
    expect(log[0].key).toBe("k1");
    expect(log.at(-1)!.key).toBe("k5000");
  });
});

describe("withQueryLog", () => {
  it("returns the client untouched when the harness is off", () => {
    vi.stubEnv("PERF_HARNESS", "");
    const { client } = fakeClient();
    expect(withQueryLog(client)).toBe(client);
    expect(client.$extends).not.toHaveBeenCalled();
  });

  describe("with the harness on", () => {
    beforeEach(() => {
      vi.stubEnv("PERF_HARNESS", "1");
      vi.stubEnv("NODE_ENV", "development");
    });

    it("records each operation and passes the result through", async () => {
      const { client, captured } = fakeClient();
      withQueryLog(client);
      const query = vi.fn(async () => ({ id: "t1" }));
      const result = await captured.handler!({ model: "Trip", operation: "findUnique", args: { where: { id: "t1" } }, query });
      expect(result).toEqual({ id: "t1" });
      expect(query).toHaveBeenCalledWith({ where: { id: "t1" } });
      const [logged] = takeQueryLog();
      expect(logged).toMatchObject({ model: "Trip", operation: "findUnique", key: 'Trip.findUnique:{"where":{"id":"t1"}}' });
      expect(typeof logged.ms).toBe("number");
    });

    it("records a model-less operation under $raw", async () => {
      const { client, captured } = fakeClient();
      withQueryLog(client);
      await captured.handler!({ operation: "$queryRaw", args: ["select 1"], query: async () => [] });
      const [logged] = takeQueryLog();
      expect(logged).toMatchObject({ model: null, operation: "$queryRaw", key: '$raw.$queryRaw:["select 1"]' });
    });

    it("records a failing operation and rethrows the same error", async () => {
      const { client, captured } = fakeClient();
      withQueryLog(client);
      const boom = new Error("boom");
      await expect(
        captured.handler!({ model: "Trip", operation: "findMany", args: {}, query: () => Promise.reject(boom) }),
      ).rejects.toBe(boom);
      expect(takeQueryLog()).toHaveLength(1);
    });
  });
});
