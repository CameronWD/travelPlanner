export type SnackOfflineAction = "add" | "edit" | "delete" | "verdict" | "removeVerdict";

const MESSAGES: Record<SnackOfflineAction, string> = {
  add: "You're offline. Add this snack when you're connected.",
  edit: "You're offline — this snack can't be saved right now.",
  delete: "You're offline. Delete this snack when you're connected.",
  verdict: "You're offline — your verdict can't be saved right now.",
  removeVerdict: "You're offline. Remove your verdict when you're connected.",
};

export function snackOfflineMessage(action: SnackOfflineAction): string | null {
  return navigator.onLine ? null : MESSAGES[action];
}
