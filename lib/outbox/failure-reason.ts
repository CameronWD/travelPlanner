export const REASON_MAX = 200;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export function failureReason(error: unknown): string {
  const record = typeof error === "object" && error !== null ? (error as { message?: unknown; name?: unknown }) : {};
  const reason = text(record.message) ?? text(record.name) ?? text(error) ?? "Unknown error";
  return reason.trim().slice(0, REASON_MAX);
}
