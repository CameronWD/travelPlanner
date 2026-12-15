import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";

const {
  requireTripAccessMock,
  revalidateTripMock,
  shareFindManyMock,
  shareFindFirstMock,
  shareCreateMock,
  shareUpdateManyMock,
  shareDeleteManyMock,
  readShareLinkVisitsMock,
} = vi.hoisted(() => ({
  requireTripAccessMock: vi.fn().mockResolvedValue({
    user: { id: "user-1" },
    membership: { role: "owner" },
  }),
  revalidateTripMock: vi.fn(),
  shareFindManyMock: vi.fn(),
  shareFindFirstMock: vi.fn(),
  shareCreateMock: vi.fn(),
  shareUpdateManyMock: vi.fn(),
  shareDeleteManyMock: vi.fn(),
  readShareLinkVisitsMock: vi.fn(),
}));

vi.mock("@/lib/guards", () => ({ requireTripAccess: requireTripAccessMock }));
vi.mock("@/lib/share-visits/summary", () => ({ readShareLinkVisits: readShareLinkVisitsMock }));
vi.mock("@/lib/revalidate", () => ({ revalidateTrip: revalidateTripMock }));
vi.mock("@/lib/db", () => ({
  db: {
    shareLink: {
      findMany: shareFindManyMock,
      findFirst: shareFindFirstMock,
      create: shareCreateMock,
      updateMany: shareUpdateManyMock,
      deleteMany: shareDeleteManyMock,
    },
  },
}));

import {
  listShareLinks,
  createShareLink,
  updateShareLink,
  rotateShareLink,
  revokeShareLink,
} from "./share";

const TRIP_ID = "trip-abc";
const LINK_ID = "link-1";

const row = (over: Partial<Record<string, unknown>> = {}) => ({
  id: LINK_ID,
  token: "tok-1",
  label: "Mum & Dad",
  includeAccommodation: true,
  includeTransport: true,
  includeDailyPlans: true,
  includeJournal: false,
  showTravellers: false,
  includeContacts: false,
  createdAt: new Date("2026-09-20T00:00:00Z"),
  ...over,
});

const VISITS = { opens: 41, visitors: 6, lastOpenedAt: "2026-12-14T09:00:00.000Z" };

beforeEach(() => {
  readShareLinkVisitsMock.mockImplementation(async (ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, VISITS])),
  );
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("listShareLinks", () => {
  it("is access-checked and returns views ordered oldest-first", async () => {
    shareFindManyMock.mockResolvedValue([row()]);
    const links = await listShareLinks(TRIP_ID);
    expect(requireTripAccessMock).toHaveBeenCalledWith(TRIP_ID);
    expect(shareFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tripId: TRIP_ID },
        orderBy: { createdAt: "asc" },
      }),
    );
    expect(links).toEqual([
      expect.objectContaining({
        id: LINK_ID,
        label: "Mum & Dad",
        createdAt: "2026-09-20T00:00:00.000Z",
        visits: VISITS,
      }),
    ]);
    expect(readShareLinkVisitsMock).toHaveBeenCalledWith([LINK_ID]);
  });
});

describe("visits on a link view", () => {
  it("a new link has none", async () => {
    shareCreateMock.mockResolvedValue(row());
    const result = await createShareLink(TRIP_ID, { label: "Mum & Dad" });
    expect(result.success && result.link.visits).toEqual({ opens: 0, visitors: 0, lastOpenedAt: null });
    expect(readShareLinkVisitsMock).not.toHaveBeenCalled();
  });

  it("an updated link carries its visits, with or without changes", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row());
    const renamed = await updateShareLink(TRIP_ID, LINK_ID, { label: "Nana" });
    const untouched = await updateShareLink(TRIP_ID, LINK_ID, {});
    expect(renamed.success && renamed.link.visits).toEqual(VISITS);
    expect(untouched.success && untouched.link.visits).toEqual(VISITS);
  });

  it("a rotated link carries its visits", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row());
    const result = await rotateShareLink(TRIP_ID, LINK_ID);
    expect(result.success && result.link.visits).toEqual(VISITS);
  });
});

