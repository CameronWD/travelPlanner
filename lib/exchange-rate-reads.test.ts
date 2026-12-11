import { afterEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn(async () => [{ base: "EUR", quote: "AUD", rate: 1.6 }]));
vi.mock("@/lib/db", () => ({ db: { exchangeRate: { findMany } } }));
vi.mock("react", async (orig) => {
  const { requestCache } = await import("@/test/helpers/request-cache");
  return { ...(await orig<typeof import("react")>()), cache: requestCache.cache };
});

import { requestCache } from "@/test/helpers/request-cache";
import { readExchangeRates } from "./exchange-rate-reads";

afterEach(() => requestCache.reset());

describe("readExchangeRates", () => {
  it("reads a Trip's rates once per request, however many loaders ask", async () => {
    const [a, b] = await Promise.all([readExchangeRates("trip-1"), readExchangeRates("trip-1")]);
    expect(a).toBe(b);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({ where: { tripId: "trip-1" }, select: { base: true, quote: true, rate: true } });
  });
});
