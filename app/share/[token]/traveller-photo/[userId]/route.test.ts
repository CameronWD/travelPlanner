import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const { shareFindFirst, memberFindFirst, userFindUnique, serveProfilePhoto } = vi.hoisted(() => ({
  shareFindFirst: vi.fn(),
  memberFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  serveProfilePhoto: vi.fn(async () => new Response("img", { status: 200 })),
}));
vi.mock("@/lib/db", () => ({
  db: { shareLink: { findFirst: shareFindFirst }, tripMember: { findFirst: memberFindFirst }, user: { findUnique: userFindUnique } },
}));
vi.mock("@/lib/avatar-serve", () => ({ serveProfilePhoto }));

import { GET } from "./route";

const call = () =>
  GET(new NextRequest("http://x/share/tok/traveller-photo/u1"), { params: Promise.resolve({ token: "tok", userId: "u1" }) });

beforeEach(() => {
  vi.clearAllMocks();
  shareFindFirst.mockResolvedValue({ id: "link-1", showTravellers: true, trip: { id: "t1" } });
  memberFindFirst.mockResolvedValue({ id: "m1" });
  userFindUnique.mockResolvedValue({ photoKey: "avatars/u1.jpg" });
});

describe("GET /share/:token/traveller-photo/:userId", () => {
  it("serves a member's photo when the link shows travellers", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(serveProfilePhoto).toHaveBeenCalledWith("avatars/u1.jpg", { cacheControl: "private, max-age=300" });
    expect(memberFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: "t1", userId: "u1" } }));
  });
  // ADR 0067 (Recently deleted): the link lookup itself excludes a Trip in
  // Recently deleted, same as an unknown token.
  it("looks the link up with a filter that excludes a Trip in Recently deleted", async () => {
    await call();
    expect(shareFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { token: "tok", trip: { deletedAt: null } } }),
    );
  });
  it.each([
    ["unknown or revoked token", () => shareFindFirst.mockResolvedValue(null)],
    ["dial off", () => shareFindFirst.mockResolvedValue({ id: "link-1", showTravellers: false, trip: { id: "t1" } })],
    ["not a member of that trip", () => memberFindFirst.mockResolvedValue(null)],
    ["no uploaded photo", () => userFindUnique.mockResolvedValue({ photoKey: null })],
  ])("404s (no-store) when %s", async (_n, arrange) => {
    arrange();
    const res = await call();
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(serveProfilePhoto).not.toHaveBeenCalled();
  });
  it("never selects email", async () => {
    await call();
    expect(Object.keys(userFindUnique.mock.calls[0][0].select)).toEqual(["photoKey"]);
  });
});

describe("Server-Timing", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const first = async () => {
    vi.resetModules();
    const { GET: fresh } = await import("./route");
    return fresh(new NextRequest("http://x/share/tok/traveller-photo/u1"), {
      params: Promise.resolve({ token: "tok", userId: "u1" }),
    });
  };

  it("is on the first response on a preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const header = (await first()).headers.get("Server-Timing");
    expect(header).toContain("route-module");
    expect(header).toContain("handler-end");
  });

  it("is absent when cold marks are off", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("PERF_COLD", "");
    const res = await first();
    expect(res.headers.get("Server-Timing")).toBeNull();
  });
});