describe("createShareLink", () => {
  it("is access-checked before the write", async () => {
    shareCreateMock.mockResolvedValue(row());
    await createShareLink(TRIP_ID, { label: "Mum & Dad" });
    expectAccessCheckedBeforeWrite(requireTripAccessMock, shareCreateMock);
  });

  it("rejects a blank label without touching the database", async () => {
    const result = await createShareLink(TRIP_ID, { label: "   " });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.label).toBeDefined();
    expect(shareCreateMock).not.toHaveBeenCalled();
  });

  it("rejects a label over 60 characters", async () => {
    const result = await createShareLink(TRIP_ID, { label: "x".repeat(61) });
    expect(result.success).toBe(false);
    expect(shareCreateMock).not.toHaveBeenCalled();
  });

  it("defaults every dial on and trims the label — except Journal, which defaults off", async () => {
    shareCreateMock.mockResolvedValue(row());
    await createShareLink(TRIP_ID, { label: "  Mum & Dad  " });
    expect(shareCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tripId: TRIP_ID,
          label: "Mum & Dad",
          includeAccommodation: true,
          includeTransport: true,
          includeDailyPlans: true,
          includeJournal: false,
          token: expect.stringMatching(/^[23456789abcdefghjkmnpqrstuvwxyz]{12}$/),
        }),
      }),
    );
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });

  it("honours explicit false dials", async () => {
    shareCreateMock.mockResolvedValue(row({ includeDailyPlans: false }));
    await createShareLink(TRIP_ID, { label: "Group chat", includeDailyPlans: false });
    expect(shareCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ includeDailyPlans: false }),
      }),
    );
  });

  it("honours an explicit includeJournal: true", async () => {
    shareCreateMock.mockResolvedValue(row({ includeJournal: true }));
    await createShareLink(TRIP_ID, { label: "Mum & Dad", includeJournal: true });
    expect(shareCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ includeJournal: true }),
      }),
    );
  });

  it("creates a link with showTravellers off unless asked (ADR 0051 amendment 2026-09-30)", async () => {
    shareCreateMock.mockResolvedValue(row());
    await createShareLink(TRIP_ID, { label: "Group chat" });
    expect(shareCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ showTravellers: false }) }),
    );
  });

  it("creates a link with includeContacts off unless asked (spec 2026-10-02 §E)", async () => {
    shareCreateMock.mockResolvedValue(row());
    await createShareLink(TRIP_ID, { label: "Group chat" });
    expect(shareCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ includeContacts: false }) }),
    );
  });

  it("honours an explicit includeContacts: true on create and update, and the view carries it", async () => {
    shareCreateMock.mockResolvedValue(row({ includeContacts: true }));
    await createShareLink(TRIP_ID, { label: "Mum & Dad", includeContacts: true });
    expect(shareCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ includeContacts: true }) }),
    );
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row({ includeContacts: true }));
    const result = await updateShareLink(TRIP_ID, LINK_ID, { includeContacts: true });
    expect(shareUpdateManyMock).toHaveBeenCalledWith(expect.objectContaining({ data: { includeContacts: true } }));
    expect(result.success && result.link.includeContacts).toBe(true);
  });

  it("honours an explicit showTravellers: true on create and update", async () => {
    shareCreateMock.mockResolvedValue(row({ showTravellers: true }));
    await createShareLink(TRIP_ID, { label: "Mum & Dad", showTravellers: true });
    expect(shareCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ showTravellers: true }) }),
    );
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row({ showTravellers: true }));
    const result = await updateShareLink(TRIP_ID, LINK_ID, { showTravellers: true });
    expect(shareUpdateManyMock).toHaveBeenCalledWith(expect.objectContaining({ data: { showTravellers: true } }));
    expect(result.success && result.link.showTravellers).toBe(true);
  });
});

describe("updateShareLink", () => {
  it("scopes the write to id AND tripId — a linkId from another trip is unreachable", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row({ label: "Nana" }));
    await updateShareLink(TRIP_ID, LINK_ID, { label: "Nana" });
    expect(shareUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: LINK_ID, tripId: TRIP_ID } }),
    );
  });

  it("fails with a form error when no row matches", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 0 });
    const result = await updateShareLink(TRIP_ID, LINK_ID, { label: "Nana" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.form).toBeDefined();
  });

  it("rejects a blank label without writing", async () => {
    const result = await updateShareLink(TRIP_ID, LINK_ID, { label: " " });
    expect(result.success).toBe(false);
    expect(shareUpdateManyMock).not.toHaveBeenCalled();
  });

  it("updates dials without requiring a label", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row({ includeTransport: false }));
    const result = await updateShareLink(TRIP_ID, LINK_ID, { includeTransport: false });
    expect(shareUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { includeTransport: false } }),
    );
    expect(result.success).toBe(true);
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });

  it("turns the Journal dial on for an existing link", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row({ includeJournal: true }));
    const result = await updateShareLink(TRIP_ID, LINK_ID, { includeJournal: true });
    expect(shareUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { includeJournal: true } }),
    );
    expect(result.success).toBe(true);
    if (result.success) expect(result.link.includeJournal).toBe(true);
  });

  it("skips the write and returns the current row when input is empty", async () => {
    shareFindFirstMock.mockResolvedValue(row());
    const result = await updateShareLink(TRIP_ID, LINK_ID, {});
    expect(shareUpdateManyMock).not.toHaveBeenCalled();
    expect(shareFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: LINK_ID, tripId: TRIP_ID } }),
    );
    expect(result.success).toBe(true);
    if (result.success) expect(result.link.id).toBe(LINK_ID);
  });

  it("fails with a form error for an empty input when the row is gone", async () => {
    shareFindFirstMock.mockResolvedValue(null);
    const result = await updateShareLink(TRIP_ID, LINK_ID, {});
    expect(shareUpdateManyMock).not.toHaveBeenCalled();
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.form).toBeDefined();
  });
});

describe("rotateShareLink", () => {
  it("writes a fresh token scoped to id AND tripId", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 1 });
    shareFindFirstMock.mockResolvedValue(row({ token: "tok-2" }));
    const result = await rotateShareLink(TRIP_ID, LINK_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, shareUpdateManyMock);
    expect(shareUpdateManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: LINK_ID, tripId: TRIP_ID },
        data: { token: expect.stringMatching(/^[23456789abcdefghjkmnpqrstuvwxyz]{12}$/) },
      }),
    );
    expect(result.success).toBe(true);
    if (result.success) expect(result.link.token).toBe("tok-2");
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });

  it("fails with a form error when the link is gone", async () => {
    shareUpdateManyMock.mockResolvedValue({ count: 0 });
    const result = await rotateShareLink(TRIP_ID, LINK_ID);
    expect(result.success).toBe(false);
  });
});

describe("revokeShareLink", () => {
  it("deletes scoped to id AND tripId, and is a no-op-safe ok() when already gone", async () => {
    shareDeleteManyMock.mockResolvedValue({ count: 0 });
    const result = await revokeShareLink(TRIP_ID, LINK_ID);
    expectAccessCheckedBeforeWrite(requireTripAccessMock, shareDeleteManyMock);
    expect(shareDeleteManyMock).toHaveBeenCalledWith({
      where: { id: LINK_ID, tripId: TRIP_ID },
    });
    expect(result.success).toBe(true);
    expect(revalidateTripMock).toHaveBeenCalledWith(TRIP_ID, "trip");
  });
});
