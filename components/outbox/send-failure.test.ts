// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OutboxItem } from "@/lib/outbox/types";
import { explainSendFailure, UNREADABLE_PHOTO } from "@/components/outbox/send-failure";

const fetchMock = vi.fn();

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function stubFetch(impl: () => Promise<unknown> = () => Promise.resolve({ ok: true })) {
  fetchMock.mockImplementation(impl);
  vi.stubGlobal("fetch", fetchMock);
}

const unreadable = () => Object.assign(new Blob(["abc"]), { slice: () => ({ arrayBuffer: () => Promise.reject(new Error("gone")) }) });

function snack(id: string, photo: Partial<NonNullable<Extract<OutboxItem, { kind: "snack" }>["photo"]>> | null = {}): OutboxItem {
  return {
    kind: "snack",
    id,
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "sending",
    error: null,
    attempts: 2,
    nextAttemptAt: 0,
    snack: { date: "2026-12-09", name: "Glühwein", where: "", stopId: null },
    photo: photo && { id: "p1", file: new Blob(["abc"]), small: null, name: "a.jpg", type: "image/jpeg", ...photo },
    verdict: null,
  };
}

function report() {
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/client-error");
  expect(init).toMatchObject({ method: "POST", headers: { "content-type": "application/json" }, keepalive: true });
  return JSON.parse(init.body as string) as { message: string; route: string; stack: string };
}

describe("explainSendFailure", () => {
  it("returns the original error when the photo reads", async () => {
    stubFetch();
    const error = new TypeError("Load failed");
    const result = await explainSendFailure(snack("a1"), error);
    expect(result).toBe(error);
    const body = report();
    expect(body.message).toBe("Outbox send failed: Load failed");
    expect(body.route).toBe(window.location.pathname);
    expect(body.stack).toContain("kind: snack");
    expect(body.stack).toContain("attempts: 2");
    expect(body.stack).toContain("photo: 3 bytes, readable");
    expect(body.stack).toContain("small: none");
    expect(body.stack).toContain("error: TypeError: Load failed");
    expect(body.stack).toContain("online: ");
  });

  it("says the phone can't read the photo when the read fails", async () => {
    stubFetch();
    const result = await explainSendFailure(snack("a2", { file: unreadable() }), new TypeError("Load failed"));
    expect(result.message).toBe(UNREADABLE_PHOTO);
    const body = report();
    expect(body.message).toBe(`Outbox send failed: ${UNREADABLE_PHOTO}`);
    expect(body.stack).toContain("photo: 3 bytes, unreadable");
    expect(body.stack).toContain("error: TypeError: Load failed");
  });

  it("an unreadable small copy counts too", async () => {
    stubFetch();
    const result = await explainSendFailure(snack("a3", { small: unreadable() }), new TypeError("Load failed"));
    expect(result.message).toBe(UNREADABLE_PHOTO);
    const body = report();
    expect(body.stack).toContain("photo: 3 bytes, readable");
    expect(body.stack).toContain("small: 3 bytes, unreadable");
  });

  it("a verdict has no photo to check", async () => {
    stubFetch();
    const verdict: OutboxItem = { kind: "verdict", id: "v1", userId: "u1", tripId: "t1", createdAt: 1, status: "sending", error: null, attempts: 0, nextAttemptAt: 0, snackId: "s1", score: 7, comment: "" };
    const error = new TypeError("Load failed");
    expect(await explainSendFailure(verdict, error)).toBe(error);
    const body = report();
    expect(body.stack).toContain("photo: none");
    expect(body.stack).toContain("small: none");
  });

  it("does not read the photo when told not to", async () => {
    stubFetch();
    const error = new Error("Waiting for its author to sign in.");
    const result = await explainSendFailure(snack("a4", { file: unreadable() }), error, { checkPhoto: false });
    expect(result).toBe(error);
    expect(report().stack).toContain("photo: 3 bytes, not checked");
  });

  it("reports the same item and reason once", async () => {
    stubFetch();
    const item = snack("a5");
    await explainSendFailure(item, new TypeError("Load failed"));
    await explainSendFailure(item, new TypeError("Load failed"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await explainSendFailure(item, new TypeError("Other"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a rejected report changes nothing", async () => {
    stubFetch(() => Promise.reject(new Error("offline")));
    const error = new TypeError("Load failed");
    expect(await explainSendFailure(snack("a6"), error)).toBe(error);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it("wraps a thrown non-Error", async () => {
    stubFetch();
    const result = await explainSendFailure(snack("a7"), "nope");
    expect(result).toBeInstanceOf(Error);
    expect(result.message).toBe("nope");
    expect(report().stack).toContain("error: nope");
  });
});
