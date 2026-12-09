import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireTripAccess: vi.fn(),
  revalidateTrip: vi.fn(),
  loadJournalWindow: vi.fn(),
  scheduleBlobDeletion: vi.fn(),
  snackCreate: vi.fn(),
  snackUpdate: vi.fn(),
  snackDelete: vi.fn(),
  snackFindFirst: vi.fn(),
  stopFindMany: vi.fn(),
  attachmentFindMany: vi.fn(),
  attachmentDeleteMany: vi.fn(),
  verdictUpsert: vi.fn(),
  verdictDeleteMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({ requireTripAccess: m.requireTripAccess }));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: m.revalidateTrip }));
vi.mock("@/lib/journal-window-loader", () => ({ loadJournalWindow: m.loadJournalWindow }));
vi.mock("@/lib/blob-retention", () => ({ scheduleBlobDeletion: m.scheduleBlobDeletion }));
vi.mock("@/lib/db", () => ({
  db: {
    snack: { create: m.snackCreate, update: m.snackUpdate, delete: m.snackDelete, findFirst: m.snackFindFirst },
    stop: { findMany: m.stopFindMany },
    attachment: { findMany: m.attachmentFindMany, deleteMany: m.attachmentDeleteMany },
    $transaction: m.transaction,
    snackVerdict: { upsert: m.verdictUpsert, deleteMany: m.verdictDeleteMany },
  },
}));

import * as snackActions from "./snacks";
import { createSnack, updateSnack, deleteSnack, saveVerdict, deleteVerdict } from "./snacks";

const TRIP = "trip-1";
const WINDOW = { startDate: "2026-07-01", endDate: "2026-07-31", today: "2026-07-10" };
const OPEN_DAY = "2026-07-10";
const FUTURE_DAY = "2026-07-11";
const input = (over: Partial<snackActions.SnackInput> = {}): snackActions.SnackInput => ({
  date: OPEN_DAY,
  name: "Pastel de nata",
  where: "Alfama",
  stopId: null,
  ...over,
});
const stop = (id: string, sortOrder: number, arriveDate: string, departDate: string) => ({
  id,
  name: id,
  arriveDate,
  departDate,
  sortOrder,
});

const tx = {
  attachment: { findMany: m.attachmentFindMany, deleteMany: m.attachmentDeleteMany },
  snack: { delete: m.snackDelete },
};

