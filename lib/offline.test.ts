import { describe, it, expect } from 'vitest';
import { cacheStrategyFor, isNextStaticAsset, isApiRoute, isAttachmentRoute, isCoverRoute, tripOfflinePaths, tripNowPaths, MAX_WARM_DAYS, MAX_WARM_ATTACHMENT_BYTES, MAX_WARM_TRIP_BYTES, warmDayDates, isConstrainedConnection, isRouterRequest, cacheStoreFor, cacheNames, CACHE_ENTRY_LIMITS, evictionCount, staleCacheNames, isPinnedCacheEntry, nextBuildMeta, META_CACHE_NAME, storableResponse, isServableCacheHit, asksForBytes, OFFLINE_BYTES_PARAM, warmUrlFor, fileCacheKey, fullSizeFileUrl, pickOfflineStart, isCachedTripHome, lastTripMessagePath, LAST_TRIP_PATH, NAVIGATION_TIMEOUT_MS, SAVED_COPY_HEADER, SAVED_COPY_MESSAGE, isServerFailure, savedCopyResponse, savedCopyMessage, assetUrlsIn, WAS_SAVED_COPY_MESSAGE, SAVED_COPY_RECORD_TTL_MS, SAVED_COPY_RECORD_LIMIT, withSavedCopyRecord, withoutSavedCopyRecord, wasSavedCopy, wasSavedCopyQueryPath, shouldStoreResponse, queryFallbackPath, cacheKeyFor, signOutCacheNames, isLaunchPage, PRECACHED_PATHS, LAUNCH_HANDOVER_PATH, answersSavedCopyFirst, refusesSavedCopy, LAUNCH_TARGET_PATH, launchTargetAt, launchTargetAfter, SKIP_SAVED_COPY_MESSAGE, SKIP_SAVED_COPY_TTL_MS, skipSavedCopyPath, skipsSavedCopy } from './offline';
import { RESERVED_TRIP_SLUGS } from './trip-slug';

// ---------------------------------------------------------------------------
// URL classification helpers
// ---------------------------------------------------------------------------

describe('isNextStaticAsset', () => {
  it('returns true for /_next/static/ paths', () => {
    expect(isNextStaticAsset('http://localhost:3000/_next/static/chunks/main.js')).toBe(true);
    expect(isNextStaticAsset('http://localhost:3000/_next/static/css/styles.css')).toBe(true);
  });

  it('returns false for non-static Next paths', () => {
    expect(isNextStaticAsset('http://localhost:3000/_next/image?url=...')).toBe(false);
    expect(isNextStaticAsset('http://localhost:3000/some/page')).toBe(false);
  });
});

describe('isApiRoute', () => {
  it('returns true for /api/* paths', () => {
    expect(isApiRoute('http://localhost:3000/api/fx')).toBe(true);
    expect(isApiRoute('http://localhost:3000/api/auth/session')).toBe(true);
    expect(isApiRoute('http://localhost:3000/api/auth/callback/google')).toBe(true);
  });

  it('returns false for non-api paths', () => {
    expect(isApiRoute('http://localhost:3000/')).toBe(false);
    expect(isApiRoute('http://localhost:3000/trips/123')).toBe(false);
    expect(isApiRoute('http://localhost:3000/_next/static/main.js')).toBe(false);
  });
});

describe('isAttachmentRoute', () => {
  it('returns true for attachment serve URLs', () => {
    expect(isAttachmentRoute('http://localhost:3000/api/attachments/abc123')).toBe(true);
  });
  it('returns false for other API routes and lookalikes', () => {
    expect(isAttachmentRoute('http://localhost:3000/api/attachments')).toBe(false);
    expect(isAttachmentRoute('http://localhost:3000/api/attachmentsfoo/x')).toBe(false);
    expect(isAttachmentRoute('http://localhost:3000/api/attachments/a/b')).toBe(false);
    expect(isAttachmentRoute('http://localhost:3000/api/trips/t1/cover')).toBe(false);
    expect(isAttachmentRoute('not a url')).toBe(false);
  });
});

describe('the route snapshot is a cover route', () => {
  const snap = 'http://localhost:3000/api/trips/t1/route-snapshot?shape=tall&p=1%2C2%2C0%2C1';
  it('matches, but not a deeper path', () => {
    expect(isCoverRoute(snap)).toBe(true);
    expect(isCoverRoute('http://localhost:3000/api/trips/t1/route-snapshot/x')).toBe(false);
  });
  it('is network-first and lands in the files store', () => {
    expect(cacheStrategyFor({ method: 'GET', url: snap, sameOrigin: true })).toBe('network-first');
    expect(cacheStoreFor(snap)).toBe('files');
  });
  it('keeps shape and p in the cache key, so two pin sets are two entries', () => {
    const other = snap.replace('2%2C0', '3%2C0');
    expect(fileCacheKey(snap)).toBe(snap);
    expect(fileCacheKey(`${snap}&offline=1`)).toBe(snap);
    expect(fileCacheKey(other)).not.toBe(fileCacheKey(snap));
  });
});

