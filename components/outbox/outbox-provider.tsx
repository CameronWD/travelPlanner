"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OutboxContext, type Outbox } from "@/components/outbox/outbox-context";
import { drainOutbox } from "@/lib/outbox/drain";
import { createIdbOutboxStore } from "@/lib/outbox/idb-store";
import { requestTripRefresh } from "@/lib/trip-refresh";
import { warmImageCompression } from "@/lib/image-compress";
import { sendOutboxItem } from "@/components/outbox/send";
import type { OutboxStore } from "@/lib/outbox/store";
import type { OutboxItem } from "@/lib/outbox/types";

const SENT_KEEP_MS = 120_000;
const DIALOG_RECHECK_MS = 1_000;
const OPEN_DIALOG = '[role="dialog"]';

class StaleRead extends Error {}
class Unmounted extends Error {}

const isPending = (item: OutboxItem) => item.status === "waiting" || item.status === "sending";

const revisionOf = (revisions: Map<string, number>, id: string) => revisions.get(id) ?? 0;

export function OutboxProvider({
  userId,
  tripId,
  store: injected,
  children,
}: {
  userId: string;
  tripId: string;
  store?: OutboxStore;
  children: ReactNode;
}) {
  const [store] = useState(() => injected ?? createIdbOutboxStore());
  const [items, setItems] = useState<OutboxItem[]>([]);

  const loads = useRef(0);
  const reload = useCallback(async () => {
    const load = ++loads.current;
    try {
      const next = await store.listFor(userId, tripId);
      if (load === loads.current) setItems(next);
    } catch {}
  }, [store, userId, tripId]);

  // Read-modify-writes from here and the drain's "mark sending" step take turns, and each edit bumps
  // a revision: a drain that read an item before an edit landed must not send (and overwrite) the old copy.
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const exclusive = useCallback(<T,>(run: () => Promise<T>): Promise<T> => {
    const result = turn.current.then(run);
    turn.current = result.catch(() => {});
    return result;
  }, []);
  const revisions = useRef(new Map<string, number>());

  const current = useCallback(
    async (id: string) => (await store.listFor(userId, tripId)).find((item) => item.id === id),
    [store, userId, tripId],
  );

  const alive = useRef(true);
  const readAt = useRef(new Map<string, number>());
  const sentInRun = useRef(false);
  const drainStore = useMemo<OutboxStore>(
    () => ({
      async listFor(u, t) {
        const list = await store.listFor(u, t);
        readAt.current = new Map(list.map((item) => [item.id, revisionOf(revisions.current, item.id)]));
        return list;
      },
      async put(item) {
        if (item.status === "sending") {
          if (!alive.current) throw new Unmounted();
          await exclusive(async () => {
            if (readAt.current.get(item.id) !== revisionOf(revisions.current, item.id)) throw new StaleRead();
            await store.put(item);
          });
        } else {
          await store.put(item);
          if (item.status === "sent") sentInRun.current = true;
        }
        void reload();
      },
      async remove(id) {
        await store.remove(id);
        void reload();
      },
    }),
    [store, exclusive, reload],
  );

  const inflight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const wake = useRef(false);
  const recover = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drainRef = useRef<() => void>(() => {});

  const wakeHead = useCallback(
    () =>
      exclusive(async () => {
        const head = (await store.listFor(userId, tripId)).find(isPending);
        if (head && head.nextAttemptAt > 0) await store.put({ ...head, nextAttemptAt: 0 });
      }),
    [exclusive, store, userId, tripId],
  );

  // A "sending" item at mount is one a closed tab cut off; it is waiting again, not in flight.
  const recoverSending = useCallback(
    () =>
      exclusive(async () => {
        for (const item of await store.listFor(userId, tripId)) {
          if (item.status === "sending") await store.put({ ...item, status: "waiting" });
        }
      }),
    [exclusive, store, userId, tripId],
  );

  const drain = useCallback(
    (opts: { wake?: boolean } = {}) => {
      if (opts.wake) wake.current = true;
      if (inflight.current) {
        again.current = true;
        return;
      }
      clearTimeout(timer.current);
      inflight.current = (async () => {
        let blocked = false;
        sentInRun.current = false;
        if (recover.current) {
          recover.current = false;
          await recoverSending();
        }
        do {
          again.current = false;
          if (typeof navigator !== "undefined" && navigator.onLine === false) break;
          try {
            if (wake.current) {
              wake.current = false;
              await wakeHead();
            }
            const result = await drainOutbox({ store: drainStore, userId, tripId, now: Date.now, send: sendOutboxItem });
            blocked = result.blocked;
          } catch (error) {
            if (error instanceof StaleRead) again.current = true;
          }
        } while (again.current && alive.current);
        inflight.current = null;
        if (sentInRun.current) requestTripRefresh();
        await reload();
        if (!blocked || !alive.current) return;
        const head = (await store.listFor(userId, tripId)).find(isPending);
        if (head && alive.current) {
          timer.current = setTimeout(() => drainRef.current(), Math.max(0, head.nextAttemptAt - Date.now()));
        }
      })().catch(() => {
        inflight.current = null;
      });
    },
    [drainStore, reload, store, userId, tripId, wakeHead, recoverSending],
  );

  useEffect(() => {
    drainRef.current = drain;
  }, [drain]);

  useEffect(() => {
    alive.current = true;
    drain();
    const onOnline = () => drain({ wake: true });
    const onVisible = () => {
      if (document.visibilityState === "visible") drain({ wake: true });
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive.current = false;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(timer.current);
    };
  }, [drain]);

  useEffect(() => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) ric(warmImageCompression);
    else setTimeout(warmImageCompression, 1500);
  }, []);

  const sentSince = useRef(new Map<string, number>());
  useEffect(() => {
    const now = Date.now();
    const sent = items.filter((item) => item.status === "sent");
    for (const item of sent) if (!sentSince.current.has(item.id)) sentSince.current.set(item.id, now);
    if (sent.length === 0) return;
    const due = Math.min(...sent.map((item) => sentSince.current.get(item.id)! + SENT_KEEP_MS));
    // An open dialog holds back the page's refresh (TripRefresher), so a sent item stays until it can show.
    const prune = async () => {
      if (document.querySelector(OPEN_DIALOG)) {
        id = setTimeout(prune, DIALOG_RECHECK_MS);
        return;
      }
      const at = Date.now();
      const expired = sent.filter((item) => sentSince.current.get(item.id)! + SENT_KEEP_MS <= at);
      try {
        for (const item of expired) {
          await store.remove(item.id);
          sentSince.current.delete(item.id);
        }
      } catch {}
      await reload();
    };
    let id = setTimeout(prune, Math.max(0, due - now));
    return () => clearTimeout(id);
  }, [items, reload, store]);

  const enqueue = useCallback(
    async (item: OutboxItem) => {
      await store.put(item);
      await reload();
      drain();
    },
    [store, reload, drain],
  );

  const update = useCallback(
    async (item: OutboxItem) => {
      await exclusive(async () => {
        const stored = await current(item.id);
        if (!stored || stored.status === "sending" || stored.status === "sent") {
          throw new Error(`Outbox item ${item.id} can't be changed while ${stored?.status ?? "missing"}.`);
        }
        const { status, error, attempts, nextAttemptAt } = stored;
        await store.put({ ...item, status, error, attempts, nextAttemptAt });
        revisions.current.set(item.id, revisionOf(revisions.current, item.id) + 1);
      });
      await reload();
      drain();
    },
    [exclusive, current, store, reload, drain],
  );

  const discard = useCallback(
    async (id: string) => {
      await exclusive(async () => {
        await store.remove(id);
        revisions.current.set(id, revisionOf(revisions.current, id) + 1);
      });
      await reload();
    },
    [exclusive, store, reload],
  );

  const retry = useCallback(
    async (id: string) => {
      await exclusive(async () => {
        const stored = await current(id);
        if (stored?.status !== "failed") return;
        await store.put({ ...stored, status: "waiting", error: null, attempts: 0, nextAttemptAt: 0 });
      });
      await reload();
      drain({ wake: true });
    },
    [exclusive, current, store, reload, drain],
  );

  const pruneSeen = useCallback(
    (serverIds: readonly string[]) => {
      const seen = new Set(serverIds);
      const gone = items.filter((item) => item.status === "sent" && seen.has(item.id));
      if (gone.length === 0) return;
      for (const item of gone) sentSince.current.delete(item.id);
      void Promise.all(gone.map((item) => store.remove(item.id)))
        .then(reload)
        .catch(() => {});
    },
    [items, store, reload],
  );

  const value = useMemo<Outbox>(
    () => ({ userId, items, enqueue, update, discard, retry, pruneSeen }),
    [userId, items, enqueue, update, discard, retry, pruneSeen],
  );

  return <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>;
}

export { useOutbox, type Outbox } from "@/components/outbox/outbox-context";
