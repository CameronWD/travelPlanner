import { describe, it, expect, vi, beforeEach } from "vitest";

const { stopFindMany } = vi.hoisted(() => ({ stopFindMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { stop: { findMany: stopFindMany } } }));

import { readSketchingPlan } from "./sketch-reads";

beforeEach(() => {
  vi.clearAllMocks();
  stopFindMany.mockResolvedValue([{ id: "s1", name: "Rome", country: "Italy", nights: 3, arriveDate: null }]);
});

describe("readSketchingPlan (the Sketching Home's Route card)", () => {
  it("orders rough Stops by sortOrder alone", async () => {
    await readSketchingPlan("trip-1");
    expect(stopFindMany).toHaveBeenCalledWith({
      where: { tripId: "trip-1" },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, country: true, nights: true, arriveDate: true },
    });
  });

  it("returns the stop rows", async () => {
    expect(await readSketchingPlan("trip-1")).toEqual({
      stops: [{ id: "s1", name: "Rome", country: "Italy", nights: 3, arriveDate: null }],
    });
  });
});
