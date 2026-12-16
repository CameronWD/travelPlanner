import { beforeEach, describe, expect, it, vi } from "vitest";
import { formFail } from "@/lib/action-result";
import { UNREADABLE_PHOTO, WAIT_FOR_AUTHOR, type OutboxItem } from "@/lib/outbox/types";

const sendOutboxVerdict = vi.hoisted(() => vi.fn());
const sendOutboxSnack = vi.hoisted(() => vi.fn());
const sendOutboxUnplanned = vi.hoisted(() => vi.fn());
const noteStaleApp = vi.hoisted(() => vi.fn<(error: unknown) => boolean>());
vi.mock("@/lib/stale-app", () => ({ noteStaleApp }));
const explainSendFailure = vi.hoisted(() => vi.fn());
vi.mock("@/components/outbox/send-failure", () => ({ explainSendFailure }));
vi.mock("@/server/actions/outbox", () => ({ sendOutboxSnack, sendOutboxJournal: vi.fn(), sendOutboxUnplanned, sendOutboxVerdict }));

import { sendOutboxItem } from "@/components/outbox/send";

const item: OutboxItem = {
  kind: "verdict",
  id: "verdict-u1-s1",
  userId: "u1",
  tripId: "t1",
  createdAt: 1,
  status: "sending",
  error: null,
  attempts: 0,
  nextAttemptAt: 0,
  snackId: "s1",
  score: 7,
  comment: "",
};

  const snackItem: OutboxItem = {
    kind: "snack",
    id: "s1",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "sending",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    snack: { date: "2026-12-09", name: "Glühwein", where: "", stopId: null },
    photo: null,
    verdict: { score: null, comment: "" },
  };

  const unplannedItem: OutboxItem = {
    kind: "unplanned",
    id: "u1-item",
    userId: "u1",
    tripId: "t1",
    createdAt: 1,
    status: "sending",
    error: null,
    attempts: 0,
    nextAttemptAt: 0,
    item: { date: "2026-12-09", title: "Street parade", stopId: null, place: null },
  };

