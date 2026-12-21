"use client";

import { useEffect, useRef } from "react";
import { reconcileDevice } from "@/server/actions/devices";
import { readLocalDeviceState } from "@/components/account/device-state";

/**
 * Report this **Device** to the server on every visit.
 *
 * It mounts in the authenticated root layout, so the trips list, the Globe
 * and Account count too (follow-up item 4) — which is what makes `lastSeenAt`
 * mean "last used the app" rather than "last opened Settings".
 *
 * It only ever reports a subscription that ALREADY exists. Creating one here
 * would be granting notification permission on a Traveller's behalf, which is
 * theirs to give from the Account page.
 *
 * It reports again when the app returns to the foreground if six hours have
 * passed.
 *
 * Silent by design: the write is one nobody asked for, and Account is where
 * the state is explained. A ref guards against the mount report running twice
 * under React strict mode.
 */
const RESEND_AFTER_MS = 6 * 60 * 60 * 1000;

export function DeviceSync() {
  const reported = useRef(false);
  const lastAt = useRef(0);
  const inFlight = useRef(false);

  useEffect(() => {
    function report() {
      if (inFlight.current) return;

      // Read at call time, not module load: a top-level constant would freeze
      // in whatever NEXT_PUBLIC_VAPID_PUBLIC_KEY was at import — which is also
      // what makes this testable, since a test can stub the env only once the
      // component is already mounting.
      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
      if (!vapidPublicKey) return;

      inFlight.current = true;
      void (async () => {
        try {
          const state = await readLocalDeviceState();
          if (!state.endpoint || !state.keys) return;

          await reconcileDevice({
            endpoint: state.endpoint,
            keys: state.keys,
            userAgent: navigator.userAgent,
          });
          // Only a report that landed counts, so a failure (offline right
          // after landing) is retried on the next foreground.
          lastAt.current = Date.now();
        } catch (err) {
          // A failed report leaves the stored state as it was — wrong, but no
          // worse than before, and Account says so out loud.
          console.error("[DeviceSync] failed to report this device:", err);
        } finally {
          inFlight.current = false;
        }
      })();
    }

    if (!reported.current) {
      reported.current = true;
      report();
    }

    function onVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastAt.current > RESEND_AFTER_MS) report();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  return null;
}
