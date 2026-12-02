import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const authMock = vi.hoisted(() => vi.fn());
const redirectMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
);
const findUnique = vi.hoisted(() => vi.fn());
const SECRET = vi.hoisted(() => "test-secret-test-secret-test-secret-0123");
vi.mock("@/lib/auth/auth", () => ({ auth: authMock, authServer: { $context: Promise.resolve({ secret: SECRET }) } }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
const signInMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/client", () => ({ authClient: { signIn: { social: signInMock } } }));
vi.mock("@/lib/db", () => ({ db: { user: { findUnique } } }));
const loadLaunchTrip = vi.hoisted(() => vi.fn());
vi.mock("@/lib/launch-trip", () => ({ loadLaunchTrip }));
const cookieGet = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ cookies: async () => ({ get: cookieGet }) }));

import RootPage, { metadata } from "./page";
import { signOAuthQuery } from "@/test/helpers/signed-oauth-query";

describe("RootPage", () => {
  beforeEach(() => {
    authMock.mockReset();
    redirectMock.mockClear();
    findUnique.mockReset();
    loadLaunchTrip.mockReset();
    loadLaunchTrip.mockResolvedValue(null);
    cookieGet.mockReset();
  });

  it("sends a signed-in Traveller to the Home of the Trip they're on", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", email: "a@b.c" } });
    findUnique.mockResolvedValue({ id: "u1" });
    cookieGet.mockReturnValue({ value: "t2" });
    loadLaunchTrip.mockResolvedValue({ id: "t2", slug: "japan" });
    await expect(RootPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT");
    expect(loadLaunchTrip).toHaveBeenCalledWith("u1", "t2");
    expect(redirectMock).toHaveBeenCalledWith("/trips/japan");
  });

  it("an explicit callbackUrl beats the travelling Trip", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", email: "a@b.c" } });
    findUnique.mockResolvedValue({ id: "u1" });
    loadLaunchTrip.mockResolvedValue({ id: "t2", slug: "japan" });
    await expect(
      RootPage({ searchParams: Promise.resolve({ callbackUrl: "/trips/new" }) }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/trips/new");
    expect(loadLaunchTrip).not.toHaveBeenCalled();
  });

  it("sends a signed-in Traveller to /trips", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", email: "a@b.c" } });
    findUnique.mockResolvedValue({ id: "u1" });
    await expect(RootPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/trips");
  });

  it("sends a signed-in visitor to a safe callbackUrl (Use this route)", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", email: "a@b.c" } });
    findUnique.mockResolvedValue({ id: "u1" });
    await expect(
      RootPage({ searchParams: Promise.resolve({ callbackUrl: "/trips/new?fromShare=tok" }) }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/trips/new?fromShare=tok");
  });

  it.each(["//evil.example", "https://evil.example/", "/\\evil.example", "/%2F%2Fevil.example"])(
    "ignores an off-site callbackUrl %j",
    async (callbackUrl) => {
      authMock.mockResolvedValue({ user: { id: "u1", email: "a@b.c" } });
      findUnique.mockResolvedValue({ id: "u1" });
      await expect(RootPage({ searchParams: Promise.resolve({ callbackUrl }) })).rejects.toThrow("NEXT_REDIRECT");
      expect(redirectMock).toHaveBeenCalledWith("/trips");
    },
  );

  it("opens the request panel for ?panel=request, and denied still wins", async () => {
    authMock.mockResolvedValue(null);
    const { unmount } = render(await RootPage({ searchParams: Promise.resolve({ panel: "request" }) }));
    expect(screen.getByRole("dialog", { name: "Teepee is full" })).toBeInTheDocument();
    unmount();
    render(await RootPage({ searchParams: Promise.resolve({ panel: "request", error: "AccessDenied" }) }));
    expect(screen.getByRole("dialog", { name: "Teepee is full right now." })).toBeInTheDocument();
  });

  describe("signed out, the callbackUrl rides on Google sign-in", () => {
    const env = { ...process.env };
    beforeEach(() => {
      signInMock.mockClear();
      process.env.AUTH_GOOGLE_ID = "id";
      process.env.AUTH_GOOGLE_SECRET = "s";
      delete process.env.ALLOW_DEV_LOGIN;
    });
    afterEach(() => {
      process.env = { ...env };
    });

    it.each([
      ["/trips/new?fromShare=tok", "/trips/new?fromShare=tok"],
      ["//evil.example", "/trips"],
      ["/%2e%2e%2f%2fevil", "/trips"],
    ])("callbackUrl %j signs in with %j", async (callbackUrl, expected) => {
      authMock.mockResolvedValue(null);
      render(await RootPage({ searchParams: Promise.resolve({ callbackUrl, panel: "sign-in" }) }));
      await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
      expect(redirectMock).not.toHaveBeenCalled();
      expect(signInMock).toHaveBeenCalledWith({ provider: "google", callbackURL: expected });
    });
  });

  it("shows a signed-out visitor the landing", async () => {
    authMock.mockResolvedValue(null);
    render(await RootPage({ searchParams: Promise.resolve({}) }));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(screen.getAllByRole("heading", { level: 1, name: /Your whole trip, in one place/ })[0]).toBeInTheDocument();
  });

  it("shows the landing, not a redirect, when the session's user no longer exists (no /trips ↔ / loop)", async () => {
    authMock.mockResolvedValue({ user: { id: "gone", email: "a@b.c" } });
    findUnique.mockResolvedValue(null);
    render(await RootPage({ searchParams: Promise.resolve({}) }));
    expect(redirectMock).not.toHaveBeenCalled();
    expect(screen.getAllByRole("heading", { level: 1, name: /Your whole trip, in one place/ })[0]).toBeInTheDocument();
  });

  it("titles the page a bare 'Teepee'", () => {
    expect(metadata.title).toEqual({ absolute: "Teepee" });
  });

  it("opens the denied panel for ?error=AccessDenied and ignores other errors", async () => {
    authMock.mockResolvedValue(null);
    const { unmount } = render(await RootPage({ searchParams: Promise.resolve({ error: "AccessDenied" }) }));
    expect(screen.getByRole("dialog", { name: "Teepee is full right now." })).toBeInTheDocument();
    unmount();
    render(await RootPage({ searchParams: Promise.resolve({ error: "Configuration" }) }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  describe("opened by Claude's OAuth sign-in (a signed authorise query)", () => {
    const REQUEST = {
      response_type: "code",
      client_id: "claude-1",
      redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      state: "st",
      code_challenge: "abc",
      code_challenge_method: "S256",
      resource: "http://localhost:3000/api/mcp",
    };
    const CONTINUE = `/api/auth/oauth2/authorize?${new URLSearchParams(REQUEST)}`;
    const env = { ...process.env };
    const asRecord = (query: string) => {
      const rec: Record<string, string | string[]> = {};
      for (const [k, v] of new URLSearchParams(query)) {
        const prev = rec[k];
        rec[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
      }
      return rec;
    };
    beforeEach(() => {
      signInMock.mockClear();
      process.env.AUTH_GOOGLE_ID = "id";
      process.env.AUTH_GOOGLE_SECRET = "s";
      delete process.env.ALLOW_DEV_LOGIN;
    });
    afterEach(() => {
      process.env = { ...env };
    });

    it("opens the sign-in panel and every sign-in continues into the authorise request (Review Focus 5)", async () => {
      authMock.mockResolvedValue(null);
      const query = asRecord(await signOAuthQuery(REQUEST, SECRET));
      render(await RootPage({ searchParams: Promise.resolve(query) }));
      expect(redirectMock).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
      expect(signInMock).toHaveBeenCalledWith({ provider: "google", callbackURL: CONTINUE });
    });

    it("a signed-in Traveller goes straight back into the authorise request", async () => {
      authMock.mockResolvedValue({ user: { id: "u1", email: "a@b.c" } });
      findUnique.mockResolvedValue({ id: "u1" });
      const query = asRecord(await signOAuthQuery(REQUEST, SECRET));
      await expect(RootPage({ searchParams: Promise.resolve(query) })).rejects.toThrow("NEXT_REDIRECT");
      expect(redirectMock).toHaveBeenCalledWith(CONTINUE);
    });

    it("an expired signature is sent round authorise again for a fresh one, instead of failing every sign-in", async () => {
      authMock.mockResolvedValue(null);
      const query = asRecord(await signOAuthQuery(REQUEST, SECRET, -1));
      await expect(RootPage({ searchParams: Promise.resolve(query) })).rejects.toThrow("NEXT_REDIRECT");
      expect(redirectMock).toHaveBeenCalledWith(CONTINUE);
    });

    it("an ordinary visit is unchanged: Google returns to /trips", async () => {
      authMock.mockResolvedValue(null);
      render(await RootPage({ searchParams: Promise.resolve({ panel: "sign-in" }) }));
      await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
      expect(signInMock).toHaveBeenCalledWith({ provider: "google", callbackURL: "/trips" });
    });
  });
});
