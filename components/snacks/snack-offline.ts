export type SnackOfflineAction = "add" | "edit";

const MESSAGES: Record<SnackOfflineAction, string> = {
  add: "You're offline. Add this snack when you're connected.",
  edit: "You're offline — this snack can't be saved right now.",
};

export function snackOfflineMessage(action: SnackOfflineAction): string | null {
  return navigator.onLine ? null : MESSAGES[action];
}
