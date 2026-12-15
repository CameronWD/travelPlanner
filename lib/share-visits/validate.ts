import { SHARE_PAGES, type SharePage } from "./lists";

export type ShareVisitWire = {
  token: string;
  page: SharePage;
  visitorCode: string;
  startsVisit: boolean;
};

const MAX_TOKEN_CHARS = 200;
const VISITOR_CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const COUNTRY = /^[A-Z]{2}$/;

export function parseShareVisit(raw: unknown): ShareVisitWire | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const { token, page, visitorCode, startsVisit } = raw as Record<string, unknown>;
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_CHARS) return null;
  if (typeof page !== "string" || !(SHARE_PAGES as readonly string[]).includes(page)) return null;
  if (typeof visitorCode !== "string" || !VISITOR_CODE.test(visitorCode)) return null;
  if (typeof startsVisit !== "boolean") return null;
  return { token, page: page as SharePage, visitorCode, startsVisit };
}

export function countryFromHeader(value: string | null): string | null {
  return value !== null && COUNTRY.test(value) ? value : null;
}
