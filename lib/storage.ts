/**
 * Storage abstraction for file uploads.
 *
 * Local dev (STORAGE_DRIVER unset or "local"):
 *   Files are written to `.uploads/<key>` at the repo root. The directory is
 *   git-ignored and created on demand.
 *
 * Production wiring (STORAGE_DRIVER="r2" or "s3"):
 *   The production S3-compatible driver IS implemented in `makeS3Storage` below.
 *   To use it, set STORAGE_DRIVER to "r2" or "s3" and supply the credentials
 *   listed for the chosen driver — no code changes required.
 *
 *   For R2 you need:
 *     CLOUDFLARE_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *   For S3 you need:
 *     AWS_REGION, S3_BUCKET_NAME, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
 *
 *   The serve routes (app/api/attachments/[id], app/api/trips/[tripId]/cover)
 *   redirect to a presigned URL when the driver supports it (S3/R2), falling
 *   back to streaming bytes via `read()` (local disk). `read()` also stays for
 *   the seed scripts. A save for offline (`?offline=1`) never redirects: it
 *   streams through `readStream()` on either driver (spec 2026-11-17 §A2).
 */

import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
// Type-only: the SDK itself loads on the first S3/R2 call (spec 2026-10-06
// §X, same pattern as lib/ai.ts anthropicClient), so local-disk dev and every
// route that never touches storage skip ~1 MB of SDK at cold start.
import type { S3Client, S3ClientConfig } from "@aws-sdk/client-s3";
import { ATTACHMENT_MIMES } from "@/lib/attachment-mimes";
import { presignR2Get } from "@/lib/r2-presign";

// ---------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------

/** Response-header overrides baked into a presigned download URL's signature. */
interface PresignDownloadOptions {
  /** Seconds until the URL stops accepting new requests. */
  expiresIn: number;
  /** Signing time; the same value gives the same URL. Defaults to now. */
  signingDate?: Date;
  /** Value for the object response's Content-Type header. */
  contentType?: string;
  /** Value for the object response's Content-Disposition header. */
  contentDisposition?: string;
  /** Value for the object response's Cache-Control header. */
  cacheControl?: string;
}

export interface Storage {
  /** Persist `data` under `key`. Creates intermediate directories as needed. */
  save(key: string, data: Buffer | Uint8Array, mime: string): Promise<void>;
  /** Remove the object at `key`. No-op if it doesn't exist. */
  delete(key: string): Promise<void>;
  /** Return the raw bytes for `key`, or null if not found. */
  read(key: string): Promise<Buffer | null>;
  /** Stream the bytes for `key` without buffering them, or null if not found. */
  readStream(key: string): Promise<ReadableStream<Uint8Array> | null>;
  /**
   * Return a short-lived presigned GET URL for `key`, or null when this
   * driver cannot presign (local disk). Callers MUST handle null by falling
   * back to `read()` — serving bytes through the function — so local dev
   * keeps working without object storage.
   *
   * Presigning does not check existence: a URL for a missing key is returned
   * and 404s at the storage host when followed.
   */
  presignDownload(
    key: string,
    opts: PresignDownloadOptions,
  ): Promise<string | null>;
  /**
   * Copy the object at `srcKey` to `destKey` without a read/save round trip
   * through the caller. Used to duplicate an Item's photo onto a scheduled
   * copy of the trip. Throws if `srcKey` does not exist.
   */
  copy(srcKey: string, destKey: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Local-disk implementation (dev)
// ---------------------------------------------------------------------------

/** Absolute path to the uploads root at the repo root. */
function uploadsRoot(): string {
  // process.cwd() is the repo root in Next.js / test environments.
  return path.join(process.cwd(), ".uploads");
}

/**
 * Resolve `key` to an absolute path and assert it stays INSIDE the uploads
 * root. Defence-in-depth: even if a malicious/corrupted key contains `..`,
 * it can never escape `.uploads/`. Throws on containment violation.
 */
function resolveWithinUploads(key: string): string {
  const root = uploadsRoot();
  const dest = path.resolve(root, key);
  if (dest !== root && !dest.startsWith(root + path.sep)) {
    throw new Error("Storage key escapes the uploads root");
  }
  return dest;
}

const localDiskStorage: Storage = {
  async save(key, data) {
    const dest = resolveWithinUploads(key);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, data);
  },

  async delete(key) {
    const dest = resolveWithinUploads(key);
    await fs.rm(dest, { force: true });
  },

  async read(key) {
    const dest = resolveWithinUploads(key);
    try {
      return await fs.readFile(dest);
    } catch (err: unknown) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as NodeJS.ErrnoException).code === "ENOENT"
      ) {
        return null;
      }
      throw err;
    }
  },

  async readStream(key) {
    const dest = resolveWithinUploads(key);
    // Opened first so a missing file is a null here, not an error event mid-response.
    let handle: fs.FileHandle;
    try {
      handle = await fs.open(dest);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
    return Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>;
  },

  // Local disk has no presigning equivalent (there is no storage host for
  // the browser to fetch from). Explicit null → callers stream via read().
  async presignDownload() {
    return null;
  },

  async copy(srcKey, destKey) {
    const src = resolveWithinUploads(srcKey);
    const dest = resolveWithinUploads(destKey);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(src, dest);
  },
};

