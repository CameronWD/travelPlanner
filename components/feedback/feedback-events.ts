export const OPEN_FEEDBACK_EVENT = "teepee:open-feedback";

export type OpenFeedbackDetail = { returnFocusTo: HTMLElement | null };

export function openFeedback(returnFocusTo?: HTMLElement | null) {
  window.dispatchEvent(
    new CustomEvent<OpenFeedbackDetail>(OPEN_FEEDBACK_EVENT, { detail: { returnFocusTo: returnFocusTo ?? null } }),
  );
}
