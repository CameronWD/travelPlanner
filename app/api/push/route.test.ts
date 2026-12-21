import { describe, expect, it, vi, afterEach } from "vitest";

const { healMock, requireUserMock, findUniqueMock, updateMock, upsertMock } = vi.hoisted(() => ({
  healMock: vi.fn(),
  requireUserMock: vi.fn(),
  findUniqueMock: vi.fn(),
  updateMock: vi.fn(),
  upsertMock: vi.fn(),
}));
vi.mock("@/server/actions/push", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  healRotatedSubscription: healMock,
}));
vi.mock("@/lib/guards", () => ({ requireUser: requireUserMock }));
vi.mock("@/lib/error-sink", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: { pushSubscription: { findUnique: findUniqueMock, update: updateMock, upsert: upsertMock } },
}));

import { POST } from "./route";

const ORIGINAL_ADMIN_EMAILS = process.env.ADMIN_EMAILS;

afterEach(() => {
  vi.clearAllMocks();
  if (ORIGINAL_ADMIN_EMAILS === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = ORIGINAL_ADMIN_EMAILS;
});

function post(body: unknown, ua = "Mozilla/5.0") {
  return new Request("http://localhost/api/push", {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": ua },
    body: JSON.stringify(body),
  });
}

describe("POST /api/push", () => {
  it("heals a rotation and answers 200", async () => {
    healMock.mockResolvedValue({ success: true, mode: "updated" });
    const res = await POST(post({ oldEndpoint: "https://old", endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, mode: "updated" });
  });

  it("passes the request's user agent through so a new row gets a device label", async () => {
    healMock.mockResolvedValue({ success: true, mode: "registered" });
    await POST(post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }, "iPhone-UA"));
    expect(healMock).toHaveBeenCalledWith(expect.objectContaining({ userAgent: "iPhone-UA" }));
  });

  it("an old service worker's body with a timezone is accepted and the field ignored", async () => {
    healMock.mockResolvedValue({ success: true, mode: "registered" });
    const without = await POST(post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }));
    const withZone = await POST(
      post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" }, timezone: "Europe/Rome" }),
    );
    expect(withZone.status).toBe(without.status);
    expect(healMock).toHaveBeenCalledTimes(2);
    expect(healMock.mock.calls[1][0]).not.toHaveProperty("timezone");
  });

  it("rejects a body with no endpoint", async () => {
    const res = await POST(post({ keys: { p256dh: "p", auth: "a" } }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, errors: { _: ["Invalid body."] } });
    expect(healMock).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON without throwing", async () => {
    const req = new Request("http://localhost/api/push", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{ not json",
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, errors: { _: ["Malformed body."] } });
  });

  it("answers 401 when there is no session", async () => {
    healMock.mockRejectedValue(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT" }));
    const res = await POST(post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, errors: { _: ["Not signed in."] } });
  });

  it("answers 400 when the action refuses the request as invalid", async () => {
    healMock.mockResolvedValue({
      success: false,
      errors: { _: ["No usable key material."] },
      code: "invalid",
    });
    const res = await POST(post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      errors: { _: ["No usable key material."] },
      code: "invalid",
    });
  });

  it("answers 400 when the action refuses because the endpoint belongs to another traveller", async () => {
    healMock.mockResolvedValue({
      success: false,
      errors: { _: ["That endpoint belongs to another traveller."] },
      code: "forbidden",
    });
    const res = await POST(post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }));
    expect(res.status).toBe(400);
  });

  it("answers 500, not 400, when the action reports an internal failure", async () => {
    healMock.mockResolvedValue({
      success: false,
      errors: { _: ["Couldn't update this device's push subscription. Try again."] },
      code: "internal",
    });
    const res = await POST(post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }));
    expect(res.status).toBe(500);
  });

  it("answers 500 and logs when the action throws something other than a redirect", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    healMock.mockRejectedValue(new TypeError("boom"));
    const res = await POST(post({ endpoint: "https://new", keys: { p256dh: "p", auth: "a" } }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, errors: { _: ["Internal error."] } });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("a rotated subscription from a Traveller who is not an Admin is answered 403 and stores nothing", async () => {
    const { healRotatedSubscription } =
      await vi.importActual<typeof import("@/server/actions/push")>("@/server/actions/push");
    healMock.mockImplementation(healRotatedSubscription);
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireUserMock.mockResolvedValue({ id: "user-2", email: "traveller@example.com" });

    const res = await POST(
      post({
        oldEndpoint: "https://old",
        endpoint: "https://new",
        keys: { p256dh: "p", auth: "a" },
        timezone: "Europe/Rome",
      }),
    );

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ success: false, code: "not-allowed" });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
    expect(upsertMock).not.toHaveBeenCalled();
  });
});
