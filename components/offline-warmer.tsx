"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { beginWarm, cancelWarm, currentBuildId, finishPartialWarm, finishWarm, getStatus, getWarmMarks, recordFileShortfall, returnWarmRequest, subscribe, takeWarmRequest } from "@/lib/offline-status";
import { EDIT_DIALOGS } from "@/components/trip/edit-dialogs";
import { assetUrlsIn, isAttachmentRoute, isCachedTripHome, isConstrainedConnection, isCoverRoute, SAVED_COPY_HEADER, STALE_WARM_DELAY_MS, tripNowPaths, WARM_REQUEST_HEADER, warmUrlFor, type ConnectionHint } from "@/lib/offline";
import { isFullSave, planWarm } from "@/lib/offline-warm-policy";

const FILE_STORED_WAITS_MS = [0, 250, 750];

const DAY_PAGE = /\/day\/\d{4}-\d{2}-\d{2}$/;
const DAY_PAGE_WARM = { cache: "no-store", headers: { [WARM_REQUEST_HEADER]: "1" } } satisfies RequestInit;

// The worker writes a file to the cache as its body arrives, a moment after
// the page has read the same bytes (longer for a large file on a slow phone),
// so a miss gets two more looks, 250 ms and 1 s after the first.
async function fileIsStored(path: string): Promise<boolean> {
  if (typeof caches === "undefined") return true;
  for (const wait of FILE_STORED_WAITS_MS) {
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const hit = await caches.match(path).catch(() => undefined);
    if (hit && !hit.redirected) return true;
  }
  return false;
}

function subscribeToController(onChange: () => void): () => void {
  if (!("serviceWorker" in navigator)) return () => {};
  navigator.serviceWorker.addEventListener("controllerchange", onChange);
  return () => navigator.serviceWorker.removeEventListener("controllerchange", onChange);
}

function hasController(): boolean {
  return "serviceWorker" in navigator && Boolean(navigator.serviceWorker.controller);
}

/**
 * Background-warms the SW cache with a trip's key pages so they're available
 * offline later — the Trip becomes Saved for offline (CONTEXT.md). Fire-and-
 * forget; never throws; renders nothing. The network-first SW caches each
 * successful GET as an offline fallback.
 *
 * Which pages a run fetches is lib/offline-warm-policy.ts (spec 2026-12-11
 * batch 4). Every page (a full save) when: "Save again" in Settings bumped
 * `requestId`; a page failed last time; there is no save; the last full save is
 * over 6 hours old and the Trip changed since it or it was made under a
 * different build; or it is over 24 hours old. Otherwise only Home, Plan,
 * today and tomorrow when the Trip changed (`changeStamp`, the newest
 * Activity row) since they were last saved, the Trip's day rolled over, or
 * they were saved under a different build (their pages point at that
 * deploy's chunks), plus any page missing from the cache (spec
 * 2026-10-06 §T). The automatic run skips everything on a connection that
 * asks to save data. Attachments and the cover keep their own already-cached
 * check on every run.
 *
 * A change seen while the Trip is open runs the warm again
 * STALE_WARM_DELAY_MS after the latest change. That run is automatic, not
 * "Save again", so a connection that asks to save data still skips it.
 *
 * A run that saves the pages also fetches the Item, Transport and
 * Accommodation edit dialogs' code, which no page's HTML lists.
 *
 * Progress goes to lib/offline-status.ts so the Trip's Settings row can show
 * it.
 */
