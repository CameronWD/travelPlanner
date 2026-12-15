import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, storeMock, readMock, reportErrorMock, afterMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  storeMock: vi.fn(),
  readMock: vi.fn(),
  reportErrorMock: vi.fn(),
  afterMock: vi.fn((task: () => Promise<void>) => {
    void task();
  }),
}));
vi.mock("next/server", () => ({ after: afterMock }));
vi.mock("@/lib/auth/auth", () => ({ auth: authMock }));
vi.mock("@/lib/share-visits/store", () => ({ recordShareVisit: storeMock }));
vi.mock("@/lib/usage/switch", () => ({ readUsageRecording: readMock }));
vi.mock("@/lib/error-sink", () => ({ reportError: reportErrorMock }));

let POST: typeof import("./route").POST;

beforeEach(async () => {
  vi.resetModules();
  ({ POST } = await import("./route"));
  authMock.mockResolvedValue({ user: { id: "u1", email: "a@example.test", name: null, image: null } });
  readMock.mockResolvedValue(true);
  storeMock.mockResolvedValue(true);
  reportErrorMock.mockResolvedValue(undefined);
});

afterEach(() => vi.clearAllMocks());

const wire = () => ({ token: "tok123", page: "share", visitorCode: "3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d", startsVisit: true });

const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148";

function post(body: unknown, headers?: Record<string, string>): Request {
  return new Request("http://x/api/share-visit", {
    method: "POST",
    headers: { "content-type": "application/json", "x-vercel-ip-country": "AU", "user-agent": PHONE_UA, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/share-visit", () => {
  it("answers 204 and records with the country, device and user", async () => {
    const res = await POST(post(wire()));
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
    expect(storeMock).toHaveBeenCalledWith(wire(), { country: "AU", device: "phone", userId: "u1" });
  });

  it("records a signed-out visitor with a null user", async () => {
    authMock.mockResolvedValue(null);
    expect((await POST(post(wire()))).status).toBe(204);
    expect(storeMock).toHaveBeenCalledWith(wire(), { country: "AU", device: "phone", userId: null });
  });

  it("records a null country when the header is missing", async () => {
    await POST(post(wire(), { "x-vercel-ip-country": "" }));
    expect(storeMock).toHaveBeenCalledWith(wire(), expect.objectContaining({ country: null }));
  });

  it.each([
    ["not JSON", "not json"],
    ["an unknown page", { ...wire(), page: "elsewhere" }],
    ["no token", { page: "share", visitorCode: "3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d", startsVisit: true }],
  ])("answers 204 and records nothing for %s", async (_, body) => {
    const res = await POST(post(body));
    expect(res.status).toBe(204);
    expect(storeMock).not.toHaveBeenCalled();
    expect(reportErrorMock).not.toHaveBeenCalled();
  });

  it("answers 204 and records nothing when recording is off", async () => {
    readMock.mockResolvedValue(false);
    expect((await POST(post(wire()))).status).toBe(204);
    expect(storeMock).not.toHaveBeenCalled();
  });

  it("answers 204 for an unknown token, the same as success", async () => {
    storeMock.mockResolvedValue(false);
    const res = await POST(post(wire()));
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 413 over the body limit", async () => {
    const res = await POST(post({ ...wire(), pad: "x".repeat(2000) }));
    expect(res.status).toBe(413);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(storeMock).not.toHaveBeenCalled();
  });

  it("answers 413 from the declared length without reading the body", async () => {
    const req = post(wire(), { "content-length": "5000" });
    const text = vi.spyOn(req, "text");
    expect((await POST(req)).status).toBe(413);
    expect(text).not.toHaveBeenCalled();
  });

  it("answers 429 after 30 requests in a minute from one address", async () => {
    const from = { "x-forwarded-for": "203.0.113.7" };
    for (let i = 0; i < 30; i++) expect((await POST(post(wire(), from))).status).toBe(204);
    const res = await POST(post(wire(), from));
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(storeMock).toHaveBeenCalledTimes(30);
    expect((await POST(post(wire(), { "x-forwarded-for": "203.0.113.8" }))).status).toBe(204);
  });

  it("answers 503 and reports a fixed message when storing throws", async () => {
    storeMock.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1:5432 password=hunter2"));
    const res = await POST(post(wire()));
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
    expect(reportErrorMock).toHaveBeenCalledTimes(1);
    const [err, ctx] = reportErrorMock.mock.calls[0];
    expect((err as Error).message).toBe("Share visit was not stored");
    expect(ctx).toEqual({ route: "/api/share-visit", source: "server" });
  });

  it("answers 503 when after() itself throws", async () => {
    storeMock.mockRejectedValue(new Error("x"));
    afterMock.mockImplementationOnce(() => {
      throw new Error("outside a request scope");
    });
    expect((await POST(post(wire()))).status).toBe(503);
  });

  it("caps the function's duration", async () => {
    expect((await import("./route")).maxDuration).toBe(10);
  });
});
