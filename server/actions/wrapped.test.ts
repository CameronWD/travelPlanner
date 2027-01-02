import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

const { access, journalWindow, updateMany, revalidateTrip, row } = vi.hoisted(() => ({
  access: vi.fn(),
  journalWindow: vi.fn(),
  updateMany: vi.fn(),
  revalidateTrip: vi.fn(),
  row: { wrappedAt: null as Date | null },
}));

vi.mock("@/lib/guards", () => ({ requireTripAccess: access }));
vi.mock("@/lib/journal-window-loader", () => ({ loadJournalWindow: journalWindow }));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip }));
vi.mock("@/lib/db", () => ({ db: { trip: { updateMany } } }));

import { wrapTrip } from "./wrapped";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date("2026-12-26T09:00:00Z") });
  row.wrappedAt = null;
  access.mockResolvedValue({ user: { id: "sam" } });
  journalWindow.mockResolvedValue({ startDate: "2026-12-01", endDate: "2026-12-25", today: "2026-12-26" });
  updateMany.mockImplementation(async ({ where, data }: { where: { wrappedAt?: null }; data: { wrappedAt: Date } }) => {
    if (where.wrappedAt === null && row.wrappedAt !== null) return { count: 0 };
    row.wrappedAt = data.wrappedAt;
    return { count: 1 };
  });
  return () => vi.useRealTimers();
});

describe("wrapTrip", () => {
  it("refuses someone who is not a Traveller of the Trip", async () => {
    access.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(wrapTrip("t1")).rejects.toThrow("NOT_FOUND");
    expect(journalWindow).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ["on its last day", { startDate: "2026-12-01", endDate: "2026-12-25", today: "2026-12-25" }],
    ["with no dates", { startDate: null, endDate: null, today: "2026-12-26" }],
  ])("refuses a Trip %s", async (_, window) => {
    journalWindow.mockResolvedValue(window);
    expect(await wrapTrip("t1")).toEqual({ success: false, errors: { _: ["You can wrap the Trip once it’s over."] } });
    expect(updateMany).not.toHaveBeenCalled();
    expect(revalidateTrip).not.toHaveBeenCalled();
  });

  it("wraps a Past Trip", async () => {
    expect(await wrapTrip("t1")).toEqual({ success: true });
    expectAccessCheckedBeforeWrite(access, updateMany);
    expect(updateMany.mock.calls[0][0].where).toEqual({ id: "t1", wrappedAt: null });
    expect(row.wrappedAt).toEqual(new Date("2026-12-26T09:00:00Z"));
    expect(revalidateTrip).toHaveBeenCalledWith("t1", "trip");
  });

  it("keeps the first time when wrapped again", async () => {
    await wrapTrip("t1");
    vi.setSystemTime(new Date("2026-12-28T09:00:00Z"));
    expect(await wrapTrip("t1")).toEqual({ success: true });
    expect(row.wrappedAt).toEqual(new Date("2026-12-26T09:00:00Z"));
  });
});