export function OfflineWarmer({ tripId, paths, changeStamp, today = null }: { tripId: string; paths: string[]; changeStamp: string | null; today?: string | null }) {
  const requestId = useSyncExternalStore(subscribe, () => getStatus(tripId).requestId, () => 0);
  const controlled = useSyncExternalStore(subscribeToController, hasController, () => false);
  // The server layout hands us a fresh `paths` array on every render (each
  // revalidation — a Plan edit, a Settings toggle — builds a new array even
  // when the paths themselves are unchanged). Depending on `paths` directly
  // would cancel and restart the warm on every one of those re-renders, so
  // depend on this content-based key instead and rebuild the list from it.
  const pathsKey = paths.join("\n");
  const [staleRuns, setStaleRuns] = useState(0);
  const seen = useRef({ tripId, stamp: changeStamp });

  useEffect(() => {
    if (seen.current.tripId !== tripId) {
      seen.current = { tripId, stamp: changeStamp };
      return;
    }
    if (changeStamp === seen.current.stamp) return;
    seen.current.stamp = changeStamp;
    // A run that already saved this change (or a full save since) leaves nothing to do; re-running would cancel a run in flight.
    const timer = setTimeout(() => {
      if (getWarmMarks(tripId).nowStamp !== changeStamp) setStaleRuns((n) => n + 1);
    }, STALE_WARM_DELAY_MS);
    return () => clearTimeout(timer);
  }, [tripId, changeStamp]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.onLine) return;
    // Only warm when a SW is actually controlling the page (prod); otherwise
    // these fetches do nothing useful — and the status stays "Not saved yet".
    if (!("serviceWorker" in navigator) || !controlled) return;
    const worker = navigator.serviceWorker.controller;
    if (!worker) return;

    const pathList = pathsKey === "" ? [] : pathsKey.split("\n");
    let cancelled = false;
    let forced = false;
    let recorded = false;
    const warm = async () => {
      if (cancelled) return;
      forced = takeWarmRequest(tripId);
      // So a cold launch with no signal opens the Trip last opened.
      const home = pathList.find(isCachedTripHome);
      if (home) worker.postMessage({ type: "LAST_TRIP", path: home });
      // Never on a connection that asks to save data — unless the Traveller
      // pressed "Save again" (CONTEXT.md "Saved for offline").
      const connection = (navigator as Navigator & { connection?: ConnectionHint }).connection;
      if (!forced && isConstrainedConnection(connection)) return;
      // The change this run saves is the one seen as it starts: a later one
      // stays unpicked, so the run its debounce schedules still fetches.
      const picked = { changeStamp: seen.current.stamp, today };
      // A save only counts under the build it was made with: cached HTML
      // references that deploy's chunks. No recorded build → stale.
      const saved = getStatus(tripId);
      const sameBuild = saved.savedBuild !== null && saved.savedBuild === currentBuildId();
      const pages = pathList.filter((p) => {
        const u = new URL(p, window.location.origin).toString();
        return !isAttachmentRoute(u) && !isCoverRoute(u);
      });
      const marks = getWarmMarks(tripId);
      const decision = {
        forced,
        sameBuild,
        nowSameBuild: marks.nowBuild === currentBuildId(),
        pagesFailed: saved.pagesFailed,
        now: Date.now(),
        savedAt: saved.savedAt,
        ...marks,
        changeStamp: picked.changeStamp,
        today,
      };
      // A new worker's activate (spec 2026-10-06 §T), sign-out's CLEAR_CACHE
      // or browser eviction can empty the cache while localStorage still says
      // "saved". With no Cache API to ask, every page counts as missing. A full
      // save fetches every page anyway, so it does not ask.
      const cached = new Set<string>();
      if (!isFullSave(decision) && typeof caches !== "undefined") {
        for (const page of pages) {
          if (await caches.match(page).catch(() => undefined)) cached.add(page);
          if (cancelled) return;
        }
      }
      const plan = planWarm({ ...decision, pages, nowSet: tripNowPaths(pages, today), cached });
      const toFetch = new Set(plan.fetch);
      const warmPages = plan.full || toFetch.size > 0;
      if (warmPages) beginWarm(tripId);
      let total = 0;
      let savedCount = 0;
      let pagesFailed = 0;
      const assetsSeen = new Set<string>();
      for (const path of pathList) {
        if (cancelled) return;
        // `path` is origin-relative, but isAttachmentRoute/isCoverRoute parse
        // a full URL, so resolve it against the current origin first.
        const absoluteUrl = new URL(path, window.location.origin).toString();
        // Attachments and the cover are immutable once cached (an Attachment
        // id never changes content; the cover changes its own `?v=`), so they
        // skip on a cache hit. A page the plan names is re-fetched even when
        // cached, so "Save again" really refreshes it.
        const isFile = isAttachmentRoute(absoluteUrl) || isCoverRoute(absoluteUrl);
        if (!isFile && !toFetch.has(path)) continue;
        total++;
        if (isFile && typeof caches !== "undefined") {
          // A redirected entry is one kept before the worker stripped redirects:
          // it fails to open offline, so it counts as missing and is replaced.
          const hit = await caches.match(path).catch(() => undefined);
          if (hit && !hit.redirected) {
            savedCount++;
            continue;
          }
        }
        try {
          // Files ask for their bytes (never a storage redirect); the worker
          // keeps them under the plain path, which is what caches.match checks.
          const response = await fetch(warmUrlFor(path), DAY_PAGE.test(path) ? DAY_PAGE_WARM : { cache: "no-store" });
          if (!response.ok || (isFile && response.redirected)) {
            if (!isFile) pagesFailed++;
            continue;
          }
          // The header marks an older copy the worker answered with because the
          // network failed. It is on the phone, so it counts as held; the
          // refresh failed, so no save is stamped and the next open tries again.
          if (response.headers.get(SAVED_COPY_HEADER)) {
            if (!isFile) {
              savedCount++;
              pagesFailed++;
            }
            continue;
          }
          if (isFile) {
            // Saved means the bytes are in the cache, not that the headers arrived:
            // a download that drops rejects here, and a failed write is a miss.
            await response.arrayBuffer();
            if (await fileIsStored(path)) savedCount++;
            continue;
          }
          // A page is only as saved as the scripts and styles it loads.
          const assets = assetUrlsIn(await response.text()).filter((a) => !assetsSeen.has(a));
          savedCount++;
          for (const asset of assets) {
            if (cancelled) return;
            assetsSeen.add(asset);
            total++;
            if (typeof caches !== "undefined" && (await caches.match(asset).catch(() => undefined))) {
              savedCount++;
              continue;
            }
            try {
              const assetResponse = await fetch(asset);
              if (assetResponse.ok) savedCount++;
              else pagesFailed++;
            } catch {
              pagesFailed++;
            }
          }
        } catch {
          if (!isFile) pagesFailed++;
        }
      }
      if (cancelled) return;
      recorded = true;
      // Only a full save moves the save time the policy's clocks read. A run of
      // files alone still reports one it lost.
      if (warmPages) {
        if (pagesFailed === 0) for (const dialog of EDIT_DIALOGS) dialog.preload();
        const result = { total, saved: savedCount, pagesFailed };
        if (plan.full) finishWarm(tripId, result, Date.now(), picked);
        else finishPartialWarm(tripId, result, picked);
      } else recordFileShortfall(tripId, { total, saved: savedCount });
    };
    // Defer to idle so it never competes with the page the user is viewing.
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) ric(() => void warm());
    else setTimeout(() => void warm(), 1500);

    return () => {
      cancelled = true;
      // A "Save again" cut short (a change's timer, new paths, the day rolling
      // over, leaving the Trip) is handed back, so the run that replaces it
      // saves every page too.
      if (forced && !recorded) returnWarmRequest(tripId);
      cancelWarm(tripId);
    };
  }, [tripId, pathsKey, requestId, controlled, staleRuns, today]);

  return null;
}