describe("sendOutboxItem", () => {
  beforeEach(() => {
    sendOutboxVerdict.mockReset();
    noteStaleApp.mockReset();
    explainSendFailure.mockReset().mockResolvedValue(new Error("explained"));
    noteStaleApp.mockReturnValue(false);
  });

  it("answers stale when the server does not recognise the action", async () => {
    const error = new Error("unrecognised");
    sendOutboxVerdict.mockRejectedValue(error);
    noteStaleApp.mockReturnValue(true);
    expect(await sendOutboxItem(item)).toEqual({ ok: false, stale: true });
    expect(noteStaleApp).toHaveBeenCalledWith(error);
  });

  it("a stale answer explains and reports nothing", async () => {
    sendOutboxVerdict.mockRejectedValue(new Error("unrecognised"));
    noteStaleApp.mockReturnValue(true);
    await sendOutboxItem(item);
    expect(explainSendFailure).not.toHaveBeenCalled();
  });

  it("rejects with the explained error for any other thrown send", async () => {
    const error = new TypeError("Failed to fetch");
    sendOutboxVerdict.mockRejectedValue(error);
    await expect(sendOutboxItem(item)).rejects.toThrow("explained");
    expect(explainSendFailure).toHaveBeenCalledWith(item, error);
  });

  it("an item whose photo is empty is refused without asking the server", async () => {
    sendOutboxSnack.mockReset();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await sendOutboxItem({ ...snackItem, photo: { id: "p1", file: new Blob([]), small: null, name: "a.jpg", type: "image/jpeg" } });
    expect(result).toEqual({ ok: false, retry: false, message: UNREADABLE_PHOTO });
    expect(sendOutboxSnack).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("a thrown send whose photo can't be read is a refusal, not a wait", async () => {
    sendOutboxVerdict.mockRejectedValue(new TypeError("Load failed"));
    explainSendFailure.mockResolvedValue(new Error(UNREADABLE_PHOTO));
    expect(await sendOutboxItem(item)).toEqual({ ok: false, retry: false, message: UNREADABLE_PHOTO });
  });

  it("a wait-for-author refusal is reported without reading the photo", async () => {
    sendOutboxVerdict.mockResolvedValue(formFail("Waiting for its author to sign in.", WAIT_FOR_AUTHOR));
    await expect(sendOutboxItem(item)).rejects.toThrow("explained");
    expect(explainSendFailure).toHaveBeenCalledWith(item, expect.any(Error), { checkPhoto: false });
  });

  it("sends the item's author with it", async () => {
    sendOutboxVerdict.mockResolvedValue({ success: true });
    expect(await sendOutboxItem(item)).toEqual({ ok: true });
    expect((sendOutboxVerdict.mock.calls[0][0] as FormData).get("userId")).toBe("u1");
  });

  it("rejects, so the item waits, when the server is signed in as someone else", async () => {
    sendOutboxVerdict.mockResolvedValue({ success: false, errors: { _: ["Waiting for its author to sign in."] }, code: "wait-for-author" });
    await expect(sendOutboxItem(item)).rejects.toThrow();
  });

  it("marks any other refusal as failed", async () => {
    sendOutboxVerdict.mockResolvedValue({ success: false, errors: { _: ["That snack is gone."] } });
    expect(await sendOutboxItem(item)).toEqual({ ok: false, retry: false, message: "That snack is gone." });
  });

  it("sends Skipped as a flag and no score", async () => {
    sendOutboxVerdict.mockResolvedValue({ success: true });
    await sendOutboxItem({ ...item, score: null, comment: "" });
    const fd = sendOutboxVerdict.mock.calls[0][0] as FormData;
    expect(fd.get("skipped")).toBe("1");
    expect(fd.has("score")).toBe(false);
  });

  it("sends a score with no flag", async () => {
    sendOutboxVerdict.mockResolvedValue({ success: true });
    await sendOutboxItem(item);
    const fd = sendOutboxVerdict.mock.calls[0][0] as FormData;
    expect(fd.get("score")).toBe("7");
    expect(fd.has("skipped")).toBe(false);
  });

  it("sends a new Snack's Skipped as a flag and no score", async () => {
    sendOutboxSnack.mockReset().mockResolvedValue({ success: true });
    await sendOutboxItem(snackItem);
    const fd = sendOutboxSnack.mock.calls[0][0] as FormData;
    expect(fd.get("skipped")).toBe("1");
    expect(fd.has("score")).toBe(false);
  });

  it("sends an Unplanned Item with its place", async () => {
    sendOutboxUnplanned.mockReset().mockResolvedValue({ success: true });
    const place = { address: "Soi 38", lat: 13.72, lng: 100.58, placeId: "pl1", countryCode: "th" };
    expect(await sendOutboxItem({ ...unplannedItem, item: { ...unplannedItem.item, stopId: "st1", place } })).toEqual({ ok: true });
    const fd = sendOutboxUnplanned.mock.calls[0][0] as FormData;
    expect(Object.fromEntries(fd.entries())).toEqual({
      tripId: "t1",
      id: "u1-item",
      userId: "u1",
      date: "2026-12-09",
      title: "Street parade",
      stopId: "st1",
      address: "Soi 38",
      lat: "13.72",
      lng: "100.58",
      placeId: "pl1",
      countryCode: "th",
    });
  });

  it("sends an Unplanned Item with no place, and no place fields at all", async () => {
    sendOutboxUnplanned.mockReset().mockResolvedValue({ success: true });
    await sendOutboxItem(unplannedItem);
    const fd = sendOutboxUnplanned.mock.calls[0][0] as FormData;
    expect(Object.fromEntries(fd.entries())).toEqual({
      tripId: "t1",
      id: "u1-item",
      userId: "u1",
      date: "2026-12-09",
      title: "Street parade",
      stopId: "",
    });
  });
});
