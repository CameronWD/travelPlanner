import { failureReason } from "@/lib/outbox/failure-reason";
import type { OutboxItem } from "@/lib/outbox/types";

export const UNREADABLE_PHOTO = "This phone can’t read the photo any more.";

const reported = new Set<string>();

async function readable(blob: Blob): Promise<boolean> {
  try {
    await blob.slice(0, 1).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

function describeBlob(label: string, blob: Blob | null | undefined, state: boolean | null): string {
  if (!blob) return `${label}: none`;
  return `${label}: ${blob.size} bytes, ${state === null ? "not checked" : state ? "readable" : "unreadable"}`;
}

export async function explainSendFailure(item: OutboxItem, error: unknown, opts: { checkPhoto?: boolean } = {}): Promise<Error> {
  const photo = item.kind === "verdict" ? null : item.photo;
  const check = (opts.checkPhoto ?? true) && photo !== null;
  const fileReadable = check ? await readable(photo.file) : null;
  const smallReadable = check && photo.small ? await readable(photo.small) : null;
  const unreadable = fileReadable === false || smallReadable === false;

  const explained = unreadable ? new Error(UNREADABLE_PHOTO) : error instanceof Error ? error : new Error(failureReason(error));
  const reason = failureReason(explained);

  const key = `${item.id}:${reason}`;
  if (!reported.has(key)) {
    reported.add(key);
    const stack = [
      `kind: ${item.kind}`,
      `attempts: ${item.attempts}`,
      `error: ${error instanceof Error ? `${error.name}: ${error.message}` : failureReason(error)}`,
      describeBlob("photo", photo?.file, fileReadable),
      describeBlob("small", photo?.small, smallReadable),
      `online: ${navigator.onLine}`,
    ].join("\n");
    fetch("/api/client-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ message: `Outbox send failed: ${reason}`, route: window.location.pathname, stack }),
    }).catch(() => {});
  }
  return explained;
}
