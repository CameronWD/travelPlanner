import { unstable_isUnrecognizedActionError } from 'next/navigation';
import { SKIP_SAVED_COPY_MESSAGE } from '@/lib/offline';

export const FRONT_WINDOW_MS = 10_000;
export const AUTO_UPDATE_WAIT_MS = 600_000;
const WORKER_ANSWER_WAIT_MS = 500;
const AUTO_UPDATE_KEY = 'teepee.staleApp.autoUpdateAt';

let stale = false;
const listeners = new Set<() => void>();

export function markAppStale(): void {
  if (stale) return;
  stale = true;
  for (const listener of [...listeners]) listener();
}

export function isAppStale(): boolean {
  return stale;
}

export function subscribeAppStale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function noteStaleApp(error: unknown): boolean {
  if (!unstable_isUnrecognizedActionError(error)) return false;
  markAppStale();
  return true;
}

export function shouldAutoUpdate(input: {
  stale: boolean;
  visible: boolean;
  online: boolean;
  now: number;
  frontAt: number;
  lastAutoAt: number | null;
}): boolean {
  return (
    input.stale &&
    input.visible &&
    input.online &&
    input.now - input.frontAt <= FRONT_WINDOW_MS &&
    (input.lastAutoAt === null || input.now - input.lastAutoAt >= AUTO_UPDATE_WAIT_MS)
  );
}

export function readAutoUpdateAt(): number | null | 'blocked' {
  try {
    const raw = sessionStorage.getItem(AUTO_UPDATE_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return 'blocked';
  }
}

export function stampAutoUpdate(now: number): boolean {
  try {
    sessionStorage.setItem(AUTO_UPDATE_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

export async function updateApp(): Promise<void> {
  const controller = navigator.serviceWorker?.controller;
  if (controller) {
    await new Promise<void>((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(resolve, WORKER_ANSWER_WAIT_MS);
      channel.port1.onmessage = () => {
        clearTimeout(timer);
        resolve();
      };
      try {
        controller.postMessage({ type: SKIP_SAVED_COPY_MESSAGE, path: location.pathname }, [channel.port2]);
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }
  window.location.reload();
}

export function resetStaleAppForTests(): void {
  stale = false;
  listeners.clear();
}
