import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for push server actions.
 *
 * Mocks: lib/db, lib/guards
 */

const {
  requireUserMock,
  pushSubUpsertMock,
  pushSubDeleteManyMock,
  pushSubFindUniqueMock,
  pushSubUpdateMock,
  reportErrorMock,
} = vi.hoisted(() => ({
  requireUserMock: vi.fn().mockResolvedValue({ id: "user-1", email: "admin@example.com" }),
  pushSubUpsertMock: vi.fn(),
  pushSubDeleteManyMock: vi.fn(),
  pushSubFindUniqueMock: vi.fn(),
  pushSubUpdateMock: vi.fn(),
  reportErrorMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/guards", () => ({
  requireUser: requireUserMock,
}));

// ARCH-OBS-1: these catches report to the error sink. Mocked entirely here
// — reportError's own behaviour is lib/error-sink.test.ts's job.
vi.mock("@/lib/error-sink", () => ({ reportError: reportErrorMock }));

vi.mock("@/lib/db", () => ({
  db: {
    pushSubscription: {
      upsert: pushSubUpsertMock,
      deleteMany: pushSubDeleteManyMock,
      findUnique: pushSubFindUniqueMock,
      update: pushSubUpdateMock,
    },
  },
}));

import {
  healRotatedSubscription,
  subscribeToPush,
  unsubscribeFromPush,
} from "@/server/actions/push";

const STUB_SUB = {
  endpoint: "https://fcm.googleapis.com/fcm/send/stub",
  keys: { p256dh: "stub-p256dh", auth: "stub-auth" },
};

const ORIGINAL_ADMIN_EMAILS = process.env.ADMIN_EMAILS;

beforeEach(() => {
  process.env.ADMIN_EMAILS = "admin@example.com,a@example.com,b@example.com";
});

