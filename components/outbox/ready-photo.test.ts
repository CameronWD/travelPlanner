import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/image-compress", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/image-compress")>();
  return { ...real, compressImage: vi.fn(), compressJournalSmall: vi.fn() };
});

import { compressImage, compressJournalSmall, oversizeUploadMessage, MAX_BROWSER_UPLOAD_BYTES } from "@/lib/image-compress";
import { readyPhoto, PICKED_PHOTO_UNREADABLE } from "./ready-photo";

const raw = new File([new Uint8Array(4)], "raw.heic", { type: "image/heic" });
const compressed = new File([new Uint8Array([1, 2, 3])], "big.webp", { type: "image/webp" });
const small = new File([new Uint8Array([9, 8])], "small.webp", { type: "image/webp" });

const bytes = async (b: Blob) => Array.from(new Uint8Array(await b.arrayBuffer()));

beforeEach(() => {
  vi.mocked(compressImage).mockReset().mockResolvedValue(compressed);
  vi.mocked(compressJournalSmall).mockReset().mockResolvedValue(small);
});

describe("readyPhoto", () => {
  it("returns the compressed photo and small copy as new in-memory files", async () => {
    const result = await readyPhoto(raw);
    if (typeof result === "string") throw new Error(result);
    expect(result.id).not.toBe("");
    expect(result.name).toBe("big.webp");
    expect(result.type).toBe("image/webp");
    expect(result.file).not.toBe(compressed);
    expect(result.small).not.toBe(small);
    expect(await bytes(result.file)).toEqual([1, 2, 3]);
    expect(await bytes(result.small!)).toEqual([9, 8]);
  });

  it("has no small copy when the compressor gives none", async () => {
    vi.mocked(compressJournalSmall).mockResolvedValue(null);
    const result = await readyPhoto(raw);
    expect(result).toMatchObject({ small: null });
  });

  it("drops a small copy that would push the pair over the limit", async () => {
    const half = new File([new Uint8Array(MAX_BROWSER_UPLOAD_BYTES - 1)], "a.webp", { type: "image/webp" });
    vi.mocked(compressImage).mockResolvedValue(half);
    expect(oversizeUploadMessage(half, small)).not.toBeNull();
    expect(await readyPhoto(raw)).toMatchObject({ small: null });
  });

  it("returns the oversize message when the compressed photo is too big", async () => {
    const big = new File([new Uint8Array(MAX_BROWSER_UPLOAD_BYTES + 1)], "big.webp", { type: "image/webp" });
    vi.mocked(compressImage).mockResolvedValue(big);
    expect(await readyPhoto(raw)).toBe(oversizeUploadMessage(big));
  });

  it("says the phone can't read it when the photo cannot be read back", async () => {
    const unreadable = new File([new Uint8Array(3)], "big.webp", { type: "image/webp" });
    vi.spyOn(unreadable, "arrayBuffer").mockRejectedValue(new Error("NotReadableError"));
    vi.mocked(compressImage).mockResolvedValue(unreadable);
    expect(await readyPhoto(raw)).toBe(PICKED_PHOTO_UNREADABLE);
  });

  it("says the phone can't read it when the small copy cannot be read back", async () => {
    const unreadable = new File([new Uint8Array(3)], "small.webp", { type: "image/webp" });
    vi.spyOn(unreadable, "arrayBuffer").mockRejectedValue(new Error("NotReadableError"));
    vi.mocked(compressJournalSmall).mockResolvedValue(unreadable);
    expect(await readyPhoto(raw)).toBe(PICKED_PHOTO_UNREADABLE);
  });

  it.each([
    ["compressImage", () => vi.mocked(compressImage).mockRejectedValue(new Error("decode"))],
    ["compressJournalSmall", () => vi.mocked(compressJournalSmall).mockRejectedValue(new Error("decode"))],
  ])("says the phone can't read it when %s rejects", async (_name, arrange) => {
    arrange();
    expect(await readyPhoto(raw)).toBe(PICKED_PHOTO_UNREADABLE);
  });
});