describe('isCoverRoute', () => {
  it('returns true for the trip cover serve URL, with or without its ?v= cache-buster', () => {
    expect(isCoverRoute('http://localhost:3000/api/trips/t1/cover')).toBe(true);
    expect(isCoverRoute('http://localhost:3000/api/trips/t1/cover?v=covers%2Ft1%2Fabc.webp')).toBe(true);
  });
  it('returns false for other trip API routes and lookalikes', () => {
    expect(isCoverRoute('http://localhost:3000/api/trips/t1')).toBe(false);
    expect(isCoverRoute('http://localhost:3000/api/trips/t1/cover/extra')).toBe(false);
    expect(isCoverRoute('http://localhost:3000/api/trips/cover')).toBe(false);
    expect(isCoverRoute('http://localhost:3000/api/attachments/abc')).toBe(false);
    expect(isCoverRoute('not a url')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// cacheStrategyFor — main decision tree
// ---------------------------------------------------------------------------

describe('cacheStrategyFor', () => {
  const origin = 'http://localhost:3000';

  // Rule 1: non-GET → network-only
  it('returns network-only for POST requests (mutations)', () => {
    expect(
      cacheStrategyFor({ method: 'POST', url: `${origin}/trips/new`, sameOrigin: true })
    ).toBe('network-only');
  });

  it('returns network-only for PUT requests', () => {
    expect(
      cacheStrategyFor({ method: 'PUT', url: `${origin}/trips/123`, sameOrigin: true })
    ).toBe('network-only');
  });

  it('returns network-only for DELETE requests', () => {
    expect(
      cacheStrategyFor({ method: 'DELETE', url: `${origin}/trips/123`, sameOrigin: true })
    ).toBe('network-only');
  });

  it('returns network-only for PATCH requests', () => {
    expect(
      cacheStrategyFor({ method: 'PATCH', url: `${origin}/trips/123`, sameOrigin: true })
    ).toBe('network-only');
  });

  // Rule 2: cross-origin GET → network-only
  it('returns network-only for cross-origin GET (e.g. tile server)', () => {
    expect(
      cacheStrategyFor({
        method: 'GET',
        url: 'https://tile.openstreetmap.org/12/2048/1360.png',
        sameOrigin: false,
      })
    ).toBe('network-only');
  });

  it('returns network-only for cross-origin GET (FX API)', () => {
    expect(
      cacheStrategyFor({
        method: 'GET',
        url: 'https://api.exchangerate.host/latest',
        sameOrigin: false,
      })
    ).toBe('network-only');
  });

  // Rule 3: same-origin /api/* GET → network-only
  it('returns network-only for same-origin GET to /api/fx', () => {
    expect(
      cacheStrategyFor({ method: 'GET', url: `${origin}/api/fx`, sameOrigin: true })
    ).toBe('network-only');
  });

  it('returns network-only for same-origin GET to /api/auth/session', () => {
    expect(
      cacheStrategyFor({ method: 'GET', url: `${origin}/api/auth/session`, sameOrigin: true })
    ).toBe('network-only');
  });

  it('returns network-only for same-origin GET to /api/auth/callback/*', () => {
    expect(
      cacheStrategyFor({
        method: 'GET',
        url: `${origin}/api/auth/callback/google`,
        sameOrigin: true,
      })
    ).toBe('network-only');
  });

  // Rule 3a: attachment routes (tickets, confirmations) are cacheable network-first
  it('serves attachments cache-first (an Attachment id never changes content)', () => {
    expect(cacheStrategyFor({ method: 'GET', url: `${origin}/api/attachments/abc`, sameOrigin: true }))
      .toBe('cache-first');
  });
  it('keeps non-GET attachment requests network-only', () => {
    expect(cacheStrategyFor({ method: 'POST', url: `${origin}/api/attachments/abc`, sameOrigin: true }))
      .toBe('network-only');
  });
  it('caches the trip cover network-first (ADR 0043, amended 2026-10-01)', () => {
    expect(cacheStrategyFor({ method: 'GET', url: `${origin}/api/trips/t1/cover?v=abc`, sameOrigin: true }))
      .toBe('network-first');
  });
  it('keeps a non-GET cover request network-only', () => {
    expect(cacheStrategyFor({ method: 'POST', url: `${origin}/api/trips/t1/cover`, sameOrigin: true }))
      .toBe('network-only');
  });

  // Rule 4: same-origin /_next/static/* GET → cache-first
  it('returns cache-first for same-origin GET to /_next/static JS chunk', () => {
    expect(
      cacheStrategyFor({
        method: 'GET',
        url: `${origin}/_next/static/chunks/main-abc123.js`,
        sameOrigin: true,
      })
    ).toBe('cache-first');
  });

  it('returns cache-first for same-origin GET to /_next/static CSS', () => {
    expect(
      cacheStrategyFor({
        method: 'GET',
        url: `${origin}/_next/static/css/styles-def456.css`,
        sameOrigin: true,
      })
    ).toBe('cache-first');
  });

  // Rule 5: same-origin page/navigation GET → network-first
  // (private per-user pages must never be served stale from a shared cache)
  it('returns network-first for same-origin GET to home page', () => {
    expect(
      cacheStrategyFor({ method: 'GET', url: `${origin}/`, sameOrigin: true })
    ).toBe('network-first');
  });

  it('returns network-first for same-origin GET to a trip page', () => {
    expect(
      cacheStrategyFor({
        method: 'GET',
        url: `${origin}/trips/abc123/budget`,
        sameOrigin: true,
      })
    ).toBe('network-first');
  });

  it('returns network-first for same-origin GET to RSC payload', () => {
    expect(
      cacheStrategyFor({
        method: 'GET',
        url: `${origin}/trips/abc123?_rsc=xyz`,
        sameOrigin: true,
      })
    ).toBe('network-first');
  });

  it('returns network-first for same-origin GET to sign-in page', () => {
    expect(
      cacheStrategyFor({ method: 'GET', url: `${origin}/signin`, sameOrigin: true })
    ).toBe('network-first');
  });
});

// ---------------------------------------------------------------------------
// tripNowPaths
// ---------------------------------------------------------------------------

describe('tripNowPaths', () => {
  it('picks Home, Plan, today, tomorrow and the Tomorrow view out of the warm set, in that order', () => {
    const paths = tripOfflinePaths('rome', '2026-07-01', '2026-07-05', [{ url: '/api/attachments/a1', size: 1 }], null, { phase: 'travelling', today: '2026-07-03' });
    expect(tripNowPaths(paths, '2026-07-03')).toEqual(['/trips/rome', '/trips/rome/plan', '/trips/rome/day/2026-07-03', '/trips/rome/day/2026-07-04', '/trips/rome/tomorrow']);
  });

  it('has no Tomorrow view on the Trip\'s last day', () => {
    const paths = tripOfflinePaths('rome', '2026-07-01', '2026-07-05', [], null, { phase: 'travelling', today: '2026-07-05' });
    expect(paths).not.toContain('/trips/rome/tomorrow');
    expect(tripNowPaths(paths, '2026-07-05')).toEqual(['/trips/rome', '/trips/rome/plan', '/trips/rome/day/2026-07-05']);
  });

  it('leaves out a today or tomorrow the warm set does not hold', () => {
    const paths = tripOfflinePaths('rome', '2026-07-01', '2026-07-03', [], null, { today: '2026-07-03' });
    expect(tripNowPaths(paths, '2026-07-03')).toEqual(['/trips/rome', '/trips/rome/plan', '/trips/rome/day/2026-07-03']);
    expect(tripNowPaths(paths, '2026-08-01')).toEqual(['/trips/rome', '/trips/rome/plan']);
  });

  it('is Home and Plan with no today', () => {
    expect(tripNowPaths(tripOfflinePaths('rome', null, null), null)).toEqual(['/trips/rome', '/trips/rome/plan']);
  });

  it('is empty for a list with no Trip home', () => {
    expect(tripNowPaths(['/a', '/trips', '/trips/rome/plan'], '2026-07-03')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// tripOfflinePaths
// ---------------------------------------------------------------------------

describe('tripOfflinePaths', () => {
  const FIXED = [
    '/trips/t1',
    '/trips/t1/plan',
    '/trips/t1/budget',
    '/trips/t1/calendar',
    '/trips/t1/checklists',
    '/trips/t1/files',
    '/trips/t1/journal',
    '/trips/t1/help',
    '/whats-new',
    '/trips',
  ];

  it('returns the fixed pages + one /day/ path per date in an inclusive range', () => {
    const paths = tripOfflinePaths('t1', '2026-07-01', '2026-07-03');
    expect(paths).toEqual([
      ...FIXED,
      '/trips/t1/day/2026-07-01',
      '/trips/t1/day/2026-07-02',
      '/trips/t1/day/2026-07-03',
    ]);
  });

  it('does not save a Summary page for offline', () => {
    expect(tripOfflinePaths('t1', '2026-07-01', '2026-07-03').some((p) => p.endsWith('/summary'))).toBe(false);
  });

  it('returns only the fixed pages when dates are null', () => {
    expect(tripOfflinePaths('t1', null, null)).toEqual(FIXED);
  });

  it('warms Journal, Trips, Money and Calendar, and not the Today redirect (spec 2026-11-17 §B2)', () => {
    const paths = tripOfflinePaths('t1', null, null);
    expect(paths).toContain('/trips/t1/journal');
    expect(paths).toContain('/trips');
    expect(paths).not.toContain('/trips/t1/today');
    expect(paths).toContain('/trips/t1/budget');
    expect(paths).toContain('/trips/t1/calendar');
  });

  it('caps day paths at MAX_WARM_DAYS for a 400-day range', () => {
    const paths = tripOfflinePaths('t1', '2026-01-01', '2027-02-05'); // > 400 days
    expect(paths).toHaveLength(FIXED.length + MAX_WARM_DAYS);
  });

  it('appends attachment urls within the size cap and skips oversized ones', () => {
    const paths = tripOfflinePaths('t1', null, null, [
      { url: '/api/attachments/small', size: 1024 },
      { url: '/api/attachments/huge', size: MAX_WARM_ATTACHMENT_BYTES + 1 },
    ]);
    expect(paths).toContain('/api/attachments/small');
    expect(paths).not.toContain('/api/attachments/huge');
  });

  it('warms no attachments when none are passed', () => {
    expect(tripOfflinePaths('t1', null, null).some((p) => p.startsWith('/api/'))).toBe(false);
  });

  it('warms newest attachments first and stops at 200 MB', () => {
    const MiB = 1024 * 1024;
    const atts = Array.from({ length: 30 }, (_, i) => ({
      url: `/api/attachments/a${i}`,
      size: 10 * MiB,
      createdAt: new Date(2026, 0, i + 1),
    }));
    const paths = tripOfflinePaths('eu', null, null, atts).filter((p) => p.startsWith('/api/attachments/'));
    expect(paths).toHaveLength(20);
    expect(paths[0]).toBe('/api/attachments/a29');
    expect(paths).not.toContain('/api/attachments/a0');
  });

  it('at exactly 200 MB nothing is skipped', () => {
    const MiB = 1024 * 1024;
    const atts = Array.from({ length: 20 }, (_, i) => ({
      url: `/api/attachments/a${i}`,
      size: 10 * MiB,
      createdAt: new Date(2026, 0, i + 1),
    }));
    expect(MAX_WARM_TRIP_BYTES).toBe(200 * 1024 * 1024);
    const paths = tripOfflinePaths('eu', null, null, atts).filter((p) => p.startsWith('/api/attachments/'));
    expect(paths).toHaveLength(20);
  });

  it('sorts attachments missing createdAt last', () => {
    const atts = [
      { url: '/api/attachments/no-date', size: 1024 },
      { url: '/api/attachments/dated', size: 1024, createdAt: new Date(2026, 0, 1) },
    ];
    const paths = tripOfflinePaths('t1', null, null, atts).filter((p) => p.startsWith('/api/attachments/'));
    expect(paths).toEqual(['/api/attachments/dated', '/api/attachments/no-date']);
  });

  it('appends the cover URL exactly as given (query string intact) when the trip has a photo', () => {
    const cover = '/api/trips/trip-id/cover?v=covers%2Ftrip-id%2Fabc.webp';
    const paths = tripOfflinePaths('t1', null, null, [], cover);
    expect(paths.slice(-2)).toEqual([cover, `${cover}&w=480`]);
  });

  it('warms both cover sizes the pages request (spec 2026-10-06 §H)', () => {
    const paths = tripOfflinePaths('my-trip', null, null, [], '/api/trips/t1/cover?v=k');
    expect(paths).toContain('/api/trips/t1/cover?v=k');
    expect(paths).toContain('/api/trips/t1/cover?v=k&w=480');
  });

  it('adds nothing for the cover when the trip has no photo', () => {
    expect(tripOfflinePaths('t1', null, null, [], null)).toEqual(FIXED);
  });
});

describe('warmDayDates (spec 2026-10-06 §A)', () => {
  it('returns every day, capped at MAX_WARM_DAYS, outside Travelling', () => {
    expect(warmDayDates('2026-07-01', '2026-07-03', { phase: 'planning', today: '2026-06-01' })).toEqual(['2026-07-01', '2026-07-02', '2026-07-03']);
    expect(warmDayDates('2026-01-01', '2027-02-05')).toHaveLength(MAX_WARM_DAYS);
  });
  it('while Travelling returns only the days within 7 either side of today', () => {
    const days = warmDayDates('2026-07-01', '2026-08-30', { phase: 'travelling', today: '2026-07-20' });
    expect(days[0]).toBe('2026-07-13');
    expect(days[days.length - 1]).toBe('2026-07-27');
    expect(days).toHaveLength(15);
  });
  it('clamps the Travelling window to the Trip', () => {
    expect(warmDayDates('2026-07-01', '2026-07-05', { phase: 'travelling', today: '2026-07-02' })).toEqual(['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05']);
  });
  it('is empty without both dates', () => {
    expect(warmDayDates(null, '2026-07-05')).toEqual([]);
  });
});

describe('tripOfflinePaths day window (spec 2026-10-06 §A)', () => {
  it('passes the window through to the day pages', () => {
    const paths = tripOfflinePaths('t1', '2026-07-01', '2026-08-30', [], null, { phase: 'travelling', today: '2026-07-20' });
    const days = paths.filter((p) => p.startsWith('/trips/t1/day/'));
    expect(days).toHaveLength(15);
    expect(days).toContain('/trips/t1/day/2026-07-20');
    expect(days).not.toContain('/trips/t1/day/2026-07-01');
  });
});

describe('tripOfflinePaths order', () => {
  it('saves the Trip home, today, tomorrow and the tickets before the rest, dropping nothing', () => {
    const atts = [
      { url: '/api/attachments/old', size: 10, createdAt: new Date(2026, 0, 1) },
      { url: '/api/attachments/new', size: 10, createdAt: new Date(2026, 0, 2) },
    ];
    const dayWindow = { phase: 'travelling' as const, today: '2026-07-20' };
    const ordered = tripOfflinePaths('t1', '2026-07-01', '2026-08-30', atts, '/api/trips/t1/cover?v=k', dayWindow);
    expect(ordered.slice(0, 6)).toEqual([
      '/trips/t1',
      '/trips/t1/day/2026-07-20',
      '/trips/t1/day/2026-07-21',
      '/trips/t1/tomorrow',
      '/api/attachments/new',
      '/api/attachments/old',
    ]);
    expect(ordered.slice(-2)).toEqual(['/api/trips/t1/cover?v=k', '/api/trips/t1/cover?v=k&w=480']);
    const days = Array.from({ length: 15 }, (_, i) => `/trips/t1/day/2026-07-${String(13 + i).padStart(2, '0')}`);
    expect([...ordered].sort()).toEqual(
      [
        '/trips/t1', '/trips/t1/tomorrow', '/trips/t1/plan', '/trips/t1/budget', '/trips/t1/calendar',
        '/trips/t1/checklists', '/trips/t1/files', '/trips/t1/journal', '/trips/t1/help', '/whats-new', '/trips',
        ...days,
        '/api/attachments/new', '/api/attachments/old',
        '/api/trips/t1/cover?v=k', '/api/trips/t1/cover?v=k&w=480',
      ].sort(),
    );
    expect(new Set(ordered).size).toBe(ordered.length);
  });

  it('puts the attachments straight after the Trip home when today is not a warmed day', () => {
    const ordered = tripOfflinePaths('t1', '2026-07-01', '2026-07-03', [{ url: '/api/attachments/a', size: 10 }]);
    expect(ordered.slice(0, 3)).toEqual(['/trips/t1', '/api/attachments/a', '/trips/t1/plan']);
  });

  it('has no Tomorrow view when not Travelling', () => {
    const paths = tripOfflinePaths('t1', '2026-07-01', '2026-07-05', [], null, { today: '2026-07-03' });
    expect(paths).toContain('/trips/t1/day/2026-07-04');
    expect(paths).not.toContain('/trips/t1/tomorrow');
  });

  it('has no tomorrow when today is the last warmed day', () => {
    const ordered = tripOfflinePaths('t1', '2026-07-01', '2026-07-03', [{ url: '/api/attachments/a', size: 10 }], null, { today: '2026-07-03' });
    expect(ordered.slice(0, 3)).toEqual(['/trips/t1', '/trips/t1/day/2026-07-03', '/api/attachments/a']);
  });
});

describe('isConstrainedConnection', () => {
  it('is true for Save-Data, slow-2g and 2g', () => {
    expect(isConstrainedConnection({ saveData: true })).toBe(true);
    expect(isConstrainedConnection({ effectiveType: 'slow-2g' })).toBe(true);
    expect(isConstrainedConnection({ effectiveType: '2g' })).toBe(true);
  });
  it('is false for 3g/4g or when the browser reports nothing', () => {
    expect(isConstrainedConnection({ effectiveType: '4g', saveData: false })).toBe(false);
    expect(isConstrainedConnection({ effectiveType: '3g' })).toBe(false);
    expect(isConstrainedConnection(undefined)).toBe(false);
  });
});

describe('service-worker cache bounds (spec 2026-10-06 §T)', () => {
  const origin = 'http://localhost:3000';
  const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

  it('never caches router (RSC) or prefetch requests', () => {
    expect(isRouterRequest(headers({ rsc: '1' }))).toBe(true);
    expect(isRouterRequest(headers({ 'next-router-prefetch': '1' }))).toBe(true);
    expect(isRouterRequest(headers({}))).toBe(false);
    expect(cacheStrategyFor({ method: 'GET', url: `${origin}/trips/x/plan?_rsc=1`, sameOrigin: true, routerRequest: true })).toBe('network-only');
  });

  it('sorts requests into three stores', () => {
    expect(cacheStoreFor(`${origin}/_next/static/chunks/a.js`)).toBe('static');
    expect(cacheStoreFor(`${origin}/offline.html`)).toBe('static');
    expect(cacheStoreFor(`${origin}/launch.html`)).toBe('static');
    expect(cacheStoreFor(`${origin}/api/attachments/a1`)).toBe('files');
    expect(cacheStoreFor(`${origin}/api/trips/t1/cover?v=k&w=480`)).toBe('files');
    expect(cacheStoreFor(`${origin}/trips/x/plan`)).toBe('pages');
  });

  it('names the static store by build, the others by version', () => {
    expect(cacheNames('b1')).toEqual({ static: 'teepee-static-b1', pages: 'teepee-pages-v1', files: 'teepee-files-v1' });
  });

  it('caps static at 300 and pages at 400; files has no entry cap', () => {
    expect(CACHE_ENTRY_LIMITS).toEqual({ static: 300, pages: 400, files: null });
    expect(evictionCount(401, 400)).toBe(1);
    expect(evictionCount(10, 400)).toBe(0);
    expect(evictionCount(5000, null)).toBe(0);
  });

  it('never evicts the offline page or the launch page', () => {
    expect(isPinnedCacheEntry(`${origin}/offline.html`)).toBe(true);
    expect(isPinnedCacheEntry(`${origin}/launch.html`)).toBe(true);
    expect(isPinnedCacheEntry(`${origin}/_next/static/chunks/a.js`)).toBe(false);
  });

  it('on activate, drops every cache but this build\'s three', () => {
    expect(staleCacheNames(['trip-planner-v6', 'teepee-static-old', 'teepee-static-b1', 'teepee-pages-v1', 'teepee-files-v1'], 'b1'))
      .toEqual(['trip-planner-v6', 'teepee-static-old']);
  });

  it('on activate, keeps the previous build\'s static store but drops older ones', () => {
    expect(staleCacheNames(['trip-planner-v6', 'teepee-static-b0', 'teepee-static-b1', 'teepee-static-b2', 'teepee-pages-v1', 'teepee-files-v1', META_CACHE_NAME], 'b2', 'b1'))
      .toEqual(['trip-planner-v6', 'teepee-static-b0']);
  });

  it('never deletes the meta store', () => {
    expect(staleCacheNames([META_CACHE_NAME], 'b1')).toEqual([]);
  });

  it('records the build that activated and the one before it', () => {
    expect(nextBuildMeta(null, 'b1')).toEqual({ build: 'b1', previous: null });
    expect(nextBuildMeta({ build: 'b1', previous: null }, 'b2')).toEqual({ build: 'b2', previous: 'b1' });
    expect(nextBuildMeta({ build: 'b2', previous: 'b1' }, 'b2')).toEqual({ build: 'b2', previous: 'b1' });
    expect(nextBuildMeta({ build: 'b2', previous: 'b1' }, 'b3')).toEqual({ build: 'b3', previous: 'b2' });
  });
});

describe('redirected responses', () => {
  function redirected(body: string) {
    const res = new Response(body, { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    Object.defineProperty(res, 'redirected', { value: true });
    return res;
  }

  it('hands back a response that was not redirected untouched', () => {
    const res = new Response('x');
    expect(storableResponse(res)).toBe(res);
  });

  it('rebuilds a redirected response without the redirect, keeping body and headers', async () => {
    const out = storableResponse(redirected('pdf-bytes'));
    expect(out.redirected).toBe(false);
    expect(out.status).toBe(200);
    expect(out.headers.get('Content-Type')).toBe('application/pdf');
    expect(await out.text()).toBe('pdf-bytes');
  });

  it('refuses a redirected cache hit only for navigations', () => {
    expect(isServableCacheHit('navigate', { redirected: true })).toBe(false);
    expect(isServableCacheHit('navigate', { redirected: false })).toBe(true);
    expect(isServableCacheHit('no-cors', { redirected: true })).toBe(true);
  });

  it('refuses a redirected cache hit for a warm asking for bytes, and keeps a plain one', () => {
    expect(isServableCacheHit('cors', { redirected: true }, true)).toBe(false);
    expect(isServableCacheHit('cors', { redirected: false }, true)).toBe(true);
  });

  it('knows a request asks for bytes only by offline=1', () => {
    expect(asksForBytes('https://x.test/api/attachments/a1?offline=1')).toBe(true);
    expect(asksForBytes('https://x.test/api/trips/t/cover?v=k&offline=1')).toBe(true);
    expect(asksForBytes('https://x.test/api/attachments/a1')).toBe(false);
    expect(asksForBytes('https://x.test/api/attachments/a1?offline=0')).toBe(false);
  });
});

describe('saving files for offline as bytes (spec A2)', () => {
  it('names the byte-path flag "offline"', () => {
    expect(OFFLINE_BYTES_PARAM).toBe('offline');
  });

  it('warmUrlFor adds the flag to Attachment and cover paths, and leaves pages alone', () => {
    expect(warmUrlFor('/api/attachments/x')).toBe('/api/attachments/x?offline=1');
    expect(warmUrlFor('/api/trips/t/cover?v=k')).toBe('/api/trips/t/cover?v=k&offline=1');
    expect(warmUrlFor('/trips/t')).toBe('/trips/t');
  });

  it('warmUrlFor keeps an encoded cover key byte for byte', () => {
    expect(warmUrlFor('/api/trips/t/cover?v=trips%2Ft1%2Fabc-cover.jpg&w=480')).toBe(
      '/api/trips/t/cover?v=trips%2Ft1%2Fabc-cover.jpg&w=480&offline=1',
    );
  });

  it('fileCacheKey strips the flag and preserves v', () => {
    expect(fileCacheKey('https://teepee.example/api/attachments/x?offline=1')).toBe('https://teepee.example/api/attachments/x');
    expect(fileCacheKey('https://teepee.example/api/trips/t/cover?v=k&offline=1')).toBe('https://teepee.example/api/trips/t/cover?v=k');
  });

  it('fileCacheKey leaves an encoded key and the other params exactly as they were', () => {
    expect(fileCacheKey('https://teepee.example/api/trips/t/cover?v=trips%2Ft1%2Fabc-cover.jpg&w=480&offline=1')).toBe(
      'https://teepee.example/api/trips/t/cover?v=trips%2Ft1%2Fabc-cover.jpg&w=480',
    );
    expect(fileCacheKey('https://teepee.example/api/trips/t/cover?offline=1&v=k')).toBe('https://teepee.example/api/trips/t/cover?v=k');
  });

  it('fileCacheKey hands back a URL without the flag unchanged', () => {
    const url = 'https://teepee.example/api/trips/t/cover?v=trips%2Ft1%2Fabc-cover.jpg&w=480';
    expect(fileCacheKey(url)).toBe(url);
  });
});

describe('opening the app offline (spec A1)', () => {
  it('records the last Trip Home under a reserved meta key', () => {
    expect(LAST_TRIP_PATH).toBe('/__teepee/last-trip');
  });

  it('a Trip Home is exactly /trips/<ref>, never a sub-page, the Trips list, a query or the new Trip form', () => {
    expect(isCachedTripHome('/trips/a')).toBe(true);
    expect(isCachedTripHome('/trips/a/budget')).toBe(false);
    expect(isCachedTripHome('/trips')).toBe(false);
    expect(isCachedTripHome('/trips/a?x=1')).toBe(false);
    expect(isCachedTripHome('/trips/a#top')).toBe(false);
    expect(isCachedTripHome('/trips/new')).toBe(false);
    expect(isCachedTripHome('/')).toBe(false);
  });

  it('no reserved Trip slug is a Trip Home', () => {
    for (const slug of RESERVED_TRIP_SLUGS) expect(isCachedTripHome(`/trips/${slug}`)).toBe(false);
  });

  it('a LAST_TRIP message names a Trip Home path, and anything else is ignored', () => {
    expect(lastTripMessagePath({ type: 'LAST_TRIP', path: '/trips/a' })).toBe('/trips/a');
    expect(lastTripMessagePath({ type: 'LAST_TRIP', path: '/trips/a/budget' })).toBeNull();
    expect(lastTripMessagePath({ type: 'LAST_TRIP', path: '/trips/a?x=1' })).toBeNull();
    expect(lastTripMessagePath({ type: 'LAST_TRIP', path: 'https://elsewhere.example/trips/a' })).toBeNull();
    expect(lastTripMessagePath({ type: 'LAST_TRIP', path: '/trips/new' })).toBeNull();
    expect(lastTripMessagePath({ type: 'LAST_TRIP' })).toBeNull();
    expect(lastTripMessagePath({ type: 'CLEAR_CACHE', path: '/trips/a' })).toBeNull();
    expect(lastTripMessagePath(null)).toBeNull();
    expect(lastTripMessagePath('LAST_TRIP')).toBeNull();
  });

  it('picks the cached Trip Home over its sub-pages and the Trips list', () => {
    expect(pickOfflineStart(['/trips/a/budget', '/trips/a', '/trips'], null)).toBe('/trips/a');
  });

  it('picks the last Trip Home served when it is cached', () => {
    expect(pickOfflineStart(['/trips/a', '/trips/b', '/trips'], '/trips/b')).toBe('/trips/b');
  });

  it('ignores a last Trip Home that is no longer cached', () => {
    expect(pickOfflineStart(['/trips/a'], '/trips/b')).toBe('/trips/a');
  });

  it('falls back to the cached Trips list', () => {
    expect(pickOfflineStart(['/trips/a/budget', '/trips'], null)).toBe('/trips');
  });

  it('never picks a cached Landing or the new Trip form', () => {
    expect(pickOfflineStart(['/'], null)).toBeNull();
    expect(pickOfflineStart(['/trips/new'], null)).toBeNull();
  });

  it('picks nothing when nothing is cached', () => {
    expect(pickOfflineStart([], null)).toBeNull();
  });
});

describe('a slow network falls back to the saved copy (spec A5, ADR 0077)', () => {
  it('a navigation with a saved copy waits 4 seconds for the network', () => {
    expect(NAVIGATION_TIMEOUT_MS).toBe(4000);
  });

  it('a 5xx is a server failure; a 4xx, a redirect or a success is not', () => {
    expect(isServerFailure(500)).toBe(true);
    expect(isServerFailure(503)).toBe(true);
    expect(isServerFailure(499)).toBe(false);
    expect(isServerFailure(404)).toBe(false);
    expect(isServerFailure(302)).toBe(false);
    expect(isServerFailure(200)).toBe(false);
    expect(isServerFailure(0)).toBe(false);
  });

  it('marks a saved copy with the header, keeping its body, status and headers', async () => {
    const out = savedCopyResponse(new Response('saved', { status: 200, statusText: 'OK', headers: { 'Content-Type': 'text/html' } }));
    expect(SAVED_COPY_HEADER).toBe('X-Teepee-Saved-Copy');
    expect(out.headers.get(SAVED_COPY_HEADER)).toBe('1');
    expect(out.headers.get('Content-Type')).toBe('text/html');
    expect(out.status).toBe(200);
    expect(out.statusText).toBe('OK');
    expect(await out.text()).toBe('saved');
  });

  it('tells the page it opened as a saved copy', () => {
    expect(SAVED_COPY_MESSAGE).toBe('SAVED_COPY');
    expect(savedCopyMessage('https://teepee.example/trips/a')).toEqual({ type: 'SAVED_COPY', url: 'https://teepee.example/trips/a' });
  });
});

describe('shouldStoreResponse', () => {
  it('stores an ok response', () => {
    expect(shouldStoreResponse(false, { ok: true, redirected: false })).toBe(true);
    expect(shouldStoreResponse(true, { ok: true, redirected: false })).toBe(true);
  });

  it('never stores a failure', () => {
    expect(shouldStoreResponse(false, { ok: false, redirected: false })).toBe(false);
    expect(shouldStoreResponse(true, { ok: false, redirected: false })).toBe(false);
  });

  it('refuses a redirected response only for a warm\'s ask for bytes', () => {
    expect(shouldStoreResponse(true, { ok: true, redirected: true })).toBe(false);
    expect(shouldStoreResponse(false, { ok: true, redirected: true })).toBe(true);
  });
});

describe('the page asks whether it was a saved copy (ADR 0077)', () => {
  it('a path is remembered for 60 seconds', () => {
    const records = withSavedCopyRecord([], '/trips/a', 1000);
    expect(SAVED_COPY_RECORD_TTL_MS).toBe(60000);
    expect(wasSavedCopy(records, '/trips/a', 1000 + 59999)).toBe(true);
    expect(wasSavedCopy(records, '/trips/a', 1000 + 60000)).toBe(false);
    expect(wasSavedCopy(records, '/trips/b', 1000)).toBe(false);
  });

  it('recording a path again refreshes it, and old entries drop out', () => {
    let records = withSavedCopyRecord([], '/trips/a', 0);
    records = withSavedCopyRecord(records, '/trips/b', 5000);
    records = withSavedCopyRecord(records, '/trips/a', 70000);
    expect(records).toEqual([{ path: '/trips/a', at: 70000 }]);
  });

  it('keeps only the newest few', () => {
    let records: ReturnType<typeof withSavedCopyRecord> = [];
    for (let i = 0; i < SAVED_COPY_RECORD_LIMIT + 3; i++) records = withSavedCopyRecord(records, `/p${i}`, i);
    expect(records).toHaveLength(SAVED_COPY_RECORD_LIMIT);
    expect(records[0].path).toBe('/p3');
  });

  it('a fresh answer forgets the path', () => {
    const records = withSavedCopyRecord(withSavedCopyRecord([], '/trips/a', 0), '/trips/b', 0);
    expect(withoutSavedCopyRecord(records, '/trips/a').map((r) => r.path)).toEqual(['/trips/b']);
  });

  it('reads the asked path from a WAS_SAVED_COPY message only', () => {
    expect(WAS_SAVED_COPY_MESSAGE).toBe('WAS_SAVED_COPY');
    expect(wasSavedCopyQueryPath({ type: 'WAS_SAVED_COPY', url: '/trips/a' })).toBe('/trips/a');
    expect(wasSavedCopyQueryPath({ type: 'WAS_SAVED_COPY' })).toBeNull();
    expect(wasSavedCopyQueryPath({ type: 'LAST_TRIP', url: '/x' })).toBeNull();
    expect(wasSavedCopyQueryPath(null)).toBeNull();
  });
});

describe('assetUrlsIn', () => {
  const html = `<html><head>
    <link rel="stylesheet" href="/_next/static/chunks/a.css" data-precedence="next"/>
    <link data-precedence="next" href="/_next/static/chunks/b.css" rel="stylesheet"/>
    <link rel="icon" href="/favicon.svg"/>
    <link rel="preload" as="script" href="/_next/static/chunks/p.js"/>
    </head><body>
    <script src="/_next/static/chunks/one.js" async=""></script>
    <script async src="/_next/static/chunks/two.js"></script>
    <script src="https://cdn.example.com/_next/static/chunks/x.js"></script>
    <script src="/_next/static/chunks/one.js" async=""></script>
    <script src="/other/y.js"></script>
    <script>self.__next_f.push([1,"<script src=\\"/_next/static/chunks/in-data.js\\">"])</script>
    </body></html>`;

  it('lists same-origin scripts and stylesheets once, in either attribute order', () => {
    expect(assetUrlsIn(html)).toEqual([
      '/_next/static/chunks/a.css',
      '/_next/static/chunks/b.css',
      '/_next/static/chunks/one.js',
      '/_next/static/chunks/two.js',
    ]);
  });

  it('returns nothing for a page with no assets', () => {
    expect(assetUrlsIn('<html></html>')).toEqual([]);
  });
});

describe('queryFallbackPath (ADR 0077)', () => {
  const url = 'https://teepee.example/trips/a/budget?by=place';

  it('falls back to the plain path when only it is servable', () => {
    expect(queryFallbackPath(url, 'navigate', false, true)).toBe('/trips/a/budget');
  });

  it('prefers the exact entry', () => {
    expect(queryFallbackPath(url, 'navigate', true, true)).toBeNull();
  });

  it('answers nothing when the plain path is not servable', () => {
    expect(queryFallbackPath(url, 'navigate', false, false)).toBeNull();
  });

  it('never redirects a URL with no query, so it cannot loop', () => {
    expect(queryFallbackPath('https://teepee.example/trips/a/budget', 'navigate', false, true)).toBeNull();
  });

  it('only for navigations', () => {
    expect(queryFallbackPath(url, 'cors', false, true)).toBeNull();
  });
});

describe('cacheKeyFor', () => {
  it('keys a file warmed with the offline flag under its plain URL', () => {
    expect(cacheKeyFor({ url: 'https://app.example/api/attachments/a1?offline=1' })).toBe('https://app.example/api/attachments/a1');
    expect(cacheKeyFor({ url: 'https://app.example/api/trips/t1/cover?v=k&w=480&offline=1' })).toBe('https://app.example/api/trips/t1/cover?v=k&w=480');
  });

  it('keys a file asked for plainly by its own request', () => {
    const request = { url: 'https://app.example/api/attachments/a1' };
    expect(cacheKeyFor(request)).toBe(request);
  });

  it('never rewrites a page or a chunk, whatever its query', () => {
    const page = { url: 'https://app.example/trips/a/budget?offline=1' };
    const chunk = { url: 'https://app.example/_next/static/chunks/a.js?offline=1' };
    expect(cacheKeyFor(page)).toBe(page);
    expect(cacheKeyFor(chunk)).toBe(chunk);
  });
});

describe('signOutCacheNames', () => {
  it("deletes every store but this build's static store and the meta store", () => {
    expect(signOutCacheNames(['trip-planner-v6', 'teepee-static-b0', 'teepee-static-b1', 'teepee-pages-v1', 'teepee-files-v1', META_CACHE_NAME], 'b1'))
      .toEqual(['trip-planner-v6', 'teepee-static-b0', 'teepee-pages-v1', 'teepee-files-v1']);
  });

  it('deletes nothing when only the kept stores exist', () => {
    expect(signOutCacheNames(['teepee-static-b1', META_CACHE_NAME], 'b1')).toEqual([]);
  });
});

describe('the launch page (manifest start_url)', () => {
  const origin = 'https://teepee.example';
  const get = (url: string) => cacheStrategyFor({ method: 'GET', url, sameOrigin: true, routerRequest: false });

  it('is recognised by its path alone', () => {
    expect(isLaunchPage(`${origin}/launch.html`)).toBe(true);
    expect(isLaunchPage(`${origin}/launch.html?x=1`)).toBe(true);
    expect(isLaunchPage(`${origin}/trips/launch.html`)).toBe(false);
    expect(isLaunchPage('not a url')).toBe(false);
  });

  it('has its own strategy, never the private network-first navigation', () => {
    expect(get(`${origin}/launch.html`)).toBe('launch-page');
    expect(LAUNCH_HANDOVER_PATH).toBe('/');
    expect(get(`${origin}/offline.html`)).toBe('network-first');
    expect(get(`${origin}/`)).toBe('network-first');
    expect(get(`${origin}/trips`)).toBe('network-first');
    expect(cacheStrategyFor({ method: 'POST', url: `${origin}/launch.html`, sameOrigin: true, routerRequest: false })).toBe('network-only');
  });

  it('is precached beside the offline page', () => {
    expect(PRECACHED_PATHS).toEqual(['/offline.html', '/launch.html']);
  });
});

describe('fullSizeFileUrl', () => {
  it('leaves a small-copy url an attachment route, so it stays cache-first', () => {
    const url = 'https://x.test/api/attachments/p1?size=sm';
    expect(isAttachmentRoute(url)).toBe(true);
    expect(cacheStrategyFor({ method: 'GET', url, sameOrigin: true })).toBe('cache-first');
  });
  it('drops the small-copy param from an attachment url', () => {
    expect(fullSizeFileUrl('https://x.test/api/attachments/p1?size=sm')).toBe('https://x.test/api/attachments/p1');
  });
  it('keeps the other params, including the offline flag', () => {
    expect(fullSizeFileUrl('https://x.test/api/attachments/p1?size=sm&offline=1')).toBe('https://x.test/api/attachments/p1?offline=1');
  });
  it('is null for a url that is not a small copy, or not an attachment', () => {
    expect(fullSizeFileUrl('https://x.test/api/attachments/p1')).toBeNull();
    expect(fullSizeFileUrl('https://x.test/api/trips/t/cover?size=sm')).toBeNull();
  });
});

describe('Trip home answers from its saved copy first (ADR 0083)', () => {
  it('only a Trip home with no query', () => {
    expect(answersSavedCopyFirst('/trips/a', '', false)).toBe(true);
    expect(answersSavedCopyFirst('/trips/a', '?x=1', false)).toBe(false);
    expect(answersSavedCopyFirst('/trips/a/day/2026-12-07', '', false)).toBe(false);
    expect(answersSavedCopyFirst('/trips/a/budget', '', false)).toBe(false);
    expect(answersSavedCopyFirst('/trips', '', false)).toBe(false);
    expect(answersSavedCopyFirst('/trips/new', '', false)).toBe(false);
    expect(answersSavedCopyFirst('/', '', false)).toBe(false);
  });

  it('not a Trip home it answered from the saved copy a moment ago, so a failed refresh cannot reload into the copy again', () => {
    expect(answersSavedCopyFirst('/trips/a', '', true)).toBe(false);
  });

});

describe('the launch target: where the server last sent `/` (ADR 0083)', () => {
  it('lives beside the last Trip in the meta store', () => {
    expect(LAUNCH_TARGET_PATH).toBe('/__teepee/launch-target');
  });

  it('is a Trip home with no query, and nothing anywhere else', () => {
    expect(launchTargetAt('https://x.test/trips/a')).toBe('/trips/a');
    expect(launchTargetAt('https://x.test/trips')).toBeNull();
    expect(launchTargetAt('https://x.test/trips/new')).toBeNull();
    expect(launchTargetAt('https://x.test/trips/a/day/2026-12-07')).toBeNull();
    expect(launchTargetAt('https://x.test/trips/a?x=1')).toBeNull();
    expect(launchTargetAt('https://x.test/')).toBeNull();
  });

  it('a followed `/` names it where it landed; a failed one says nothing', () => {
    expect(launchTargetAfter({ ok: true, url: 'https://x.test/trips/a' })).toBe('/trips/a');
    expect(launchTargetAfter({ ok: true, url: 'https://x.test/trips' })).toBeNull();
    expect(launchTargetAfter({ ok: true, url: 'https://x.test/' })).toBeNull();
    expect(launchTargetAfter({ ok: false, url: 'https://x.test/trips/a' })).toBeUndefined();
  });
});

describe('refusesSavedCopy (ADR 0083)', () => {
  const answer = (status: number, type = 'basic', redirected = false) => ({ status, type, redirected });

  it('a 4xx, a redirect, or a followed redirect refuses the saved Trip home', () => {
    expect(refusesSavedCopy(answer(404))).toBe(true);
    expect(refusesSavedCopy(answer(403))).toBe(true);
    expect(refusesSavedCopy(answer(302))).toBe(true);
    expect(refusesSavedCopy(answer(0, 'opaqueredirect'))).toBe(true);
    expect(refusesSavedCopy(answer(200, 'basic', true))).toBe(true);
  });

  it('a fresh page or a server failure does not', () => {
    expect(refusesSavedCopy(answer(200))).toBe(false);
    expect(refusesSavedCopy(answer(500))).toBe(false);
    expect(refusesSavedCopy(answer(503))).toBe(false);
  });
});

describe("skipping the saved copy once (spec 2026-12-12)", () => {
  it("reads the path from a skip message and nothing else", () => {
    expect(skipSavedCopyPath({ type: SKIP_SAVED_COPY_MESSAGE, path: "/trips/a" })).toBe("/trips/a");
    expect(skipSavedCopyPath({ type: SKIP_SAVED_COPY_MESSAGE })).toBeNull();
    expect(skipSavedCopyPath({ type: "CLEAR_CACHE", path: "/trips/a" })).toBeNull();
    expect(skipSavedCopyPath(null)).toBeNull();
  });
  it("skips only its own path, and only for 10 seconds", () => {
    const record = { path: "/trips/a", at: 1000 };
    expect(skipsSavedCopy(record, "/trips/a", 1000 + SKIP_SAVED_COPY_TTL_MS - 1)).toBe(true);
    expect(skipsSavedCopy(record, "/trips/a", 1000 + SKIP_SAVED_COPY_TTL_MS)).toBe(false);
    expect(skipsSavedCopy(record, "/trips/b", 1001)).toBe(false);
    expect(skipsSavedCopy(null, "/trips/a", 1001)).toBe(false);
  });
});
