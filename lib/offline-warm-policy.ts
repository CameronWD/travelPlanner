import { WARM_FRESH_MS, WARM_MAX_AGE_MS } from "@/lib/offline";

export interface WarmPolicyInput {
  pages: readonly string[];
  nowSet: readonly string[];
  cached: ReadonlySet<string>;
  forced: boolean;
  sameBuild: boolean;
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

// Spec 2026-12-11 batch 4: a change refreshes only Home, Plan, today and
// tomorrow; every page waits for six hours AND a change, or a day. A save
// time in the future (a clock set back) is not trusted, as in isWarmFresh.
export function planWarm(i: WarmPolicyInput): WarmPlan {
  const age = i.savedAt === null ? null : i.now - i.savedAt;
  const changed = i.changeStamp !== i.savedStamp;
  const full =
    i.forced ||
    !i.sameBuild ||
    age === null ||
    i.pagesFailed ||
    age < 0 ||
    age >= WARM_MAX_AGE_MS ||
    (age >= WARM_FRESH_MS && changed);
  if (full) return { fetch: [...i.pages], full: true };
  const nowDue = (changed && i.changeStamp !== i.nowStamp) || (i.today !== null && i.today !== i.nowDay);
  const nowSet = new Set(i.nowSet);
  return { fetch: i.pages.filter((p) => (nowDue && nowSet.has(p)) || !i.cached.has(p)), full: false };
}
