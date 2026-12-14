import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { Prisma, Stop } from "@prisma/client";
import type { db } from "@/lib/db";

const { recordActivityMock } = vi.hoisted(() => ({
  recordActivityMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/activity-record", () => ({ recordActivity: recordActivityMock }));

import { auditedUpdate, recordPlanActivity, recordUpdate, type AuditedDelegate } from "./activity-guard";

afterEach(() => {
  vi.clearAllMocks();
});

const INPUT = {
  tripId: "trip-1",
  verb: "CREATED" as const,
  entityType: "STOP" as const,
  entityId: "stop-1",
  entityLabel: "London",
};

describe("recordPlanActivity", () => {
  it("records the activity", async () => {
    await recordPlanActivity(INPUT);
    expect(recordActivityMock).toHaveBeenCalledOnce();
    expect(recordActivityMock).toHaveBeenCalledWith(INPUT);
  });
});

type NotedRow = { id: string; tripId: string; name: string; notes: string | null };

describe("auditedUpdate", () => {
  it("auditedUpdate reads, updates and records the diff on the real plan", async () => {
    const delegate = {
      findUnique: vi.fn().mockResolvedValue({ id: "s1", tripId: "t1", name: "Rome", notes: null }),
      update: vi.fn().mockResolvedValue({ id: "s1", tripId: "t1", name: "Rome", notes: "Pasta" }),
    };
    const { before, after } = await auditedUpdate<NotedRow, { notes: string }>("STOP", delegate, "s1", { notes: "Pasta" });
    expect(delegate.update).toHaveBeenCalledWith({ where: { id: "s1" }, data: { notes: "Pasta" } });
    expect(before?.notes).toBeNull();
    expect(after.notes).toBe("Pasta");
    expect(recordActivityMock).toHaveBeenCalledWith(expect.objectContaining({
      tripId: "t1", verb: "UPDATED", entityType: "STOP", entityId: "s1", entityLabel: "Rome",
    }));
  });

  it("auditedUpdate records the field diff", async () => {
    const delegate = {
      findUnique: vi.fn().mockResolvedValue({ id: "s1", tripId: "t1", name: "Rome", country: null }),
      update: vi.fn().mockResolvedValue({ id: "s1", tripId: "t1", name: "Rome", country: "Italy" }),
    };
    await auditedUpdate("STOP", delegate, "s1", { country: "Italy" });
    expect(recordActivityMock).toHaveBeenCalledWith(expect.objectContaining({
      changes: [expect.objectContaining({ field: "country" })],
    }));
  });

  it("a failed update records nothing", async () => {
    const delegate = { findUnique: vi.fn().mockResolvedValue({ id: "s1", tripId: "t1", name: "Rome" }), update: vi.fn().mockRejectedValue(new Error("P2025")) };
    await expect(auditedUpdate("STOP", delegate, "s1", {})).rejects.toThrow("P2025");
    expect(recordActivityMock).not.toHaveBeenCalled();
  });

  it("db delegates fit AuditedDelegate", () => {
    expectTypeOf<typeof db.stop>().toMatchTypeOf<AuditedDelegate<Stop, Prisma.StopUpdateInput>>();
  });

  it("auditedUpdate with a held before row writes and diffs without reading again", async () => {
    const delegate = {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({ id: "a1", tripId: "t1", name: "Hilton", address: "1 High St" }),
    };
    const before = { id: "a1", tripId: "t1", name: "Hilton", address: null };
    await auditedUpdate("ACCOMMODATION", delegate, "a1", { address: "1 High St" }, { before });
    expect(delegate.findUnique).not.toHaveBeenCalled();
    expect(recordActivityMock).toHaveBeenCalledWith(expect.objectContaining({
      entityType: "ACCOMMODATION", entityId: "a1", changes: [expect.objectContaining({ field: "address" })],
    }));
  });
});

describe("recordUpdate", () => {
  it("stamps a given Surprise root, and leaves it to be resolved when none is given", async () => {
    await recordUpdate("REMINDER", { tripId: "t1", entityId: "r1", before: { title: "A" }, after: { title: "A" }, surpriseOf: { type: "ITEM", id: "i1" } });
    expect(recordActivityMock.mock.calls[0][0].surpriseOf).toEqual({ type: "ITEM", id: "i1" });
    await recordUpdate("REMINDER", { tripId: "t1", entityId: "r1", before: { title: "A" }, after: { title: "A" }, surpriseOf: null });
    expect(recordActivityMock.mock.calls[1][0]).not.toHaveProperty("surpriseOf");
  });

  it("recordUpdate records the diff of a built after", async () => {
    await recordUpdate("CHAPTER", { tripId: "t1", entityId: "c1", before: { name: "North" }, after: { name: "North", startDate: "2026-11-02" } });
    expect(recordActivityMock).toHaveBeenCalledWith(expect.objectContaining({
      entityType: "CHAPTER", entityLabel: "North", verb: "UPDATED", entityId: "c1",
      changes: [expect.objectContaining({ field: "startDate" })],
    }));
  });
});
