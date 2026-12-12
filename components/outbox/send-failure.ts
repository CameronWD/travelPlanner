import { failureReason } from "@/lib/outbox/failure-reason";
import type { OutboxItem } from "@/lib/outbox/types";

export const UNREADABLE_PHOTO = "This phone can’t read the photo any more.";

export const PHOTO_CHECK_TIMEOUT_MS = 3_000;

const reported = new Set<string>();

type PhotoState = "readable" | "unreadable" | "check timed out";

async function checkBlob(blob: Blob): Promise<PhotoState> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<PhotoState>((resolve) => {
    timer = setTimeout(() => resolve("check timed out"), PHOTO_CHECK_TIMEOUT_MS);
  });
  const reads = (async (): Promise<PhotoState> => {
    try {
      await blob.slice(0, 1).arrayBuffer();
      if (blob.size > 1) await blob.slice(blob.size - 1, blob.size).arrayBuffer();
      return "readable";
    } catch {
      return "unreadable";
    }
  })();
  try {
    return await Promise.race([reads, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

function describeBlob(label: string, blob: Blob | null | undefined, state: PhotoState | null): string {
  if (!blob) return `${label}: none`;
  return `${label}: ${blob.size} bytes, ${state ?? "not checked"}`;
}

export async function explainSendFailure(item: OutboxItem, error: unknown, opts: { checkPhoto?: boolean } = {}): Promise<Error> {
  const photo = item.kind === "verdict" ? null : item.photo;
  const check = (opts.checkPhoto ?? true) && photo !== null;
  const fileState = check ? await checkBlob(photo.file) : null;
  const smallState = check && photo.small ? await checkBlob(photo.small) : null;
  const unreadable = fileState === "unreadable" || smallState === "unreadable";

  const explained = unreadable ? new Error(UNREADABLE_PHOTO) : error instanceof Error ? error : new Error(failureReason(error));
  const reason = failureReason(explained);

  const key = `${item.id}:${reason}`;
  if (!reported.has(key)) {
    reported.add(key);
    const stack = [
      `reason: ${reason}`,
      `kind: ${item.kind}`,
      `attempts: ${item.attempts}`,
      `error: ${error instanceof Error ? `${error.name}: ${error.message}` : failureReason(error)}`,
      describeBlob("photo", photo?.file, fileState),
      describeBlob("small", photo?.small, smallState),
      `online: ${navigator.onLine}`,
    ].join("\n");
    fetch("/api/client-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ message: `Outbox send failed: ${reason}`, route: window.location.pathname, stack }),
    }).catch(() => {
      reported.delete(key);
    });
  }
  return explained;
}
