import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Hoisted mocks — must come before any dynamic import of lib/push
// ---------------------------------------------------------------------------

const sendNotificationMock = vi.fn();
const setVapidDetailsMock = vi.fn();
const reportErrorMock = vi.fn();

vi.mock("web-push", () => ({
  default: {
    setVapidDetails: setVapidDetailsMock,
    sendNotification: sendNotificationMock,
  },
  setVapidDetails: setVapidDetailsMock,
  sendNotification: sendNotificationMock,
}));

// lib/push.ts reaches lib/error-sink.ts via a lazy `await import(...)` (same
// pattern as the `web-push` import above) rather than a static one, to avoid
// a circular dependency (error-sink -> admin-notify -> push) and to keep
// this module import-safe without a live database. Mocked here so ARCH-OBS-1
// wiring doesn't need a real ErrorReport table.
vi.mock("@/lib/error-sink", () => ({ reportError: reportErrorMock }));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const STUB_SUB = {
  endpoint: "https://fcm.googleapis.com/fcm/send/stub",
  p256dh: "stub-p256dh",
  auth: "stub-auth",
};

const STUB_PAYLOAD = JSON.stringify({ title: "Test", body: "Body", url: "/" });

describe("buildPushPayload", () => {
  it("returns a JSON string with title, body, url", async () => {
    // Reset env to ensure clean import
    const { buildPushPayload } = await import("@/lib/push");
    const result = buildPushPayload({
      title: "Flight reminder",
      body: "Board in 1h",
      url: "/trips/abc/today",
    });
    const parsed = JSON.parse(result);
    expect(parsed).toEqual({
      title: "Flight reminder",
      body: "Board in 1h",
      url: "/trips/abc/today",
    });
  });

  it("gives the same payload an Admin push has always had", async () => {
    const { buildPushPayload } = await import("@/lib/push");
    expect(buildPushPayload({ title: "T", body: "B", url: "/admin" })).toBe(
      '{"title":"T","body":"B","url":"/admin"}',
    );
    expect(
      JSON.parse(buildPushPayload({ title: "T", body: "B", url: "/admin" })),
    ).toEqual({ title: "T", body: "B", url: "/admin" });
  });

  it("serialises correctly for non-ASCII strings", async () => {
    const { buildPushPayload } = await import("@/lib/push");
    const result = buildPushPayload({
      title: "日本語タイトル",
      body: "Hello 🌏",
      url: "/trips/jp",
    });
    const parsed = JSON.parse(result);
    expect(parsed.title).toBe("日本語タイトル");
    expect(parsed.body).toBe("Hello 🌏");
  });
});

describe("isPushConfigured", () => {
  it("returns false when VAPID env vars are absent", async () => {
    // Ensure env is empty
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    vi.stubEnv("VAPID_SUBJECT", "");

    // Re-import to pick up stubs
    vi.resetModules();
    const { isPushConfigured } = await import("@/lib/push");
    expect(isPushConfigured()).toBe(false);
  });

  it("returns true when all VAPID env vars are set", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    vi.resetModules();
    const { isPushConfigured } = await import("@/lib/push");
    expect(isPushConfigured()).toBe(true);

    // Cleanup
    vi.unstubAllEnvs();
  });
});