// ---------------------------------------------------------------------------
// S3-compatible implementation (production: Cloudflare R2 or AWS S3)
// ---------------------------------------------------------------------------

/** Read a required env var or throw a clear, actionable error. */
function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `Storage misconfigured: environment variable ${name} is required for the selected STORAGE_DRIVER. See lib/storage.ts and docs/DEPLOY.md.`,
    );
  }
  return v;
}

/** True for the S3/R2 "object does not exist" error shapes. */
function isNotFound(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    e.name === "NoSuchKey" ||
    e.name === "NotFound" ||
    e.Code === "NoSuchKey" ||
    e.$metadata?.httpStatusCode === 404
  );
}

/**
 * Build an S3-compatible Storage for the given driver from env vars.
 *   - "r2": Cloudflare R2. Endpoint derived from the account id; region "auto".
 *   - "s3": AWS S3. Region from AWS_REGION; default AWS endpoint.
 * Env vars are read now (a misconfiguration throws from getStorage(), as
 * before); the SDK and the client are created on the first call.
 */
function makeS3Storage(driver: "r2" | "s3"): Storage {
  let config: S3ClientConfig;
  let bucket: string;
  let r2: { accountId: string; accessKeyId: string; secretAccessKey: string } | null = null;

  if (driver === "r2") {
    const accountId = requireEnv("CLOUDFLARE_ACCOUNT_ID");
    bucket = requireEnv("R2_BUCKET_NAME");
    const credentials = {
      accessKeyId: requireEnv("R2_ACCESS_KEY_ID"),
      secretAccessKey: requireEnv("R2_SECRET_ACCESS_KEY"),
    };
    r2 = { accountId, ...credentials };
    config = {
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      forcePathStyle: true,
      credentials,
    };
  } else {
    bucket = requireEnv("S3_BUCKET_NAME");
    config = {
      region: requireEnv("AWS_REGION"),
      credentials: {
        accessKeyId: requireEnv("AWS_ACCESS_KEY_ID"),
        secretAccessKey: requireEnv("AWS_SECRET_ACCESS_KEY"),
      },
    };
  }

  // One shared import promise: vitest 4 hands a second *concurrent* import()
  // of a vi.mock'd module the real SDK, and one promise is all Node needs.
  let sdkPromise: Promise<typeof import("@aws-sdk/client-s3")> | null = null;
  const sdk = () => (sdkPromise ??= import("@aws-sdk/client-s3"));
  let clientPromise: Promise<S3Client> | null = null;
  const getClient = () => (clientPromise ??= sdk().then(({ S3Client }) => new S3Client(config)));

  return {
    async save(key, data, mime) {
      const [{ PutObjectCommand }, client] = await Promise.all([sdk(), getClient()]);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: Buffer.isBuffer(data) ? data : Buffer.from(data),
          ContentType: mime,
        }),
      );
    },

    async delete(key) {
      // S3/R2 DeleteObject is idempotent — deleting a missing key succeeds.
      const [{ DeleteObjectCommand }, client] = await Promise.all([sdk(), getClient()]);
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },

    async read(key) {
      const [{ GetObjectCommand }, client] = await Promise.all([sdk(), getClient()]);
      try {
        const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (!res.Body) return null;
        const bytes = await res.Body.transformToByteArray();
        return Buffer.from(bytes);
      } catch (err: unknown) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },

    async readStream(key) {
      const [{ GetObjectCommand }, client] = await Promise.all([sdk(), getClient()]);
      try {
        const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (!res.Body) return null;
        return res.Body.transformToWebStream();
      } catch (err: unknown) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },

    async presignDownload(key, opts) {
      // The Response* params are part of the signature, so the values the
      // serve routes decide on (MIME, disposition, caching) can't be
      // tampered with by whoever holds the URL. R2 supports SigV4 presigned
      // GETs and these response-header overrides via its S3-compatible API.
      // R2 signs without the SDK (~70ms of CPU to load on a cold start);
      // lib/r2-presign.test.ts pins its output to the SDK's byte for byte.
      if (r2) {
        return presignR2Get({ ...r2, bucket, key, ...opts });
      }
      const [{ GetObjectCommand }, { getSignedUrl }, client] = await Promise.all([
        sdk(),
        import("@aws-sdk/s3-request-presigner"),
        getClient(),
      ]);
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentType: opts.contentType,
          ResponseContentDisposition: opts.contentDisposition,
          ResponseCacheControl: opts.cacheControl,
        }),
        { expiresIn: opts.expiresIn, signingDate: opts.signingDate },
      );
    },

    async copy(srcKey, destKey) {
      const [{ CopyObjectCommand }, client] = await Promise.all([sdk(), getClient()]);
      await client.send(
        new CopyObjectCommand({
          Bucket: bucket,
          CopySource: `${bucket}/${srcKey}`,
          Key: destKey,
        }),
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Returns the appropriate Storage impl based on the STORAGE_DRIVER env var.
 *   - unset / "local" → local-disk (`.uploads/`)
 *   - "r2" / "s3"     → S3-compatible implementation via `makeS3Storage`; requires the relevant env vars listed in the file-level docblock
 */
export function getStorage(): Storage {
  const driver = process.env.STORAGE_DRIVER ?? "local";
  if (driver === "local") {
    // Vercel's disk is ephemeral: uploads would vanish. Checked on use, never
    // at import, so `next build` (which imports route modules) cannot trip it.
    if (process.env.VERCEL_ENV === "production") {
      throw new Error("STORAGE_DRIVER is local on Vercel production. Set STORAGE_DRIVER=r2.");
    }
    return localDiskStorage;
  }
  if (driver === "r2") {
    return makeS3Storage("r2");
  }
  if (driver === "s3") {
    return makeS3Storage("s3");
  }
  throw new Error(`Unknown STORAGE_DRIVER="${driver}". Use "local", "r2", or "s3".`);
}

// ---------------------------------------------------------------------------
// Pure helpers (testable, no I/O)
// ---------------------------------------------------------------------------

/** Characters that are safe to keep in a storage key path component. */
const SAFE_FILENAME_RE = /[^a-zA-Z0-9._-]/g;

/**
 * Sanitise a user-supplied filename so it's safe to embed in a storage key.
 * Strips path separators and any character outside [a-zA-Z0-9._-].
 */
export function sanitiseFilename(filename: string): string {
  // Strip any path component the client might have included.
  const base = path.basename(filename.trim());
  const sanitised = base.replace(SAFE_FILENAME_RE, "_");
  // If the sanitised result is empty or all underscores (e.g. input was "   ")
  // fall back to a safe literal.
  return sanitised.replace(/_+/g, "_").replace(/^_+$/, "") || "file";
}

/**
 * Generate a collision-resistant storage key for a new attachment.
 *
 * Shapes:
 *   - `trips/<tripId>/<uuid>-<safeFilename>`   (trip-scoped)
 *   - `globes/<globeId>/<uuid>-<safeFilename>` (globe-scoped)
 *   - `users/<userId>/<uuid>-<safeFilename>`   (user-scoped — Profile photo)
 *
 * @param scope    The owner scope: `{ trip: string }`, `{ globe: string }`, or `{ user: string }`.
 * @param uniqueId A collision-resistant id, e.g. the Attachment.id (cuid) or
 *                 crypto.randomUUID(). Do NOT pass user-supplied input here.
 * @param filename The original filename from the upload (will be sanitised).
 */
export function generateKey(
  scope: { trip: string } | { globe: string } | { user: string },
  uniqueId: string,
  filename: string,
): string {
  const safe = sanitiseFilename(filename);
  const prefix =
    "trip" in scope
      ? `trips/${scope.trip}`
      : "globe" in scope
        ? `globes/${scope.globe}`
        : `users/${scope.user}`;
  return `${prefix}/${uniqueId}-${safe}`;
}

// ---------------------------------------------------------------------------
// Upload validation
// ---------------------------------------------------------------------------

/** MIME types that are allowed for upload. */
const ALLOWED_MIMES = new Set<string>(ATTACHMENT_MIMES);

/** Maximum upload size: 10 MiB. */
export const MAX_BYTES = 10 * 1024 * 1024;

type ValidateUploadOk = { ok: true };
type ValidateUploadError = { ok: false; error: string };
export type ValidateUploadResult = ValidateUploadOk | ValidateUploadError;

/**
 * Validate an upload against the MIME allowlist and size limit.
 * Pure: no I/O, fully testable.
 */
export function validateUpload(opts: {
  mime: string;
  size: number;
}): ValidateUploadResult {
  if (!ALLOWED_MIMES.has(opts.mime)) {
    return {
      ok: false,
      error: `File type "${opts.mime}" is not allowed. Accepted types: images (PNG, JPEG, WebP, GIF), PDF, plain text.`,
    };
  }
  if (opts.size > MAX_BYTES) {
    const mb = (MAX_BYTES / 1024 / 1024).toFixed(0);
    return {
      ok: false,
      error: `File is too large. Maximum allowed size is ${mb} MB.`,
    };
  }
  return { ok: true };
}
