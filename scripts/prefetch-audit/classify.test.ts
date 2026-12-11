import { describe, expect, it } from "vitest";
import { classify, summarise } from "./classify";

const base = { method: "GET", url: "http://localhost:3100/trips/abc123/plan", headers: {}, resourceType: "fetch" };

describe("classify", () => {
  it("reads the route tree prefetch", () => {
    const r = classify({ ...base, headers: { "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree", rsc: "1" } });
    expect(r.kind).toBe("route-tree-prefetch");
  });

  it("separates the head prefetch from the loading-boundary one by the state tree", () => {
    const head = classify({
      ...base,
      headers: { "next-router-prefetch": "1", "next-router-state-tree": encodeURIComponent('["",{"children":["__PAGE__",{},null,"metadata-only"]}]'), rsc: "1" },
    });
    const loading = classify({ ...base, headers: { "next-router-prefetch": "1", "next-router-state-tree": encodeURIComponent('["",{"children":["__PAGE__",{}]}]'), rsc: "1" } });
    expect(head.kind).toBe("head-prefetch");
    expect(loading.kind).toBe("loading-boundary-prefetch");
  });

  it("reads the segment key: /_head is the head, any other a loading boundary", () => {
    expect(classify({ ...base, headers: { "next-router-prefetch": "1", "next-router-segment-prefetch": "/_head", rsc: "1" } }).kind).toBe("head-prefetch");
    expect(classify({ ...base, headers: { "next-router-prefetch": "1", "next-router-segment-prefetch": "/trips/abc123/plan/__PAGE__", rsc: "1" } }).kind).toBe(
      "loading-boundary-prefetch",
    );
  });

  it("calls a /_tree request a route-tree prefetch even without a prefetch header", () => {
    expect(classify({ ...base, headers: { "next-router-segment-prefetch": "/_tree", rsc: "1" } }).kind).toBe("route-tree-prefetch");
  });

  it("treats any next-router-prefetch value as a prefetch", () => {
    expect(classify({ ...base, headers: { "next-router-prefetch": "2", rsc: "1" } }).kind).toBe("loading-boundary-prefetch");
  });

  it("calls a metadata-only request with no prefetch header a head prefetch, not a full one", () => {
    const tree = encodeURIComponent('["",{"children":["__PAGE__",{},null,"metadata-only"]}]');
    expect(classify({ ...base, headers: { "next-router-state-tree": tree, rsc: "1" } }).kind).toBe("head-prefetch");
  });

  it("calls an rsc GET with no prefetch header a full prefetch", () => {
    expect(classify({ ...base, headers: { rsc: "1" } }).kind).toBe("full-prefetch");
  });

  it("calls a next-action request an action", () => {
    expect(classify({ ...base, method: "POST", headers: { "next-action": "abc" } }).kind).toBe("action");
  });

  it("calls /api/ a route handler", () => {
    expect(classify({ ...base, url: "http://localhost:3100/api/avatars/u1" }).kind).toBe("route-handler");
  });

  it("calls static files assets", () => {
    expect(classify({ ...base, url: "http://localhost:3100/_next/static/chunks/a.js", resourceType: "script" }).kind).toBe("asset");
    expect(classify({ ...base, url: "http://localhost:3100/icon-192.png", resourceType: "image" }).kind).toBe("asset");
  });

  it("calls a navigation a document", () => {
    expect(classify({ ...base, resourceType: "document" }).kind).toBe("document");
  });

  it("falls back to other", () => {
    expect(classify({ ...base, method: "POST", resourceType: "ping" }).kind).toBe("other");
  });

  it("is case-insensitive about header names", () => {
    expect(classify({ ...base, headers: { RSC: "1" } }).kind).toBe("full-prefetch");
  });

  it("drops _rsc and normalises the trip ref and the date", () => {
    const r = classify({ ...base, url: "http://localhost:3100/trips/great-ocean/day/2026-03-04?_rsc=1x2y3&view=a", headers: { rsc: "1" } });
    expect(r.route).toBe("/trips/:trip/day/:date?view=a");
    expect(classify({ ...base, url: "http://localhost:3100/trips/abc?_rsc=zz", headers: { rsc: "1" } }).route).toBe("/trips/:trip");
  });

  it("leaves /trips and /trips/new alone", () => {
    expect(classify({ ...base, url: "http://localhost:3100/trips" }).route).toBe("/trips");
    expect(classify({ ...base, url: "http://localhost:3100/trips/new" }).route).toBe("/trips/new");
  });
});

describe("summarise", () => {
  it("groups by kind and route and counts, most frequent first", () => {
    const a = { kind: "head-prefetch", route: "/trips/:trip/plan" } as const;
    const b = { kind: "route-tree-prefetch", route: "/trips/:trip/plan" } as const;
    expect(summarise([a, b, a, a])).toEqual([
      { kind: "head-prefetch", route: "/trips/:trip/plan", count: 3 },
      { kind: "route-tree-prefetch", route: "/trips/:trip/plan", count: 1 },
    ]);
  });
});
