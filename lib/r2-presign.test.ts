import { afterEach, describe, expect, it, vi } from "vitest";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { presignR2Get, type R2PresignInput } from "./r2-presign";

const BASE = {
  accountId: "acct123",
  bucket: "trip-files",
  accessKeyId: "AKIAFAKEFAKEFAKEFAKE",
  secretAccessKey: "fake-secret-fake-secret-fake-secret",
};

function oracle(i: R2PresignInput): Promise<string> {
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${i.accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: { accessKeyId: i.accessKeyId, secretAccessKey: i.secretAccessKey },
  });
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: i.bucket,
      Key: i.key,
      ResponseContentType: i.contentType,
      ResponseContentDisposition: i.contentDisposition,
      ResponseCacheControl: i.cacheControl,
    }),
    { expiresIn: i.expiresIn, signingDate: i.signingDate },
  );
}

const KEYS = [
  "trips/t1/uid-a.png",
  "trips/t 1/a b.jpg",
  "trips/t1/a+b.jpg",
  "trips/t1/a!*'()b.png",
  "trips/t1/café-旅.webp",
  "trips/t1/100%.png",
  "trips/t1/a=b&c.png",
  "trips/t1/a~b_c-d.e.png",
  "trips/t1//double.png",
];

const OPTIONS: Record<string, Partial<R2PresignInput>> = {
  none: {},
  contentType: { contentType: "image/png" },
  all: {
    contentType: "image/png",
    contentDisposition: 'inline; filename="a b.png"',
    cacheControl: "private, max-age=3600",
  },
  rfc5987: { contentDisposition: "attachment; filename*=UTF-8''caf%C3%A9.pdf" },
};

const EXPIRES = [300, 172800];
const DATES = ["2026-12-06T00:00:00.000Z", "2027-01-01T23:59:59.999Z"];

const MATRIX = KEYS.flatMap((key) =>
  Object.entries(OPTIONS).flatMap(([optName, opts]) =>
    EXPIRES.flatMap((expiresIn) =>
      DATES.map((date) => [`${key} | ${optName} | ${expiresIn} | ${date}`, { ...BASE, key, expiresIn, signingDate: new Date(date), ...opts }] as const),
    ),
  ),
);

describe("presignR2Get matches the SDK's getSignedUrl", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(MATRIX)("%s", async (_name, input) => {
    expect(presignR2Get(input)).toBe(await oracle(input));
  });

  it("signs with the current time when signingDate is omitted", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T15:04:05.678Z"));
    const input = { ...BASE, key: "trips/t1/uid-a.png", expiresIn: 300, contentType: "image/png" };
    const url = presignR2Get(input);
    expect(url).toContain("X-Amz-Date=20261211T150405Z");
    expect(url).toBe(await oracle(input));
  });

  it("gives the same URL on every call for a given signingDate", () => {
    const input = { ...BASE, key: "trips/t1/uid-a.png", expiresIn: 300, signingDate: new Date(DATES[0]) };
    expect(presignR2Get(input)).toBe(presignR2Get(input));
  });
});
