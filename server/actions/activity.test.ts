import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

/**
 * Tests for activity server actions.
 * Mocks: lib/db, lib/guards
 */

const {
  requireUserMock,
  tripMemberUpdateManyMock,
  reportErrorMock,
} = vi.hoisted(() => ({
  reportErrorMock: vi.fn(),
  requireUserMock: vi.fn().mockResolvedValue({ id: "user-1", name: "Test User", image: null }),
  tripMemberUpdateManyMock: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({
  requireUser: requireUserMock,
}));

vi.mock("@/lib/db", () => ({
  db: {
    tripMember: {
      updateMany: tripMemberUpdateManyMock,
    },
  },
}));

vi.mock("@/lib/error-sink", () => ({ reportError: reportErrorMock }));

import { markAllRead } from "./activity";

const TRIP_ID = "trip-1";
const USER_ID = "user-1";

beforeEach(() => {
  requireUserMock.mockResolvedValue({ id: USER_ID, name: "Test User", image: null });
  tripMemberUpdateManyMock.mockResolvedValue({ count: 1 });
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// markAllRead
// ---------------------------------------------------------------------------

describe("markAllRead", () => {
  it("calls db.tripMember.updateMany scoped to tripId and userId", async () => {
    await markAllRead(TRIP_ID);
    expect(tripMemberUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tripId: TRIP_ID, userId: USER_ID },
      }),
    );
  });

  it("sets lastReadActivityAt to a Date", async () => {
    await markAllRead(TRIP_ID);
    expect(tripMemberUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastReadActivityAt: expect.any(Date),
        }),
      }),
    );
  });

  it("returns the readAt it wrote as an ISO string", async () => {
    const result = await markAllRead(TRIP_ID);
    const written = tripMemberUpdateManyMock.mock.calls[0][0].data.lastReadActivityAt as Date;
    expect(result).toEqual({ success: true, readAt: written.toISOString() });
  });

  it("is access-checked before the write", async () => {
    // markAllRead's guard is requireUser (not requireTripAccess) — it scopes
    // the update by tripId + the caller's own userId rather than checking
    // trip membership, so requireUser is the guard whose ordering matters here.
    await markAllRead(TRIP_ID);

    expect(requireUserMock).toHaveBeenCalled();
    expectAccessCheckedBeforeWrite(requireUserMock, tripMemberUpdateManyMock);
  });

  it("reports a failed write and returns a refusal", async () => {
    const boom = new Error("db down");
    tripMemberUpdateManyMock.mockRejectedValueOnce(boom);
    const result = await markAllRead(TRIP_ID);
    expect(result.success).toBe(false);
    expect(reportErrorMock).toHaveBeenCalledWith(boom, expect.objectContaining({ route: "server/actions/activity.ts#markAllRead" }));
  });
});
