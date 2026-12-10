import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// serveAttachment (extracted from app/api/attachments/[id]/route.ts, Task 20)
// is exercised end-to-end by app/api/serve-route-caching.test.ts through the
// private route. These tests cover it directly, in particular the
// `cacheControl` override it accepts. Both photo routes now use the same
// daily-stable presign window, so the override is not needed by either.

const { presignDownloadMock, readMock, readStreamMock } = vi.hoisted(() => ({
  presignDownloadMock: vi.fn(),
  readMock: vi.fn(),
  readStreamMock: vi.fn(),
}));

vi.mock("@/lib/storage", () => ({
  getStorage: () => ({
    save: vi.fn(),
    delete: vi.fn(),
    read: readMock,
    readStream: readStreamMock,
    presignDownload: presignDownloadMock,
  }),
}));

import { serveAttachment } from "./attachment-serve";

const attachment = () => ({
  filename: "photo.jpg",
  mime: "image/jpeg",
  storageKey: "trips/t1/photo.jpg",
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("serveAttachment", () => {
  it("404s (no-store) when there is no storage key", async () => {
    const res = await serveAttachment({ ...attachment(), storageKey: null });
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(presignDownloadMock).not.toHaveBeenCalled();
  });

  describe("with the clock pinned", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-06T14:00:00Z"));
    });
    afterEach(() => vi.useRealTimers());

    it("presigns at the start of the UTC day for two days, with an immutable object Cache-Control", async () => {
      presignDownloadMock.mockResolvedValue("https://signed.example/photo.jpg");
      await serveAttachment(attachment());
      expect(presignDownloadMock).toHaveBeenCalledWith(
        "trips/t1/photo.jpg",
        expect.objectContaining({
          signingDate: new Date("2026-12-06T00:00:00Z"),
          expiresIn: 172800,
          cacheControl: "private, max-age=86400, immutable",
        }),
      );
    });

    it("caches the 302 until the next UTC midnight, regardless of the override", async () => {
      presignDownloadMock.mockResolvedValue("https://signed.example/photo.jpg");
      const res = await serveAttachment(attachment(), { cacheControl: "private, max-age=300" });
      expect(res.status).toBe(302);
      expect(res.headers.get("Cache-Control")).toBe("private, max-age=36000");
    });
  });

  describe("cdnCache (Vercel's CDN keeps the redirect)", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-06T14:00:00Z"));
    });
    afterEach(() => vi.useRealTimers());

    it("caps the CDN and browser max-age at an hour, with nothing private, when midnight is further off", async () => {
      presignDownloadMock.mockResolvedValue("https://signed.example/photo.jpg");
      const res = await serveAttachment(attachment(), { cdnCache: true });
      expect(res.status).toBe(302);
      expect(res.headers.get("Cache-Control")).toBe("max-age=3600");
      expect(res.headers.get("Vercel-CDN-Cache-Control")).toBe("max-age=3600");
    });

    it("never goes past UTC midnight when less than an hour is left", async () => {
      vi.setSystemTime(new Date("2026-12-06T23:30:00Z"));
      presignDownloadMock.mockResolvedValue("https://signed.example/photo.jpg");
      const res = await serveAttachment(attachment(), { cdnCache: true });
      expect(res.headers.get("Cache-Control")).toBe("max-age=1800");
      expect(res.headers.get("Vercel-CDN-Cache-Control")).toBe("max-age=1800");
    });

    it("leaves it off the 302 without the option", async () => {
      presignDownloadMock.mockResolvedValue("https://signed.example/photo.jpg");
      const res = await serveAttachment(attachment());
      expect(res.headers.get("Vercel-CDN-Cache-Control")).toBeNull();
    });

    it("leaves it off a 404 for a missing storage key, which stays no-store", async () => {
      const res = await serveAttachment({ ...attachment(), storageKey: null }, { cdnCache: true });
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("Vercel-CDN-Cache-Control")).toBeNull();
    });

    it("leaves it off the local-disk 200 and a not-in-storage 404", async () => {
      presignDownloadMock.mockResolvedValue(null);
      readMock.mockResolvedValueOnce(Buffer.from("bytes"));
      const ok = await serveAttachment(attachment(), { cdnCache: true });
      expect(ok.status).toBe(200);
      expect(ok.headers.get("Vercel-CDN-Cache-Control")).toBeNull();
      readMock.mockResolvedValueOnce(null);
      const missing = await serveAttachment(attachment(), { cdnCache: true });
      expect(missing.status).toBe(404);
      expect(missing.headers.get("Cache-Control")).toBe("no-store");
      expect(missing.headers.get("Vercel-CDN-Cache-Control")).toBeNull();
    });
  });

  it("passes an overridden cacheControl through to the presign call", async () => {
    presignDownloadMock.mockResolvedValue("https://signed.example/photo.jpg");
    await serveAttachment(attachment(), { cacheControl: "private, max-age=300" });
    expect(presignDownloadMock).toHaveBeenCalledWith(
      "trips/t1/photo.jpg",
      expect.objectContaining({ cacheControl: "private, max-age=300" }),
    );
  });

  it("applies an overridden cacheControl to the streamed-bytes fallback (no presign)", async () => {
    presignDownloadMock.mockResolvedValue(null);
    readMock.mockResolvedValue(Buffer.from("bytes"));
    const res = await serveAttachment(attachment(), { cacheControl: "private, max-age=300" });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");
  });

  it("defaults the streamed-bytes fallback to 'private, max-age=86400, immutable' with no override", async () => {
    presignDownloadMock.mockResolvedValue(null);
    readMock.mockResolvedValue(Buffer.from("bytes"));
    const res = await serveAttachment(attachment());
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=86400, immutable");
  });

  it("404s (no-store) when the streamed fallback finds nothing in storage", async () => {
    presignDownloadMock.mockResolvedValue(null);
    readMock.mockResolvedValue(null);
    const res = await serveAttachment(attachment());
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  describe("bytes: true (saved for offline)", () => {
    const streamOf = (text: string) => new Response(text).body!;

    it("bytes:true returns 200 with the body even when the driver can presign", async () => {
      presignDownloadMock.mockResolvedValue("https://signed.example/photo.jpg");
      readStreamMock.mockResolvedValue(streamOf("jpeg-bytes"));
      await serveAttachment(attachment());
      const redirectDisposition = presignDownloadMock.mock.calls[0][1].contentDisposition;
      presignDownloadMock.mockClear();

      const res = await serveAttachment({ ...attachment(), size: 10 }, { bytes: true });

      expect(res.status).toBe(200);
      expect(await res.text()).toBe("jpeg-bytes");
      expect(res.headers.get("Location")).toBeNull();
      expect(res.headers.get("Content-Disposition")).toBe(redirectDisposition);
      expect(presignDownloadMock).not.toHaveBeenCalled();
      expect(readStreamMock).toHaveBeenCalledWith("trips/t1/photo.jpg");
    });

    it("carries the same headers as the streamed fallback, with Content-Length from the stored size", async () => {
      readStreamMock.mockResolvedValue(streamOf("jpeg-bytes"));
      const res = await serveAttachment({ ...attachment(), size: 10 }, { bytes: true, cacheControl: "private, max-age=300" });
      expect(res.headers.get("Content-Type")).toBe("image/jpeg");
      expect(res.headers.get("Content-Length")).toBe("10");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");
    });

    it("leaves Content-Length off when the size is not known", async () => {
      readStreamMock.mockResolvedValue(streamOf("jpeg-bytes"));
      const res = await serveAttachment(attachment(), { bytes: true });
      expect(res.headers.get("Content-Length")).toBeNull();
    });

    it("404s (no-store) when storage has nothing under the key", async () => {
      readStreamMock.mockResolvedValue(null);
      const res = await serveAttachment(attachment(), { bytes: true });
      expect(res.status).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    });
  });
});
