const DAY_MS = 24 * 60 * 60 * 1000;
const PRESIGN_VALID_SECONDS = 2 * 24 * 60 * 60;

export function presignWindow(now: Date): {
  signingDate: Date;
  expiresIn: number;
  redirectCacheControl: string;
  maxAgeSeconds: number;
} {
  const signingDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const secondsToMidnight = Math.max(
    1,
    Math.ceil((signingDate.getTime() + DAY_MS - now.getTime()) / 1000),
  );
  return {
    signingDate,
    expiresIn: PRESIGN_VALID_SECONDS,
    redirectCacheControl: `private, max-age=${secondsToMidnight}`,
    maxAgeSeconds: secondsToMidnight,
  };
}
