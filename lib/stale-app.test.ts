// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const SENTINEL = new Error('unrecognised');
vi.mock('next/navigation', () => ({
  unstable_isUnrecognizedActionError: (error: unknown) => error === SENTINEL,
}));

import {
  FRONT_WINDOW_MS,
  AUTO_UPDATE_WAIT_MS,
  markAppStale,
  isAppStale,
  subscribeAppStale,
  noteStaleApp,
  shouldAutoUpdate,
  readAutoUpdateAt,
  stampAutoUpdate,
  updateApp,
  resetStaleAppForTests,
} from './stale-app';

beforeEach(() => {
  resetStaleAppForTests();
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('stale signal', () => {
  it('flips once and notifies a subscriber once across two marks', () => {
    const listener = vi.fn();
    subscribeAppStale(listener);
    expect(isAppStale()).toBe(false);
    markAppStale();
    markAppStale();
    expect(isAppStale()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not call an unsubscribed listener', () => {
    const listener = vi.fn();
    subscribeAppStale(listener)();
    markAppStale();
    expect(listener).not.toHaveBeenCalled();
  });

  it('marks stale only for the unrecognised-action error', () => {
    expect(noteStaleApp(new Error('x'))).toBe(false);
    expect(isAppStale()).toBe(false);
    expect(noteStaleApp(SENTINEL)).toBe(true);
    expect(isAppStale()).toBe(true);
  });
});

describe('shouldAutoUpdate', () => {
  const base = { stale: true, visible: true, online: true, now: 100_000, frontAt: 95_000, lastAutoAt: null };

  it('is true for the base case', () => {
    expect(shouldAutoUpdate(base)).toBe(true);
  });

  it.each([
    ['not stale', { stale: false }],
    ['hidden', { visible: false }],
    ['offline', { online: false }],
    ['outside the front window', { frontAt: 100_000 - FRONT_WINDOW_MS - 1 }],
    ['updated too recently', { lastAutoAt: 100_000 - AUTO_UPDATE_WAIT_MS + 1 }],
    ['offline right as it came to the front', { online: false, frontAt: 100_000 }],
  ])('is false when %s', (_name, change) => {
    expect(shouldAutoUpdate({ ...base, ...change })).toBe(false);
  });

  it('is true exactly at the wait boundary', () => {
    expect(shouldAutoUpdate({ ...base, lastAutoAt: 100_000 - AUTO_UPDATE_WAIT_MS })).toBe(true);
  });
});

describe('auto-update stamp', () => {
  it('round-trips and reads null when empty or not a number', () => {
    expect(readAutoUpdateAt()).toBeNull();
    sessionStorage.setItem('teepee.staleApp.autoUpdateAt', 'abc');
    expect(readAutoUpdateAt()).toBeNull();
    expect(stampAutoUpdate(5)).toBe(true);
    expect(readAutoUpdateAt()).toBe(5);
  });

  it('reports blocked storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readAutoUpdateAt()).toBe('blocked');
    expect(stampAutoUpdate(5)).toBe(false);
  });
});

describe('updateApp', () => {
  const reload = vi.fn();

  beforeEach(() => {
    reload.mockClear();
    vi.stubGlobal('location', { pathname: '/trips/abc', reload });
  });

  function stubController(postMessage: (message: unknown, transfer: Transferable[]) => void) {
    vi.stubGlobal('navigator', { serviceWorker: { controller: { postMessage } } });
  }

  it('reloads at once with no controller', async () => {
    vi.stubGlobal('navigator', { serviceWorker: {} });
    await updateApp();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits 500 ms for a worker that never answers', async () => {
    vi.useFakeTimers();
    stubController(() => {});
    const done = updateApp();
    await vi.advanceTimersByTimeAsync(499);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads without waiting when the worker answers, after sending the message', async () => {
    const realSetTimeout = setTimeout;
    vi.useFakeTimers();
    const postMessage = vi.fn((_message: unknown, transfer: Transferable[]) => {
      (transfer[0] as MessagePort).postMessage({ skipSavedCopy: true });
    });
    stubController(postMessage);
    const done = updateApp();
    await new Promise((resolve) => realSetTimeout(resolve, 50));
    expect(reload).toHaveBeenCalledTimes(1);
    await done;
    expect(postMessage.mock.calls[0][0]).toEqual({ type: 'SKIP_SAVED_COPY', path: '/trips/abc' });
  });

  it('still reloads when postMessage throws', async () => {
    stubController(() => {
      throw new Error('nope');
    });
    await updateApp();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