describe("sendPush", () => {
  beforeEach(() => {
    sendNotificationMock.mockReset();
    setVapidDetailsMock.mockReset();
    reportErrorMock.mockReset();
    vi.resetModules();
  });

  it("returns { sent: false, skipped: true } when VAPID env vars are not set", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    vi.stubEnv("VAPID_SUBJECT", "");

    const { sendPush } = await import("@/lib/push");
    const result = await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(result).toEqual({ sent: false, skipped: true });
    expect(sendNotificationMock).not.toHaveBeenCalled();

    vi.unstubAllEnvs();
  });

  it("calls webpush.sendNotification and returns { sent: true } when configured", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    sendNotificationMock.mockResolvedValue({ statusCode: 201 });

    const { sendPush } = await import("@/lib/push");
    const result = await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(result).toEqual({ sent: true });
    expect(setVapidDetailsMock).toHaveBeenCalledWith(
      "mailto:test@example.com",
      "pub-key",
      "priv-key",
    );
    expect(sendNotificationMock).toHaveBeenCalledWith(
      {
        endpoint: STUB_SUB.endpoint,
        keys: { p256dh: STUB_SUB.p256dh, auth: STUB_SUB.auth },
      },
      STUB_PAYLOAD,
    );

    vi.unstubAllEnvs();
  });

  it("returns { sent: false, gone: true } on 410 statusCode (expired subscription)", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    const goneErr = Object.assign(new Error("Gone"), { statusCode: 410 });
    sendNotificationMock.mockRejectedValue(goneErr);

    const { sendPush } = await import("@/lib/push");
    const result = await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(result).toEqual({ sent: false, gone: true });

    vi.unstubAllEnvs();
  });

  it("returns { sent: false, gone: true } on 404 statusCode (not found)", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    const notFoundErr = Object.assign(new Error("Not Found"), {
      statusCode: 404,
    });
    sendNotificationMock.mockRejectedValue(notFoundErr);

    const { sendPush } = await import("@/lib/push");
    const result = await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(result).toEqual({ sent: false, gone: true });

    vi.unstubAllEnvs();
  });

  it("returns { sent: false } on other errors (no throw)", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    sendNotificationMock.mockRejectedValue(new Error("Network error"));

    const { sendPush } = await import("@/lib/push");
    const result = await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(result).toEqual({ sent: false });

    vi.unstubAllEnvs();
  });

  it("reports a non-404/410 send failure to the error sink, with its own route (ARCH-OBS-1, I5)", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    const networkErr = new Error("Network error");
    sendNotificationMock.mockRejectedValue(networkErr);

    const { sendPush } = await import("@/lib/push");
    await sendPush(STUB_SUB, STUB_PAYLOAD);

    // I5: the single highest-volume error source in the system must not get
    // a null route column / a bare "[error-sink]:" console line.
    expect(reportErrorMock).toHaveBeenCalledWith(networkErr, {
      route: "lib/push.ts#sendPush",
      source: "server",
    });

    vi.unstubAllEnvs();
  });

  it("does NOT report to the sink when called with { report: false } (C1 — breaks the notifyAdmins feedback loop)", async () => {
    // lib/admin-notify.ts's own delivery path calls sendPush with
    // { report: false } for exactly this reason: without it, a sendPush
    // failure inside notifyAdmins would call reportError, which on a new
    // signature calls notifyAdmins again, which calls sendPush again — and
    // because push errors embed resolved addresses/hostnames that vary per
    // attempt, dedup does not stop it.
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    sendNotificationMock.mockRejectedValue(new Error("Network error"));

    const { sendPush } = await import("@/lib/push");
    const result = await sendPush(STUB_SUB, STUB_PAYLOAD, { report: false });

    expect(result).toEqual({ sent: false });
    expect(reportErrorMock).not.toHaveBeenCalled();

    vi.unstubAllEnvs();
  });

  // Final fix wave, I3: Task 16's { report: false } fix REPLACED the
  // unconditional console.error instead of sitting alongside it, so the one
  // path that passes report:false — notifyAdmins's own delivery — produced no
  // report AND no log. Nothing downstream caught it: sendPush always resolves
  // with a result, so withTimeout's rejection arm is unreachable and
  // notifyAdmins inspects only `gone`.
  it("ALWAYS logs a delivery failure, including with { report: false } (I3)", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    const err = new Error("connect ETIMEDOUT 142.250.1.1:443");
    sendNotificationMock.mockRejectedValue(err);
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { sendPush } = await import("@/lib/push");
    await sendPush(STUB_SUB, STUB_PAYLOAD, { report: false });

    expect(reportErrorMock).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledWith("[push] sendNotification failed:", err);

    consoleSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("also logs a delivery failure on the default (reporting) path", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    const err = new Error("Network error");
    sendNotificationMock.mockRejectedValue(err);
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { sendPush } = await import("@/lib/push");
    await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(consoleSpy).toHaveBeenCalledWith("[push] sendNotification failed:", err);

    consoleSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("does NOT log a 404/410 as a failure — a gone subscription is an ordinary outcome", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    sendNotificationMock.mockRejectedValue({ statusCode: 410 });
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { sendPush } = await import("@/lib/push");
    const result = await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(result).toEqual({ sent: false, gone: true });
    expect(consoleSpy).not.toHaveBeenCalled();

    consoleSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("still returns { sent: false } and does not throw when the error sink itself rejects (I3)", async () => {
    // lib/error-sink.ts statically imports lib/db.ts, which throws at
    // module-evaluation time when DATABASE_URL is unset — e.g. a preview
    // deploy with VAPID configured but no database. sendPush promises to be
    // "safe to import in any environment" and to never re-throw; this must
    // hold even if reaching the sink itself fails.
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    sendNotificationMock.mockRejectedValue(new Error("Network error"));
    reportErrorMock.mockRejectedValue(new Error("sink is down too"));

    const { sendPush } = await import("@/lib/push");
    await expect(sendPush(STUB_SUB, STUB_PAYLOAD)).resolves.toEqual({ sent: false });

    vi.unstubAllEnvs();
  });

  it("does NOT report a gone (404/410) subscription to the error sink", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv-key");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

    const goneErr = Object.assign(new Error("Gone"), { statusCode: 410 });
    sendNotificationMock.mockRejectedValue(goneErr);

    const { sendPush } = await import("@/lib/push");
    await sendPush(STUB_SUB, STUB_PAYLOAD);

    expect(reportErrorMock).not.toHaveBeenCalled();

    vi.unstubAllEnvs();
  });
});
