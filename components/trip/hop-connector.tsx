"use client";

import * as React from "react";
import { AlertTriangle, Clock } from "lucide-react";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/card";
import { travelPhrase } from "@/lib/travel-times/phrase";
import type { HopConnectorModel } from "@/lib/hop-connectors";
import { HopModeChooser } from "@/components/trip/day/hop-mode-chooser";
import { MarkFineButton, UndoFineButton } from "@/components/trip/marked-fine";

const PILL = "inline-flex shrink-0 items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground";

export function HopConnector({ tripId, model, large }: { tripId: string; model: HopConnectorModel; large?: boolean }) {
  const { warning, markedFine, chooser } = model;
  const phrase = travelPhrase({ minutes: model.minutes, mode: model.travel, estimated: model.estimated });
  const label = model.showFrom ? `${phrase} from ${model.fromTitle}` : phrase;

  return (
    <div data-slot="hop-connector" data-warned={warning ? "true" : undefined} className={cn("flex items-stretch", large ? "gap-3 max-md:gap-2" : "gap-2.5")}>
      <div aria-hidden className={cn("flex shrink-0 justify-center", large ? "w-[46px] max-md:w-[38px]" : "w-11")}>
        <span className="min-h-7 border-l-2 border-dotted border-border" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center py-1">
        {warning ? (
          <Card tone="sun" className="flex flex-col gap-2 px-3 py-2.5">
            <div className="flex items-start gap-2 text-[13px] font-semibold">
              {warning.severity === "warning" ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} aria-label="Warning" />
              ) : (
                <Clock className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} aria-hidden />
              )}
              <p className="min-w-0 flex-1">{warning.message}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <MarkFineButton tripId={tripId} target={warning.fine} />
              {chooser ? <HopModeChooser {...chooser} /> : null}
            </div>
          </Card>
        ) : (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {model.noHop ? null : chooser ? <HopModeChooser {...chooser} pill={label} /> : <span className={PILL}>{label}</span>}
            {markedFine ? (
              <>
                <span className="text-xs text-muted-foreground">Marked fine by {markedFine.markedByName}</span>
                <UndoFineButton tripId={tripId} flagId={markedFine.flagId} />
              </>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