beforeEach(() => {
  m.requireTripAccess.mockResolvedValue({ user: { id: "cam" }, membership: { role: "member" } });
  m.loadJournalWindow.mockResolvedValue(WINDOW);
  m.snackCreate.mockResolvedValue({ id: "snack-1" });
  m.snackUpdate.mockResolvedValue({});
  m.snackDelete.mockResolvedValue({});
  m.snackFindFirst.mockResolvedValue({ id: "snack-1" });
  m.stopFindMany.mockResolvedValue([]);
  m.attachmentFindMany.mockResolvedValue([]);
  m.attachmentDeleteMany.mockResolvedValue({ count: 0 });
  m.scheduleBlobDeletion.mockResolvedValue(undefined);
  m.transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(tx));
  m.verdictUpsert.mockResolvedValue({});
  m.verdictDeleteMany.mockResolvedValue({ count: 1 });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("createSnack", () => {
  it("creates a Snack on a day that has arrived and returns its id", async () => {
    const result = await createSnack(TRIP, input({ name: "  Pastel de nata  " }));
    expect(m.requireTripAccess).toHaveBeenCalledWith(TRIP);
    expect(m.snackCreate).toHaveBeenCalledWith({
      data: { tripId: TRIP, date: OPEN_DAY, name: "Pastel de nata", where: "Alfama", stopId: null, addedById: "cam" },
      select: { id: true },
    });
    expect(result).toEqual({ success: true, id: "snack-1" });
  });

  it("refuses a Snack on a day still ahead", async () => {
    const result = await createSnack(TRIP, input({ date: FUTURE_DAY }));
    expect(result).toEqual({ success: false, errors: { date: ["Snacks open on the day."] } });
    expect(m.snackCreate).not.toHaveBeenCalled();
  });

  it("refuses a blank name", async () => {
    const result = await createSnack(TRIP, input({ name: "   " }));
    expect(result.success).toBe(false);
    if (!result.success) expect(Object.keys(result.errors)).toContain("name");
    expect(m.snackCreate).not.toHaveBeenCalled();
  });

  it("stores a chosen Stop only on a Changeover day it covers", async () => {
    m.stopFindMany.mockResolvedValue([stop("a", 0, "2026-07-05", OPEN_DAY), stop("b", 1, OPEN_DAY, "2026-07-15")]);
    await createSnack(TRIP, input({ stopId: "a" }));
    expect(m.snackCreate.mock.calls[0][0].data.stopId).toBe("a");
    expect(m.stopFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: TRIP, forkId: null, arriveDate: { not: null } } }),
    );

    m.snackCreate.mockClear();
    await createSnack(TRIP, input({ stopId: "elsewhere" }));
    expect(m.snackCreate.mock.calls[0][0].data.stopId).toBeNull();

    m.snackCreate.mockClear();
    m.stopFindMany.mockResolvedValue([stop("a", 0, "2026-07-05", "2026-07-15")]);
    await createSnack(TRIP, input({ stopId: "a" }));
    expect(m.snackCreate.mock.calls[0][0].data.stopId).toBeNull();
  });

  it("treats an empty stopId as no Stop", async () => {
    m.stopFindMany.mockResolvedValue([stop("a", 0, "2026-07-05", OPEN_DAY), stop("b", 1, OPEN_DAY, "2026-07-15")]);
    await createSnack(TRIP, input({ stopId: "" }));
    expect(m.snackCreate.mock.calls[0][0].data.stopId).toBeNull();
  });
});

describe("updateSnack with a stored Snack", () => {
  const STORED_DAY = "2026-07-08";

  it("keeps the stored Stop when the date is unchanged and the input carries no stopId", async () => {
    m.stopFindMany.mockResolvedValue([
      stop("hidden-stop", 0, "2026-07-01", "2026-07-20"),
      stop("other", 1, "2026-07-05", "2026-07-15"),
    ]);
    m.snackFindFirst.mockResolvedValue({ id: "snack-1", date: STORED_DAY, stopId: "hidden-stop" });
    await updateSnack(TRIP, "snack-1", { date: STORED_DAY, name: "Bifana", where: "" });
    expect(m.snackUpdate).toHaveBeenCalledWith({
      where: { id: "snack-1" },
      data: { date: STORED_DAY, name: "Bifana", where: "", stopId: "hidden-stop" },
    });
  });

  it("drops a stored Stop that no longer covers the unchanged date", async () => {
    m.stopFindMany.mockResolvedValue([stop("a", 0, "2026-07-01", "2026-07-05"), stop("b", 1, "2026-07-05", "2026-07-20")]);
    m.snackFindFirst.mockResolvedValue({ id: "snack-1", date: STORED_DAY, stopId: "gone-stop" });
    await updateSnack(TRIP, "snack-1", { date: STORED_DAY, name: "Bifana", where: "" });
    expect(m.snackUpdate.mock.calls[0][0].data.stopId).toBeNull();
  });

  it("resets the Stop when the date changes and no stopId is sent", async () => {
    m.snackFindFirst.mockResolvedValue({ id: "snack-1", date: STORED_DAY, stopId: "hidden-stop" });
    await updateSnack(TRIP, "snack-1", { date: OPEN_DAY, name: "Bifana", where: "" });
    expect(m.snackUpdate.mock.calls[0][0].data.stopId).toBeNull();
  });

  it("renames a Snack whose unchanged date is now outside the Trip", async () => {
    m.snackFindFirst.mockResolvedValue({ id: "snack-1", date: "2026-08-20", stopId: null });
    const result = await updateSnack(TRIP, "snack-1", input({ date: "2026-08-20", name: "Renamed" }));
    expect(result).toEqual({ success: true });
    expect(m.snackUpdate.mock.calls[0][0].data.name).toBe("Renamed");
  });

  it("still refuses moving it to a day that has not arrived", async () => {
    m.snackFindFirst.mockResolvedValue({ id: "snack-1", date: "2026-08-20", stopId: null });
    const result = await updateSnack(TRIP, "snack-1", input({ date: FUTURE_DAY }));
    expect(result).toEqual({ success: false, errors: { date: ["Snacks open on the day."] } });
  });
});

