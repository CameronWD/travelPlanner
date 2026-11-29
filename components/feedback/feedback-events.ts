export const OPEN_FEEDBACK_EVENT = "teepee:open-feedback";

export function openFeedback() {
  window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT));
}
