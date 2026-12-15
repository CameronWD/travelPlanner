import type { ShareDevice } from "./lists";

export function deviceFromUserAgent(ua: string | null): ShareDevice {
  if (!ua) return "computer";
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobi/.test(ua))) return "tablet";
  if (/Mobi|iPhone/.test(ua)) return "phone";
  return "computer";
}
