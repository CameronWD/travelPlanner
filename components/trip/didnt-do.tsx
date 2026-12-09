"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  ResponsiveMenu,
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuTrigger,
} from "@/components/ui/responsive-menu";
import { useUndoableAction } from "@/components/ui/use-undoable-action";
import { useUnscheduleItem, type UnscheduleIntent } from "@/components/trip/use-unschedule-item";
import { rescheduleItem, setItemSkipped } from "@/server/actions/items";

export type DidntDo = UnscheduleIntent & {
  skipped: boolean;
  laterDays: { iso: string; label: string }[];
};

const DIDNT_DO_IT = "Didn't do it";

export function DidntDoChoice({ didntDo, onMoved }: { didntDo: DidntDo; onMoved: () => void }) {
  const [shown, setShown] = React.useState({ from: didntDo.skipped, skipped: didntDo.skipped });
  if (shown.from !== didntDo.skipped) setShown({ from: didntDo.skipped, skipped: didntDo.skipped });
  const show = (skipped: boolean) => setShown((s) => ({ ...s, skipped }));

  const [step, setStep] = React.useState<"choose" | "days">("choose");

  const skip = useUndoableAction({
    apply: ({ skipped }: { itemId: string; skipped: boolean }) => show(skipped),
    persist: ({ itemId, skipped }) => setItemSkipped(itemId, skipped),
    revert: ({ skipped }) => show(!skipped),
    undo: ({ itemId, skipped }) => setItemSkipped(itemId, !skipped),
    applyUndo: ({ skipped }) => show(!skipped),
    revertUndo: ({ skipped }) => show(skipped),
    done: ({ skipped }) => ({ title: skipped ? "Skipped" : "Un-skipped" }),
  });

  const unschedule = useUnscheduleItem();

  const move = useUndoableAction({
    persist: ({ itemId, to }: { itemId: string; from: string; to: string; label: string }) => rescheduleItem(itemId, to),
    undo: ({ itemId, from }) => rescheduleItem(itemId, from),
    done: ({ label }) => ({ title: `Moved to ${label}` }),
  });

  if (shown.skipped) {
    return (
      <Button type="button" variant="secondary" onClick={() => void skip.run({ itemId: didntDo.itemId, skipped: false })}>
        Un-skip
      </Button>
    );
  }

  return (
    <ResponsiveMenu onOpenChange={(open) => !open && setStep("choose")}>
      <ResponsiveMenuTrigger asChild>
        <Button type="button" variant="secondary">
          {DIDNT_DO_IT}
        </Button>
      </ResponsiveMenuTrigger>
      <ResponsiveMenuContent align="end" title={DIDNT_DO_IT}>
        {step === "choose" ? (
          <>
            <ResponsiveMenuItem onSelect={() => void skip.run({ itemId: didntDo.itemId, skipped: true })}>Skipped</ResponsiveMenuItem>
            <ResponsiveMenuItem
              onSelect={(e) => {
                e.preventDefault();
                setStep("days");
              }}
            >
              Not today
            </ResponsiveMenuItem>
          </>
        ) : (
          <>
            <ResponsiveMenuItem
              onSelect={() => void unschedule.run(didntDo).then((ok) => ok && onMoved())}
            >
              Back to things to do
            </ResponsiveMenuItem>
            {didntDo.laterDays.map((d) => (
              <ResponsiveMenuItem
                key={d.iso}
                onSelect={() =>
                  void move.run({ itemId: didntDo.itemId, from: didntDo.date, to: d.iso, label: d.label }).then((ok) => ok && onMoved())
                }
              >
                {d.label}
              </ResponsiveMenuItem>
            ))}
          </>
        )}
      </ResponsiveMenuContent>
    </ResponsiveMenu>
  );
}
