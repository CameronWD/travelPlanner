"use client";

import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { SnackFormSheet } from "@/components/snacks/snack-form-sheet";
import { tripPath } from "@/lib/trip-path";
import type { SnackStopRef } from "@/lib/snacks";

export interface TodaysSnacksProps {
  tripId: string;
  slug: string;
  date: string;
  stopOptions: SnackStopRef[];
  waiting: number;
}

export function TodaysSnacks({ tripId, slug, date, stopOptions, waiting }: TodaysSnacksProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="todays-snacks">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="pressable inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 border-border bg-foreground px-gutter text-body font-extrabold text-background shadow-pop shadow-pop-coral"
      >
        <Plus className="size-4" strokeWidth={3} aria-hidden="true" />
        Add a snack
      </button>
      {waiting > 0 ? (
        <Link
          prefetch={false}
          href={tripPath(slug, "/snacks")}
          className="inline-flex min-h-11 items-center text-body font-bold text-foreground underline-offset-2 hover:underline"
        >
          {waiting} waiting on you
        </Link>
      ) : null}
      <SnackFormSheet
        tripId={tripId}
        open={open}
        onOpenChange={setOpen}
        date={date}
        dates={[date]}
        stopOptionsByDate={{ [date]: stopOptions }}
      />
    </div>
  );
}
