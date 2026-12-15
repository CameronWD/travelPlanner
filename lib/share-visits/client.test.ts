// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimShareVisit, sendShareVisit, visitorCodeFor } from "./client";

const fetchMock = vi.fn();
const T0 = new Date("2026-12-15T08:00:00.000Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);
const args = { token: "tok", refKey: "r1", page: "share" as const };

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("claimShareVisit", () => {
  it("the first claim of a visit starts it, the other page does not", () => {
    expect(claimShareVisit("r1", "share", "first")).toEqual({ startsVisit: true });
    expect(claimShareVisit("r1", "journey", "first")).toEqual({ startsVisit: false });
  });

  it("a page claims once per visit", () => {
    claimShareVisit("r1", "share", "first");
    expect(claimShareVisit("r1", "share", "first")).toBeNull();
  });

  it("the snack board claims once per visit and does not start one another page started", () => {
    claimShareVisit("r1", "share", "first");
    expect(claimShareVisit("r1", "snacks", "first")).toEqual({ startsVisit: false });
    expect(claimShareVisit("r1", "snacks", "first")).toBeNull();
    expect(claimShareVisit("r1", "journey", "first")).toEqual({ startsVisit: false });
  });

  it("the snack board starts a visit when it is the first page opened", () => {
    expect(claimShareVisit("r1", "snacks", "first")).toEqual({ startsVisit: true });
    expect(claimShareVisit("r1", "share", "first")).toEqual({ startsVisit: false });
  });

  it("a new visit key starts again, from either page", () => {
    claimShareVisit("r1", "share", "first");
    expect(claimShareVisit("r1", "journey", "2026-12-15T08:00:00.000Z")).toEqual({ startsVisit: true });
  });
});

describe("visitorCodeFor", () => {
  it("keeps one visitor code per link and a different one for another link", () => {
    const a = visitorCodeFor("r1");
    expect(a).toBeTruthy();
    expect(visitorCodeFor("r1")).toBe(a);
    expect(visitorCodeFor("r2")).not.toBe(a);
  });
});

describe("sendShareVisit", () => {
  it("sends one request on the first open and none on a reload ten minutes later", () => {
    sendShareVisit(args, T0);
    sendShareVisit(args, minutes(10));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/share-visit");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST", keepalive: true });
  });

  it("sends again when the page is returned to 31 minutes later, as a new visit", () => {
    sendShareVisit(args, T0);
    sendShareVisit(args, minutes(31));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).startsVisit).toBe(true);
  });

  it("sends nothing and throws nothing when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(() => sendShareVisit(args, T0)).not.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("swallows a failed request", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    expect(() => sendShareVisit(args, T0)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("the body holds exactly token, page, visitorCode and startsVisit", () => {
    sendShareVisit(args, T0);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(Object.keys(body).sort()).toEqual(["page", "startsVisit", "token", "visitorCode"]);
    expect(body).toMatchObject({ token: "tok", page: "share", startsVisit: true });
    expect(body.visitorCode).toBe(visitorCodeFor("r1"));
  });

  it("the second page of one visit sends startsVisit false", () => {
    sendShareVisit(args, T0);
    sendShareVisit({ ...args, page: "journey" }, minutes(1));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ page: "journey", startsVisit: false });
  });
});
