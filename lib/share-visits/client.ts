import { touchVisit } from "@/lib/share/last-visit";
import type { SharePage } from "./lists";

interface Claimed {
  key: string;
  pages: SharePage[];
}

export function visitorCodeFor(refKey: string): string | null {
  const storageKey = `tp-share-visitor:${refKey}`;
  try {
    const existing = localStorage.getItem(storageKey);
    if (existing) return existing;
    const code = crypto.randomUUID();
    localStorage.setItem(storageKey, code);
    return code;
  } catch {
    return null;
  }
}

function parseClaimed(raw: string | null): Claimed | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object") return null;
    const { key, pages } = v as Record<string, unknown>;
    if (typeof key !== "string" || !Array.isArray(pages)) return null;
    return { key, pages: pages as SharePage[] };
  } catch {
    return null;
  }
}

export function claimShareVisit(refKey: string, page: SharePage, visitKey: string): { startsVisit: boolean } | null {
  const storageKey = `tp-share-visit-sent:${refKey}`;
  try {
    const prev = parseClaimed(localStorage.getItem(storageKey));
    if (!prev || prev.key !== visitKey) {
      localStorage.setItem(storageKey, JSON.stringify({ key: visitKey, pages: [page] }));
      return { startsVisit: true };
    }
    if (prev.pages.includes(page)) return null;
    localStorage.setItem(storageKey, JSON.stringify({ key: visitKey, pages: [...prev.pages, page] }));
    return { startsVisit: false };
  } catch {
    return null;
  }
}

export function sendShareVisit(args: { token: string; refKey: string; page: SharePage }, now: Date = new Date()): void {
  const { token, refKey, page } = args;
  const record = touchVisit(refKey, now);
  if (!record) return;
  const claim = claimShareVisit(refKey, page, record.baseline ?? "first");
  if (!claim) return;
  const visitorCode = visitorCodeFor(refKey);
  if (!visitorCode) return;
  void fetch("/api/share-visit", {
    method: "POST",
    keepalive: true,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, page, visitorCode, startsVisit: claim.startsVisit }),
  }).catch(() => {});
}