describe("updateSnack", () => {
  it("lets the other Traveller edit a Snack", async () => {
    m.requireTripAccess.mockResolvedValue({ user: { id: "alex" }, membership: { role: "member" } });
    const result = await updateSnack(TRIP, "snack-1", input({ name: "Bifana" }));
    expect(m.snackFindFirst).toHaveBeenCalledWith({ where: { id: "snack-1", tripId: TRIP }, select: { id: true, date: true, stopId: true } });
    expect(m.snackUpdate).toHaveBeenCalledWith({
      where: { id: "snack-1" },
      data: { date: OPEN_DAY, name: "Bifana", where: "Alfama", stopId: null },
    });
    expect(result).toEqual({ success: true });
  });

  it("refuses to touch a Snack from another Trip", async () => {
    m.snackFindFirst.mockResolvedValue(null);
    const result = await updateSnack(TRIP, "other-snack", input());
    expect(result).toEqual({ success: false, errors: { _: ["That snack is gone."] } });
    expect(m.snackUpdate).not.toHaveBeenCalled();
  });

  it("refuses moving a Snack onto a day still ahead", async () => {
    const result = await updateSnack(TRIP, "snack-1", input({ date: FUTURE_DAY }));
    expect(result).toEqual({ success: false, errors: { date: ["Snacks open on the day."] } });
    expect(m.snackUpdate).not.toHaveBeenCalled();
  });
});

describe("deleteSnack", () => {
  it("lets the other Traveller delete a Snack", async () => {
    m.requireTripAccess.mockResolvedValue({ user: { id: "alex" }, membership: { role: "member" } });
    const result = await deleteSnack(TRIP, "snack-1");
    expect(m.snackDelete).toHaveBeenCalledWith({ where: { id: "snack-1" } });
    expect(result).toEqual({ success: true });
  });

  it("refuses to touch a Snack from another Trip", async () => {
    m.snackFindFirst.mockResolvedValue(null);
    const result = await deleteSnack(TRIP, "other-snack");
    expect(result).toEqual({ success: false, errors: { _: ["That snack is gone."] } });
    expect(m.snackDelete).not.toHaveBeenCalled();
  });

  it("deletes the Snack's photo and schedules its blobs when the Snack is deleted", async () => {
    m.attachmentFindMany.mockResolvedValue([
      { id: "att-1", storageKey: "trips/trip-1/att-1.jpg", smallKey: "trips/trip-1/att-1-small.jpg" },
      { id: "att-2", storageKey: "trips/trip-1/att-2.jpg", smallKey: null },
    ]);
    await deleteSnack(TRIP, "snack-1");
    expect(m.attachmentFindMany).toHaveBeenCalledWith({
      where: { tripId: TRIP, targetType: "SNACK", targetId: "snack-1" },
      select: { id: true, storageKey: true, smallKey: true },
    });
    expect(m.scheduleBlobDeletion).toHaveBeenCalledWith(
      ["trips/trip-1/att-1.jpg", "trips/trip-1/att-1-small.jpg", "trips/trip-1/att-2.jpg"],
      tx,
    );
    expect(m.attachmentDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ["att-1", "att-2"] } } });
  });
});