afterEach(() => {
  vi.clearAllMocks();
  if (ORIGINAL_ADMIN_EMAILS === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = ORIGINAL_ADMIN_EMAILS;
});

const NOT_AN_ADMIN = { id: "user-2", email: "traveller@example.com" };

// ---------------------------------------------------------------------------
// subscribeToPush
// ---------------------------------------------------------------------------

describe("subscribeToPush", () => {
  it("upserts the subscription and returns { success: true }", async () => {
    pushSubUpsertMock.mockResolvedValue({});

    const result = await subscribeToPush(STUB_SUB);

    expect(result).toEqual({ success: true });
    expect(requireUserMock).toHaveBeenCalled();
    expect(pushSubUpsertMock).toHaveBeenCalledWith({
      where: { endpoint: STUB_SUB.endpoint },
      create: {
        userId: "user-1",
        endpoint: STUB_SUB.endpoint,
        p256dh: STUB_SUB.keys.p256dh,
        auth: STUB_SUB.keys.auth,
        label: null,
        lastSeenAt: expect.any(Date),
      },
      update: {
        p256dh: STUB_SUB.keys.p256dh,
        auth: STUB_SUB.keys.auth,
        lastSeenAt: expect.any(Date),
      },
    });
  });

  it("derives the label from the user agent on create only", async () => {
    pushSubUpsertMock.mockResolvedValue({});

    await subscribeToPush({
      ...STUB_SUB,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15",
    });

    const arg = pushSubUpsertMock.mock.calls[0][0];
    expect(arg.create.label).toBe("iPhone");
    expect(arg.update).not.toHaveProperty("label");
  });

  it("returns { success: false } when db throws", async () => {
    pushSubUpsertMock.mockRejectedValue(new Error("DB error"));

    const result = await subscribeToPush(STUB_SUB);

    expect(result).toMatchObject({ success: false, errors: { _: [expect.any(String)] } });
  });

  it("requires authentication", async () => {
    pushSubUpsertMock.mockResolvedValue({});
    await subscribeToPush(STUB_SUB);
    expect(requireUserMock).toHaveBeenCalledTimes(1);
  });

  it("logs the error rather than swallowing it when the db throws", async () => {
    // CD-09: three bare `catch {` blocks meant every failure in this file was
    // invisible — the caller got a generic message and the operator got
    // nothing at all.
    const boom = new Error("connection reset");
    pushSubUpsertMock.mockRejectedValue(boom);

    const result = await subscribeToPush(STUB_SUB);

    expect(result).toEqual({ success: false, errors: { _: ["Couldn't enable push on this device. Try again."] } });
    // ARCH-OBS-1 (was: expect(errorSpy).toHaveBeenCalledWith(...))
    expect(reportErrorMock).toHaveBeenCalledWith(boom, {
      route: "server/actions/push.ts#subscribeToPush",
      source: "server",
    });
  });

  it("writes the same key material on the create and update arms", async () => {
    pushSubUpsertMock.mockResolvedValue({});

    await subscribeToPush(STUB_SUB);

    const call = pushSubUpsertMock.mock.calls[0][0];
    const core = { p256dh: "stub-p256dh", auth: "stub-auth" };
    expect(call.create).toMatchObject(core);
    expect(call.update).toMatchObject(core);
    expect(call.create).not.toHaveProperty("timezone");
    expect(call.update).not.toHaveProperty("timezone");
  });

  // ADR 0053: a PushSubscription row is never reassigned to a different
  // user. `mockResolvedValueOnce` (rather than `mockResolvedValue`) on
  // `requireUserMock` and `pushSubFindUniqueMock` here so neither leaks past
  // its own test — `clearAllMocks()` (top-level afterEach) does not clear a
  // persistent `mockResolvedValue`, which would otherwise poison the
  // `requireUserMock` default (the Admin `user-1`) the unsubscribeFromPush
  // and healRotatedSubscription describes below assume.
  it("refuses to take over a subscription owned by someone else", async () => {
    requireUserMock.mockResolvedValueOnce({ id: "u2", email: "b@example.com" });
    pushSubFindUniqueMock.mockResolvedValueOnce({
      userId: "u1",
    });

    const result = await subscribeToPush({
      endpoint: "https://push.example/abc",
      keys: { p256dh: "p", auth: "a" },
    });

    expect(result).toEqual({
      success: false,
      errors: {
        _: [
          "This device is already enabled for another account. Turn it off there, or press Enable again.",
        ],
      },
      code: "conflict",
    });
    expect(pushSubUpsertMock).not.toHaveBeenCalled();
  });

  it("a Traveller who is not an Admin cannot enable a Device", async () => {
    requireUserMock.mockResolvedValueOnce(NOT_AN_ADMIN);

    const result = await subscribeToPush(STUB_SUB);

    expect(result).toMatchObject({ success: false, code: "not-allowed" });
    expect(pushSubUpsertMock).not.toHaveBeenCalled();
    expect(pushSubFindUniqueMock).not.toHaveBeenCalled();
  });

  it("an Admin still can", async () => {
    pushSubUpsertMock.mockResolvedValue({});

    const result = await subscribeToPush(STUB_SUB);

    expect(result).toEqual({ success: true });
    expect(pushSubUpsertMock).toHaveBeenCalledTimes(1);
  });

  it("still updates a subscription the caller already owns", async () => {
    requireUserMock.mockResolvedValueOnce({ id: "u1", email: "a@example.com" });
    pushSubFindUniqueMock.mockResolvedValueOnce({ userId: "u1" });
    pushSubUpsertMock.mockResolvedValue({});

    const result = await subscribeToPush({
      endpoint: "https://push.example/abc",
      keys: { p256dh: "p", auth: "a" },
    });

    expect(result).toEqual({ success: true });
    expect(pushSubUpsertMock).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// unsubscribeFromPush
// ---------------------------------------------------------------------------

describe("unsubscribeFromPush", () => {
  it("deletes the subscription by endpoint + userId and returns { success: true }", async () => {
    pushSubDeleteManyMock.mockResolvedValue({ count: 1 });

    const result = await unsubscribeFromPush(STUB_SUB.endpoint);

    expect(result).toEqual({ success: true });
    expect(pushSubDeleteManyMock).toHaveBeenCalledWith({
      where: { endpoint: STUB_SUB.endpoint, userId: "user-1" },
    });
  });

  it("returns { success: true } even if no rows matched (already gone)", async () => {
    pushSubDeleteManyMock.mockResolvedValue({ count: 0 });

    const result = await unsubscribeFromPush(STUB_SUB.endpoint);

    expect(result).toEqual({ success: true });
  });

  it("returns { success: false } when db throws", async () => {
    pushSubDeleteManyMock.mockRejectedValue(new Error("DB error"));

    const result = await unsubscribeFromPush(STUB_SUB.endpoint);

    expect(result).toMatchObject({ success: false });
  });

  it("logs the error rather than swallowing it when the db throws", async () => {
    const boom = new Error("connection reset");
    pushSubDeleteManyMock.mockRejectedValue(boom);

    const result = await unsubscribeFromPush(STUB_SUB.endpoint);

    expect(result).toEqual({ success: false, errors: { _: ["Couldn't remove this device's push subscription. Try again."] } });
    // ARCH-OBS-1 (was: expect(errorSpy).toHaveBeenCalledWith(...))
    expect(reportErrorMock).toHaveBeenCalledWith(boom, {
      route: "server/actions/push.ts#unsubscribeFromPush",
      source: "server",
    });
  });

  it("still lets a Traveller who is not an Admin let go of a subscription", async () => {
    requireUserMock.mockResolvedValueOnce(NOT_AN_ADMIN);
    pushSubDeleteManyMock.mockResolvedValue({ count: 1 });

    const result = await unsubscribeFromPush(STUB_SUB.endpoint);

    expect(result).toEqual({ success: true });
    expect(pushSubDeleteManyMock).toHaveBeenCalledWith({
      where: { endpoint: STUB_SUB.endpoint, userId: NOT_AN_ADMIN.id },
    });
  });

  it("scopes deletion to current user (cannot delete another user's subscription)", async () => {
    pushSubDeleteManyMock.mockResolvedValue({ count: 0 });

    await unsubscribeFromPush(STUB_SUB.endpoint);

    const call = pushSubDeleteManyMock.mock.calls[0][0];
    expect(call.where.userId).toBe("user-1");
  });
});

// ---------------------------------------------------------------------------
// healRotatedSubscription
// ---------------------------------------------------------------------------

describe("healRotatedSubscription", () => {
  // `vi.clearAllMocks()` (top-level afterEach) clears call history but not a
  // persistent `mockResolvedValue`/`mockImplementation` — the same gotcha
  // documented in devices.test.ts. This function can call `findUnique` twice
  // in one invocation (old endpoint, then new endpoint), so every test resets
  // it explicitly rather than relying on the previous test's leftovers.
  beforeEach(() => {
    pushSubFindUniqueMock.mockReset();
    pushSubUpdateMock.mockReset();
    pushSubUpsertMock.mockReset();
  });

  it("updates the rotated row in place, preserving label and createdAt", async () => {
    pushSubFindUniqueMock.mockResolvedValue({
      id: "row-1",
      userId: "user-1",
      endpoint: "https://old",
      p256dh: "oldp",
      auth: "olda",
      label: "iPhone · Safari",
    });
    pushSubUpdateMock.mockResolvedValue({ id: "row-1" });

    const res = await healRotatedSubscription({
      oldEndpoint: "https://old",
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(res).toEqual({ success: true, mode: "updated" });
    expect(pushSubUpdateMock).toHaveBeenCalledWith({
      where: { endpoint: "https://old" },
      data: expect.objectContaining({
        endpoint: "https://new",
        p256dh: "newp",
        auth: "newa",
      }),
    });
    // label is captured once and never re-derived (ADR 0048)
    expect(pushSubUpdateMock.mock.calls[0][0].data).not.toHaveProperty("label");
    // `lastSeenAt` must NOT be bumped here: this heal runs from a background
    // `pushsubscriptionchange`, not app usage, and `lastSeenAt` means "last
    // used the app". Bumping it on a rotation would make a stale, unused
    // Device look current on a background event nobody was present for.
    expect(pushSubUpdateMock.mock.calls[0][0].data).not.toHaveProperty("lastSeenAt");
  });

  it("a Traveller who is not an Admin cannot heal a rotated subscription", async () => {
    requireUserMock.mockResolvedValueOnce(NOT_AN_ADMIN);

    const res = await healRotatedSubscription({
      oldEndpoint: "https://old",
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(res).toMatchObject({ success: false, code: "not-allowed" });
    expect(pushSubFindUniqueMock).not.toHaveBeenCalled();
    expect(pushSubUpdateMock).not.toHaveBeenCalled();
    expect(pushSubUpsertMock).not.toHaveBeenCalled();
  });

  it("refuses to touch another traveller's row and registers the new one instead", async () => {
    // Two different `findUnique` calls happen in this path: the old endpoint
    // (owned by someone else, so it falls through) and then the new endpoint
    // (nobody's row yet, so the register can proceed).
    pushSubFindUniqueMock.mockImplementation(
      async ({ where }: { where: { endpoint: string } }) =>
        where.endpoint === "https://old"
          ? { id: "row-1", userId: "someone-else", endpoint: "https://old" }
          : null,
    );
    pushSubUpsertMock.mockResolvedValue({ id: "row-2" });

    const res = await healRotatedSubscription({
      oldEndpoint: "https://old",
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(res).toEqual({ success: true, mode: "registered" });
    expect(pushSubUpdateMock).not.toHaveBeenCalled();
  });

  it("registers the new subscription and leaves the old row standing when the old endpoint is unknown", async () => {
    pushSubUpsertMock.mockResolvedValue({ id: "row-2" });

    const res = await healRotatedSubscription({
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(res).toEqual({ success: true, mode: "registered" });
    expect(pushSubDeleteManyMock).not.toHaveBeenCalled();
  });

  it("refuses empty key material rather than creating a device that cannot receive", async () => {
    const res = await healRotatedSubscription({
      endpoint: "https://new",
      keys: { p256dh: "", auth: "" },
    });

    expect(res).toEqual({
      success: false,
      errors: { _: ["No usable key material."] },
      code: "invalid",
    });
    expect(pushSubUpsertMock).not.toHaveBeenCalled();
    expect(pushSubUpdateMock).not.toHaveBeenCalled();
  });

  it("requires authentication", async () => {
    pushSubUpsertMock.mockResolvedValue({ id: "row-2" });

    await healRotatedSubscription({
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(requireUserMock).toHaveBeenCalled();
  });

  // The critical case: an authenticated caller posts a victim's own live
  // endpoint as the NEW endpoint (no matching old endpoint), trying to walk
  // straight into the register path and take the row over. This must be
  // refused exactly like the old-endpoint hijack is.
  it("refuses to reassign a row at the new endpoint that belongs to another traveller", async () => {
    pushSubFindUniqueMock.mockResolvedValue({
      id: "row-2",
      userId: "someone-else",
      endpoint: "https://new",
    });

    const res = await healRotatedSubscription({
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(res).toEqual({
      success: false,
      errors: { _: ["That endpoint belongs to another traveller."] },
      code: "forbidden",
    });
    expect(pushSubUpsertMock).not.toHaveBeenCalled();
  });

  // The route (app/api/push/route.ts) maps this reason to a 500, not a 400 —
  // an unexpected DB failure is TEEPEE's fault, not the caller's, and must
  // not be reported as a client error.
  it("returns reason: internal when the database throws", async () => {
    const boom = new Error("DB error");
    pushSubUpsertMock.mockRejectedValue(boom);

    const res = await healRotatedSubscription({
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(res).toEqual({
      success: false,
      errors: { _: ["Couldn't update this device's push subscription. Try again."] },
      code: "internal",
    });
    // ARCH-OBS-1 (was: expect(errorSpy).toHaveBeenCalledWith(...))
    expect(reportErrorMock).toHaveBeenCalledWith(boom, {
      route: "server/actions/push.ts#healRotatedSubscription",
      source: "server",
    });
  });

  // The mirror of the case above: the refusal must not be so broad that it
  // blocks the ordinary path of a Traveller's own Device re-registering at an
  // endpoint it already owns.
  it("registers normally when the row at the new endpoint already belongs to the caller", async () => {
    pushSubFindUniqueMock.mockResolvedValue({
      id: "row-2",
      userId: "user-1",
      endpoint: "https://new",
    });
    pushSubUpsertMock.mockResolvedValue({ id: "row-2" });

    const res = await healRotatedSubscription({
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    expect(res).toEqual({ success: true, mode: "registered" });
    expect(pushSubUpsertMock).toHaveBeenCalled();
  });

  // Same reasoning as the old-endpoint case above, but for the upsert's
  // `update` arm (a row already exists at the NEW endpoint and belongs to the
  // caller). The `create` arm is intentionally exempt — a brand-new row has
  // no stale `lastSeenAt` to protect.
  it("does not bump lastSeenAt on the upsert's update arm, but does on create", async () => {
    pushSubFindUniqueMock.mockResolvedValue(null);
    pushSubUpsertMock.mockResolvedValue({ id: "row-2" });

    await healRotatedSubscription({
      endpoint: "https://new",
      keys: { p256dh: "newp", auth: "newa" },
    });

    const arg = pushSubUpsertMock.mock.calls[0][0];
    expect(arg.create).toHaveProperty("lastSeenAt");
    expect(arg.update).not.toHaveProperty("lastSeenAt");
  });
});
