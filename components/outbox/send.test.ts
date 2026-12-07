import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboxItem } from "@/lib/outbox/types";

const sendOutboxVerdict = vi.hoisted(() => vi.fn());
vi.mock("@/server/actions/outbox", () => ({ sendOutboxSnack: vi.fn(), sendOutboxJournal: vi.fn(), sendOutboxVerdict }));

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

describe("sendOutboxItem", () => {
  beforeEach(() => sendOutboxVerdict.mockReset());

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
});
