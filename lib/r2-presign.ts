import { createHash, createHmac } from "node:crypto";

export interface R2PresignInput {
  accountId: string;
  bucket: string;
  key: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresIn: number;
  signingDate?: Date;
  contentType?: string;
  contentDisposition?: string;
  cacheControl?: string;
}

const MAX_EXPIRES_IN = 604800;

function escape(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function queryString(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${escape(k)}=${escape(params[k])}`)
    .join("&");
}

export function presignR2Get(i: R2PresignInput): string {
  if (i.expiresIn > MAX_EXPIRES_IN) {
    throw new Error(
      "Signature version 4 presigned URLs must have an expiration date less than one week in the future",
    );
  }
  const host = `${i.accountId}.r2.cloudflarestorage.com`;
  const path = `/${i.bucket}/${i.key.split("/").map(escape).join("/")}`;
  const amzDate = (i.signingDate ?? new Date()).toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/auto/s3/aws4_request`;

  const params: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD",
    "X-Amz-Credential": `${i.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(i.expiresIn),
    "X-Amz-SignedHeaders": "host",
    "x-amz-checksum-mode": "ENABLED",
    "x-id": "GetObject",
  };
  if (i.contentType !== undefined) params["response-content-type"] = i.contentType;
  if (i.contentDisposition !== undefined) params["response-content-disposition"] = i.contentDisposition;
  if (i.cacheControl !== undefined) params["response-cache-control"] = i.cacheControl;

  const canonicalRequest = ["GET", path, queryString(params), `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    createHash("sha256").update(canonicalRequest, "utf8").digest("hex"),
  ].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${i.secretAccessKey}`, day), "auto"), "s3"), "aws4_request");
  params["X-Amz-Signature"] = hmac(signingKey, stringToSign).toString("hex");

  return `https://${host}${path}?${queryString(params)}`;
}
