"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BookingImportButton } from "@/components/booking-import/booking-import-sheet";
import type { RouteMapStop } from "@/components/trip/route-map";
import type { HomeMapPoint } from "@/lib/route-map";
import type { PlanSummary } from "@/lib/plan-overview";
import { FitStrip } from "./fit-tile";
import { PlanMapDialog } from "./plan-mini-map";
import { usePlanBody } from "./plan-body";

interface PlanExtrasProps {
  tripId: string;
  aiConfigured: boolean;
}

/** PLAN.md §1.1 header pills: Import a booking · the ink "Add a stop". */
export function PlanHeaderActions({ tripId, aiConfigured }: PlanExtrasProps) {
  return (
    <>
      {aiConfigured && <BookingImportButton tripId={tripId} />}
      <PlanAddStopButton />
    </>
  );
}

function PlanAddStopButton() {
  const { actions } = usePlanBody();
  return (
    <Button variant="primary" size="md" onClick={actions.addStop}>
      <Plus aria-hidden="true" />
      Add a stop
    </Button>
  );
}

/** PLAN.md §7.1 mobile Fit strip, with its Map button opening the full route map. */
export function PlanFitStrip({
  summary,
  showSummary,
  stops,
  home,
  legPaths,
}: {
  summary: PlanSummary;
  showSummary: boolean;
  stops: RouteMapStop[];
  home: HomeMapPoint | null;
  legPaths?: Record<string, string>;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <FitStrip summary={summary} showSummary={showSummary} onOpenMap={stops.length >= 2 ? () => setOpen(true) : undefined} />
      <PlanMapDialog open={open} onOpenChange={setOpen} stops={stops} home={home} legPaths={legPaths} />
    </>
  );
}
