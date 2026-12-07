"use client";

import * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsiveMenu, ResponsiveMenuContent, ResponsiveMenuItem, ResponsiveMenuTrigger } from "@/components/ui/responsive-menu";
import { BlobImage } from "@/components/outbox/blob-image";
import { OutboxChip } from "@/components/outbox/outbox-chip";
import { SnackPhotoPlaceholder, photoFrame } from "@/components/snacks/snack-photo-placeholder";
import { SnackFormSheet } from "@/components/snacks/snack-form-sheet";
import { VerdictArea } from "@/components/snacks/snack-card";
import type { OutboxItem } from "@/lib/outbox/types";
import type { SnackStopOption } from "@/lib/snacks";

export function PendingSnackCard({
  item,
  tripId,
  dates,
  stopOptionsByDate,
}: {
  item: Extract<OutboxItem, { kind: "snack" }>;
  tripId: string;
  dates: readonly string[];
  stopOptionsByDate: Record<string, SnackStopOption[]>;
}) {
  const [editOpen, setEditOpen] = React.useState(false);
  const { snack, photo } = item;
  const stopName = (stopOptionsByDate[snack.date] ?? []).find((s) => s.id === snack.stopId)?.name;
  const meta = [snack.where, stopName].filter(Boolean).join(" · ");

  return (
    <article data-snack data-snack-waiting className="flex min-w-0 flex-col gap-3 rounded-[14px] border-2 border-border bg-card p-3">
      <div className="flex min-w-0 items-start gap-3">
        {photo ? (
          <BlobImage blob={photo.small ?? photo.file} className={`${photoFrame(false)} object-cover`} />
        ) : (
          <SnackPhotoPlaceholder tile={false} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-start gap-2">
            <h3 className="min-w-0 flex-1 break-words pt-1 font-display text-[17px] font-extrabold leading-tight tracking-[-0.02em] text-foreground">
              {snack.name}
            </h3>
            <ResponsiveMenu>
              <ResponsiveMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`More for ${snack.name}`} className="-mr-1.5 -mt-1 size-10 shrink-0">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </ResponsiveMenuTrigger>
              <ResponsiveMenuContent align="end" title={snack.name}>
                <ResponsiveMenuItem onSelect={() => setEditOpen(true)}>Edit</ResponsiveMenuItem>
              </ResponsiveMenuContent>
            </ResponsiveMenu>
          </div>
          {meta ? <p className="min-w-0 break-words text-[13px] font-semibold text-muted-foreground">{meta}</p> : null}
          <OutboxChip status={item.status} className="self-start" />
        </div>
      </div>
      <VerdictArea tripId={tripId} snackId={item.id} verdicts={[]} myVerdict={null} own={item} />
      <SnackFormSheet
        tripId={tripId}
        open={editOpen}
        onOpenChange={setEditOpen}
        date={snack.date}
        dates={dates}
        stopOptionsByDate={stopOptionsByDate}
        pending={item}
      />
    </article>
  );
}
