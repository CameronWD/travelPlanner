"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toastRefused, toastRejected } from "@/components/ui/action-failure";
import { setTransportArrival } from "@/server/actions/transport";

const CHIP =
  "tap-target inline-flex shrink-0 items-center rounded-md border-2 border-border bg-card px-2 py-0.5 text-xs font-bold focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50";

export function SetArrivalButton({ tripId, rearrive }: { tripId: string; rearrive: { transportId: string; arrAt: string; label: string } }) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const run = () =>
    startTransition(async () => {
      try {
        const r = await setTransportArrival(tripId, rearrive.transportId, rearrive.arrAt);
        if ("error" in r) toastRefused({ success: false, errors: { _: [r.error] } }, "Couldn’t set the arrival.");
        else router.refresh();
      } catch {
        toastRejected("Couldn’t set the arrival.");
      }
    });
  return (
    <button type="button" disabled={isPending} aria-busy={isPending || undefined} onClick={run} className={CHIP}>
      {rearrive.label}
    </button>
  );
}
