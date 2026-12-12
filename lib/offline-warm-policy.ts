import { WARM_FRESH_MS, WARM_MAX_AGE_MS } from "@/lib/offline";

export interface WarmPolicyInput {
  pages: readonly string[];
  nowSet: readonly string[];
  cached: ReadonlySet<string>;
  forced: boolean;
  sameBuild: boolean;
  nowSameBuild: boolean;
  pagesFailed: boolean;
  now: number;
  savedAt: number | null;
  savedStamp: string | null;
  nowStamp: string | null;
  nowDay: string | null;
  changeStamp: string | null;
  today: string | null;
}

export interface WarmPlan {
  fetch: string[];
  full: boolean;
}

export type WarmFullInput = Omit<WarmPolicyInput, "pages" | "nowSet" | "cached">;

// Spec 2026-12-11 batch 4, amended 2026-12-12: every page is saved again on
// "Save now", no save, a lost page, a day since the last full save, or six
// hours and a change or a new build. None of it depends on the cache, so a full run need not probe
// it. A save time in the future (a clock set back) is not trusted.
export function isFullSave(i: WarmFullInput): boolean {
  if (i.forced || i.savedAt === null || i.pagesFailed) return true;
  const age = i.now - i.savedAt;
  return age < 0 || age >= WARM_MAX_AGE_MS || (age >= WARM_FRESH_MS && (i.changeStamp !== i.savedStamp || !i.sameBuild));
}

// Otherwise a change, or a new build whose now set is not yet saved, refreshes
// only Home, Plan, today and tomorrow, and a page missing from the cache is
// fetched.
export function planWarm(i: WarmPolicyInput): WarmPlan {
  if (isFullSave(i)) return { fetch: [...i.pages], full: true };
  const changed = i.changeStamp !== i.savedStamp && i.changeStamp !== i.nowStamp;
  const nowDue = changed || (!i.sameBuild && !i.nowSameBuild) || (i.today !== null && i.today !== i.nowDay);
  const nowSet = new Set(i.nowSet);
  return { fetch: i.pages.filter((p) => (nowDue && nowSet.has(p)) || !i.cached.has(p)), full: false };
}
