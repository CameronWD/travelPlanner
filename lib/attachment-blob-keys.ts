export function attachmentBlobKeys(a: { storageKey: string | null; smallKey: string | null }): string[] {
  return [a.storageKey, a.smallKey].filter((k): k is string => k != null);
}
