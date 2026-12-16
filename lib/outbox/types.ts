export type OutboxStatus = "waiting" | "sending" | "failed" | "sent";

export interface OutboxPhoto {
  id: string;
  file: Blob;
  small: Blob | null;
  name: string;
  type: string;
}

interface Base {
  id: string;
  userId: string;
  tripId: string;
  createdAt: number;
  status: OutboxStatus;
  error: string | null;
  attempts: number;
  nextAttemptAt: number;
  sentAt?: number;
}

export type OutboxItem =
  | (Base & {
      kind: "snack";
      snack: { date: string; name: string; where: string; stopId: string | null };
      photo: OutboxPhoto | null;
      verdict: { score: number | null; comment: string } | null;
    })
  | (Base & { kind: "journal"; date: string; caption: string; hiddenFromShares: boolean; photo: OutboxPhoto })
  | (Base & { kind: "verdict"; snackId: string; score: number | null; comment: string })
  | (Base & {
      kind: "unplanned";
      item: {
        date: string;
        title: string;
        stopId: string | null;
        place: { address: string | null; lat: number; lng: number; placeId: string; countryCode: string | null } | null;
      };
    });

export type UnplannedOutboxItem = Extract<OutboxItem, { kind: "unplanned" }>;

export type SendResult = { ok: true } | { ok: false; retry: false; message: string } | { ok: false; stale: true };

export const UNREADABLE_PHOTO = "This phone can’t read the photo any more.";

export function photoUnreadable(item: OutboxItem): boolean {
  return "photo" in item && item.photo !== null && item.photo.file.size === 0;
}

// The refusal code for a send whose author isn't the signed-in user: the item waits and retries.
export const WAIT_FOR_AUTHOR = "wait-for-author";
