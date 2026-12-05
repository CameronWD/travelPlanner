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

describe("updateSnack", () => {
  it("lets the other Traveller edit a Snack", async () => {
    m.requireTripAccess.mockResolvedValue({ user: { id: "alex" }, membership: { role: "member" } });
    const result = await updateSnack(TRIP, "snack-1", input({ name: "Bifana" }));
    expect(m.snackFindFirst).toHaveBeenCalledWith({ where: { id: "snack-1", tripId: TRIP }, select: { id: true } });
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
    expect(m.scheduleBlobDeletion).toHaveBeenCalledWith([
      "trips/trip-1/att-1.jpg",
      "trips/trip-1/att-1-small.jpg",
      "trips/trip-1/att-2.jpg",
    ]);
    expect(m.attachmentDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ["att-1", "att-2"] } } });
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
