export type SnackOfflineAction = "edit" | "delete" | "removeVerdict";

const MESSAGES: Record<SnackOfflineAction, string> = {
  edit: "You're offline. This snack can't be saved right now.",
  delete: "You're offline. Delete this snack when you're connected.",
  removeVerdict: "You're offline. Remove your verdict when you're connected.",
};

export const NOT_KEPT_ON_PHONE = "Couldn't save this on your phone. Try again.";

export const PHOTO_NOT_KEPT = "That photo didn’t save on this phone. Pick it again.";

export function snackOfflineMessage(action: SnackOfflineAction): string | null {
  return navigator.onLine ? null : MESSAGES[action];
}