describe("deleteSnack atomicity", () => {
  it("removes the photo rows and the Snack in one transaction", async () => {
    m.attachmentFindMany.mockResolvedValue([{ id: "att-1", storageKey: "k", smallKey: null }]);
    await deleteSnack(TRIP, "snack-1");
    expect(m.transaction).toHaveBeenCalledTimes(1);
    expect(m.attachmentDeleteMany).toHaveBeenCalledTimes(1);
    expect(m.snackDelete).toHaveBeenCalledTimes(1);
  });

  it("deletes nothing and reports nothing revalidated when the Snack delete fails", async () => {
    m.attachmentFindMany.mockResolvedValue([{ id: "att-1", storageKey: "k", smallKey: null }]);
    m.snackDelete.mockRejectedValue(new Error("db down"));
    let committed = false;
    m.transaction.mockImplementation(async (cb: (t: unknown) => unknown) => {
      await cb(tx);
      committed = true;
    });
    await expect(deleteSnack(TRIP, "snack-1")).rejects.toThrow("db down");
    expect(committed).toBe(false);
    expect(m.revalidateTrip).not.toHaveBeenCalled();
  });
});

describe("saveVerdict", () => {
  it("upserts the caller's own Verdict", async () => {
    await saveVerdict(TRIP, "snack-1", { score: 8, comment: "  flaky  " });
    expect(m.verdictUpsert).toHaveBeenCalledWith({
      where: { snackId_authorId: { snackId: "snack-1", authorId: "cam" } },
      create: { snackId: "snack-1", authorId: "cam", score: 8, comment: "flaky" },
      update: { score: 8, comment: "flaky" },
    });
  });

  it("upserts Didn't have it as a score of none", async () => {
    expect(await saveVerdict(TRIP, "snack-1", { score: null, comment: "" })).toEqual({ success: true });
    expect(m.verdictUpsert).toHaveBeenCalledWith({
      where: { snackId_authorId: { snackId: "snack-1", authorId: "cam" } },
      create: { snackId: "snack-1", authorId: "cam", score: null, comment: "" },
      update: { score: null, comment: "" },
    });
  });

  it("refuses a score of 0 or 11", async () => {
    for (const score of [0, 11]) {
      const result = await saveVerdict(TRIP, "snack-1", { score, comment: "" });
      expect(result.success).toBe(false);
      if (!result.success) expect(Object.keys(result.errors)).toContain("score");
    }
    expect(m.verdictUpsert).not.toHaveBeenCalled();
  });

  it("refuses a Verdict on a Snack from another Trip", async () => {
    m.snackFindFirst.mockResolvedValue(null);
    const result = await saveVerdict(TRIP, "other-snack", { score: 5, comment: "" });
    expect(result).toEqual({ success: false, errors: { _: ["That snack is gone."] } });
    expect(m.verdictUpsert).not.toHaveBeenCalled();
  });

  it("returns no Verdict data from saveVerdict", async () => {
    m.verdictUpsert.mockResolvedValue({ id: "v", score: 8, comment: "secret" });
    expect(await saveVerdict(TRIP, "snack-1", { score: 8, comment: "secret" })).toEqual({ success: true });
  });
});

describe("deleteVerdict", () => {
  it("deletes only the caller's Verdict", async () => {
    const result = await deleteVerdict(TRIP, "snack-1");
    expect(m.verdictDeleteMany).toHaveBeenCalledWith({ where: { snackId: "snack-1", authorId: "cam", snack: { tripId: TRIP } } });
    expect(result).toEqual({ success: true });
  });
});

describe("revalidation", () => {
  it("revalidates the snacks scope after each write", async () => {
    await createSnack(TRIP, input());
    await updateSnack(TRIP, "snack-1", input());
    await deleteSnack(TRIP, "snack-1");
    await saveVerdict(TRIP, "snack-1", { score: 5, comment: "" });
    await deleteVerdict(TRIP, "snack-1");
    expect(m.revalidateTrip).toHaveBeenCalledTimes(5);
    for (const call of m.revalidateTrip.mock.calls) expect(call).toEqual([TRIP, "snacks"]);
  });
});

describe("module surface", () => {
  it("exports only the five actions", () => {
    expect(Object.keys(snackActions).sort()).toEqual(
      ["createSnack", "deleteSnack", "deleteVerdict", "saveVerdict", "updateSnack"],
    );
  });
});
