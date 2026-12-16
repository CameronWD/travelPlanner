"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnplannedSheet } from "@/components/unplanned/unplanned-sheet";

export function UnplannedButton({
  tripId,
  date,
  stopId,
  rankNear,
}: {
  tripId: string;
  date: string;
  stopId: string | null;
  rankNear?: { lat: number; lng: number };
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" variant="secondary" shape="pill" size="md" onClick={() => setOpen(true)}>
        <Sparkles className="size-4" aria-hidden="true" />
        Something unplanned
      </Button>
      <UnplannedSheet tripId={tripId} date={date} stopId={stopId} rankNear={rankNear} open={open} onOpenChange={setOpen} />
    </>
  );
}
