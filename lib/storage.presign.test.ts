import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("@aws-sdk/s3-request-presigner", () => {
  throw new Error("an R2 presign must not load @aws-sdk/s3-request-presigner");
});
vi.mock("@aws-sdk/client-s3", () => {
  throw new Error("an R2 presign must not load @aws-sdk/client-s3");
});

/**
 * Presigned-URL shape against the R2 endpoint, using the real signer
 * (lib/r2-presign.ts, pure crypto — no network). Both SDK modules throw on
 * load here: an R2 presign must not touch them.
 *
 * It pins the properties R2 requires of a
 * presigned GET: SigV4, path-style URL on the account endpoint, and the
 * response-header overrides carried as signed query params. It cannot prove
 * R2 accepts the signature — scripts/verify-r2-presign.ts does that against
 * a real bucket.
 */

const R2_ENV: Record<string, string> = {
  STORAGE_DRIVER: "r2",
  CLOUDFLARE_ACCOUNT_ID: "acct123",
  R2_BUCKET_NAME: "trip-files",
  R2_ACCESS_KEY_ID: "AKIAFAKEFAKEFAKEFAKE",
  R2_SECRET_ACCESS_KEY: "fake-secret-fake-secret-fake-secret",
};
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = {};
  for (const [k, v] of Object.entries(R2_ENV)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
});

afterEach(() => {
  for (const k of Object.keys(R2_ENV)) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("presignDownload (R2 driver, real signer)", () => {
  it("produces a SigV4 path-style URL on the R2 endpoint with signed response-header overrides", async () => {
    const { getStorage } = await import("./storage");
    const url = await getStorage().presignDownload("trips/t1/uid-a.png", {
      expiresIn: 300,
      contentType: "image/png",
      contentDisposition: 'inline; filename="a.png"',
      cacheControl: "private, max-age=3600",
    });

    expect(url).not.toBeNull();
    const u = new URL(url!);

    // R2's S3 API lives on the account endpoint; the client is configured
    // path-style, so bucket + key are the path.
    expect(u.host).toBe("acct123.r2.cloudflarestorage.com");
    expect(u.pathname).toBe("/trip-files/trips/t1/uid-a.png");

    // R2 only accepts SigV4 presigned URLs.
    expect(u.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(u.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(u.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(u.searchParams.get("X-Amz-Credential")).toContain("/auto/s3/aws4_request");

    // Response-header overrides ride along as signed query params.
    expect(u.searchParams.get("response-content-type")).toBe("image/png");
    expect(u.searchParams.get("response-content-disposition")).toBe('inline; filename="a.png"');
    expect(u.searchParams.get("response-cache-control")).toBe("private, max-age=3600");
  });

  it("loads no AWS SDK module to sign an R2 URL", async () => {
    const { getStorage } = await import("./storage");
    const url = await getStorage().presignDownload("trips/t1/uid-a.png", { expiresIn: 300 });
    expect(url).toMatch(/^https:\/\/acct123\.r2\.cloudflarestorage\.com\/trip-files\/trips\/t1\/uid-a\.png\?/);
  });

  it("gives the identical URL for the same signingDate, and a different one for another day", async () => {
    const { getStorage } = await import("./storage");
    const { PHOTO_OBJECT_CACHE_CONTROL } = await import("./attachment-serve");
    const opts = (signingDate: Date) => ({
      expiresIn: 172800,
      signingDate,
      contentType: "image/webp",
      cacheControl: PHOTO_OBJECT_CACHE_CONTROL,
    });
    const day = new Date("2026-12-06T00:00:00.000Z");

    const a = await getStorage().presignDownload("trips/t/a.webp", opts(day));
    await new Promise((r) => setTimeout(r, 1100));
    const b = await getStorage().presignDownload("trips/t/a.webp", opts(day));
    const next = await getStorage().presignDownload(
      "trips/t/a.webp",
      opts(new Date("2026-12-07T00:00:00.000Z")),
    );

    expect(a).toBe(b);
    expect(a).toContain("X-Amz-Date=20261206T000000Z");
    expect(next).not.toBe(a);
  });
});
