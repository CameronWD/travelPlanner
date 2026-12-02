import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import {
  backfillJournalSmall,
  journalSmallCandidateWhere,
  journalSmallKeyFor,
  type BackfillJournalSmallDeps,
} from "./backfill-journal-small-run";

const jpeg = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#c33" } }).jpeg().toBuffer();

function setup(rows: { id: string; storageKey: string }[], blobs: Map<string, Buffer>, updateCount = 1, updateError?: Error) {
  const findMany = vi.fn(async () => rows);
  const updateMany = vi.fn(async () => {
    if (updateError) throw updateError;
    return { count: updateCount };
  });
  const scheduleBlobDeletion = vi.fn(async () => undefined);
  const save = vi.fn(async () => undefined);
  const read = vi.fn(async (k: string) => blobs.get(k) ?? null);
  const log = vi.fn();
  const deps = { db: { attachment: { findMany, updateMany } }, storage: { read, save }, scheduleBlobDeletion, dryRun: false, log };
  return { findMany, updateMany, save, scheduleBlobDeletion, deps: deps as unknown as BackfillJournalSmallDeps };
}

describe("journalSmallKeyFor", () => {
  it("appends -sm to the storage key", () => {
    expect(journalSmallKeyFor("trips/t1/photo.jpg")).toBe("trips/t1/photo.jpg-sm");
  });
});

describe("backfillJournalSmall", () => {
  it("selects only Journal image photos with a blob and no small copy", async () => {
    const { findMany, deps } = setup([], new Map());
    await backfillJournalSmall(deps);
    expect(findMany).toHaveBeenCalledWith({ where: journalSmallCandidateWhere, select: { id: true, storageKey: true } });
    expect(journalSmallCandidateWhere).toEqual({
      targetType: "JOURNAL",
      smallKey: null,
      storageKey: { not: null },
      mime: { startsWith: "image/" },
    });
  });

  it("saves a WebP at `${storageKey}-sm` and guards the update on the unchanged row", async () => {
    const { save, updateMany, deps } = setup([{ id: "a1", storageKey: "k/a" }], new Map([["k/a", await jpeg(1200, 800)]]));
    const r = await backfillJournalSmall(deps);
    expect(save).toHaveBeenCalledWith("k/a-sm", expect.any(Buffer), "image/webp");
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: "a1", storageKey: "k/a", smallKey: null },
      data: { smallKey: "k/a-sm" },
    });
    expect(r).toEqual({ scanned: 1, made: 1, skipped: 0, failed: 0 });
  });

  it("writes nothing on a dry run", async () => {
    const { save, updateMany, deps } = setup([{ id: "a1", storageKey: "k/a" }], new Map([["k/a", await jpeg(600, 400)]]));
    const r = await backfillJournalSmall({ ...deps, dryRun: true });
    expect(save).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
    expect(r.made).toBe(1);
  });

  it("skips a GIF, fails a missing or undecodable blob, and skips a row changed mid-run", async () => {
    const blobs = new Map([
      ["k/gif", Buffer.from("GIF89a-rest")],
      ["k/bad", Buffer.from("not an image")],
    ]);
    const { deps } = setup(
      [
        { id: "g", storageKey: "k/gif" },
        { id: "m", storageKey: "k/missing" },
        { id: "b", storageKey: "k/bad" },
      ],
      blobs,
    );
    expect(await backfillJournalSmall(deps)).toEqual({ scanned: 3, made: 0, skipped: 1, failed: 2 });

    const raced = setup([{ id: "a1", storageKey: "k/a" }], new Map([["k/a", await jpeg(600, 400)]]), 0);
    expect(await backfillJournalSmall(raced.deps)).toMatchObject({ made: 0, skipped: 1 });
    expect(raced.scheduleBlobDeletion).toHaveBeenCalledWith(["k/a-sm"]);
  });

  it("schedules the saved small copy for deletion when the update throws", async () => {
    const failing = setup([{ id: "a1", storageKey: "k/a" }], new Map([["k/a", await jpeg(600, 400)]]), 1, new Error("db down"));
    expect(await backfillJournalSmall(failing.deps)).toMatchObject({ made: 0, failed: 1 });
    expect(failing.scheduleBlobDeletion).toHaveBeenCalledWith(["k/a-sm"]);
  });

  it("does not schedule any deletion when the update succeeds", async () => {
    const ok = setup([{ id: "a1", storageKey: "k/a" }], new Map([["k/a", await jpeg(600, 400)]]));
    await backfillJournalSmall(ok.deps);
    expect(ok.scheduleBlobDeletion).not.toHaveBeenCalled();
  });
});
