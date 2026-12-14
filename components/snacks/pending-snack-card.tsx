"use client";

import * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { ResponsiveMenu, ResponsiveMenuContent, ResponsiveMenuItem, ResponsiveMenuTrigger } from "@/components/ui/responsive-menu";
import { BlobImage } from "@/components/outbox/blob-image";
import { LastTry } from "@/components/outbox/last-try";
import { OutboxChip } from "@/components/outbox/outbox-chip";
import { useOutbox } from "@/components/outbox/outbox-context";
import { SnackPhotoPlaceholder, photoFrame } from "@/components/snacks/snack-photo-placeholder";
import { SnackFormSheet } from "@/components/snacks/snack-form-sheet";
import { VerdictArea } from "@/components/snacks/snack-card";
import { photoUnreadable, type OutboxItem } from "@/lib/outbox/types";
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
  const [error, setError] = React.useState<string | null>(null);
  const outbox = useOutbox();
  const { confirm, dialog } = useConfirm();
  const { snack, photo } = item;
  const stopName = (stopOptionsByDate[snack.date] ?? []).find((s) => s.id === snack.stopId)?.name;
  const unreadable = photoUnreadable(item);
  const meta = [snack.where, stopName].filter(Boolean).join(" · ");

  async function handleRetry() {
    setError(null);
    try {
      await outbox.retry(item.id);
    } catch {
      setError("Couldn’t try again just now. Try again.");
    }
  }

  async function handleDiscard() {
    const confirmed = await confirm({
      title: "Discard this snack?",
      description: "It hasn’t been sent, so it only leaves this phone.",
      confirmLabel: "Discard",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await outbox.discard(item.id);
    } catch {
      setError("Couldn’t discard that. Try again.");
    }
  }

  return (
    <article data-snack data-snack-waiting className="flex min-w-0 flex-col gap-3 rounded-md border-2 border-border bg-card p-3">
      {dialog}
      <div className="flex min-w-0 items-start gap-3">
        {photo && !unreadable ? (
          <BlobImage blob={photo.small ?? photo.file} className={`${photoFrame(false)} object-cover`} />
        ) : (
          <SnackPhotoPlaceholder tile={false} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-start gap-2">
            <h3 className="min-w-0 flex-1 break-words pt-1 font-display text-title font-extrabold leading-tight tracking-[-0.02em] text-foreground">
              {snack.name}
            </h3>
            <ResponsiveMenu>
              <ResponsiveMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`More for ${snack.name}`} className="-mr-1.5 -mt-1 shrink-0">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </ResponsiveMenuTrigger>
              <ResponsiveMenuContent align="end" title={snack.name}>
                <ResponsiveMenuItem onSelect={() => setEditOpen(true)}>Edit</ResponsiveMenuItem>
              </ResponsiveMenuContent>
            </ResponsiveMenu>
          </div>
          {meta ? <p className="min-w-0 break-words text-meta font-semibold text-muted-foreground">{meta}</p> : null}
          <OutboxChip status={item.status} className="self-start" />
          <LastTry item={item} />
        </div>
      </div>
      {item.status === "failed" ? (
        <div className="flex flex-wrap items-center gap-2">
          <FormError>{item.error ?? undefined}</FormError>
          {unreadable ? (
            <p className="text-meta text-muted-foreground">Edit it to pick the photo again, or discard it.</p>
          ) : (
            <Button variant="secondary" size="sm" onClick={handleRetry}>
              Try again
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={handleDiscard}>
            Discard
          </Button>
        </div>
      ) : null}
      <FormError>{error ?? undefined}</FormError>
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
