"use client";

import * as React from "react";
import { AppLink } from "@/components/navigation/app-link";
import {
  FileText,
  Image as ImageIcon,
  File,
  Trash2,
  Upload,
  ExternalLink,
  Loader2,
  Paperclip,
  Pencil,
  MoveRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { deleteAttachment } from "@/server/actions/attachments";
import type { TargetType } from "@/lib/enum-values";
import { AnimatedList, AnimatedItem } from "@/components/ui/animated-list";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toastRefused, toastRejected } from "@/components/ui/action-failure";
import { ATTACHMENT_MIMES, mimeLabel } from "@/lib/attachment-mimes";
import { StagedUploadTray, useStagedUploads } from "@/components/trip/staged-upload-tray";
import { attachmentName } from "@/lib/attachment-name";
import { formatBytes } from "@/lib/format-bytes";
import { AttachmentLink } from "@/components/trip/attachment-link";
import { MiddleTruncate } from "@/components/trip/middle-truncate";
import type { AttachmentView } from "@/lib/attachment-view";

export type { AttachmentView };

export interface AttachmentListProps {
  /** Trip-scoped attachments set `tripId`; Globe-scoped (Marker) attachments set `globeId`. Exactly one. */
  tripId?: string;
  globeId?: string;
  targetType: TargetType;
  targetId?: string;
  attachments: AttachmentView[];
  /**
   * If true, show a denser layout: smaller text, tighter row padding, and no
   * file-size label. Useful in sidebar or grouped-file contexts.
   */
  compact?: boolean;
  /**
   * Whether to show the upload trigger (dropzone / inline label). Defaults to
   * true so all existing callers are byte-identical. Set to false on grouped
   * entity lists where there is no single upload target.
   */
  showUpload?: boolean;
  /** Files page only: open the Rename dialog for this file. */
  onRename?: (att: AttachmentView) => void;
  /** Files page only: open the Move dialog for this file. */
  onMove?: (att: AttachmentView) => void;
  /** Files page only: the whole card is the link that opens the file. */
  cardLink?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function MimeIcon({ mime, className }: { mime: string; className?: string }) {
  if (mime.startsWith("image/")) {
    return <ImageIcon className={cn("text-hue-sky-text", className)} aria-hidden />;
  }
  if (mime === "application/pdf") {
    return <FileText className={cn("text-coral-text", className)} aria-hidden />;
  }
  return <File className={cn("text-muted-foreground", className)} aria-hidden />;
}

/** Kit file tile label (together.jsx Files): "PDF" / "IMG" / "TXT" / "FILE". */
function tileLabel(mime: string): string {
  if (mime.startsWith("image/")) return "IMG";
  if (mime === "application/pdf") return "PDF";
  if (mime === "text/plain") return "TXT";
  return "FILE";
}

/**
 * Kit tile tone by what the file belongs to (together.jsx Files: coral
 * transport, lilac stay, teal trip, sun thing-to-do). Stops share the route
 * accent (teal); Journal the Journal hub tile (lilac); Snacks sun, the one tone not shared with the Journal photo they sit beside; Markers stay white.
 */
const TILE_TONE: Record<TargetType, string> = {
  TRIP: "island bg-teal text-on-accent",
  STOP: "island bg-teal text-on-accent",
  TRANSPORT: "island bg-coral text-on-accent",
  ACCOMMODATION: "island bg-lilac text-on-accent",
  ITEM: "island bg-sun text-on-accent",
  JOURNAL: "island bg-lilac text-on-accent",
  SNACK: "island bg-sun text-on-accent",
  MARKER: "bg-card text-foreground",
};

/** 44px icon target for card actions (links and buttons alike). */
const CARD_ACTION =
  "inline-flex size-11 items-center justify-center rounded-md transition-colors focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring";

const MONTH_SHORT_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Format a Date as "D MMM YYYY" using UTC calendar date (e.g. "1 Jan 2026"). */
function formatAddedDate(date: Date): string {
  return `${date.getUTCDate()} ${MONTH_SHORT_LABELS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AttachmentList({
  tripId,
  globeId,
  targetType,
  targetId,
  attachments,
  compact = false,
  showUpload = true,
  onRename,
  onMove,
  cardLink = false,
}: AttachmentListProps) {
  const [isPending, startTransition] = React.useTransition();
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const tray = useStagedUploads({ tripId, globeId, targetType, targetId });
  const [dragging, setDragging] = React.useState(false);
  const { confirm, dialog } = useConfirm();

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    void tray.addFiles(files);
  }

  async function handleDelete(att: AttachmentView) {
    const id = att.id;
    const journal = (att.place?.targetType ?? targetType) === "JOURNAL";
    const confirmed = await confirm({
      title: journal ? "Remove your entry for this day?" : `Delete “${attachmentName(att)}”?`,
      description: journal ? "Your photo and caption go." : "This attachment will be permanently removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;
    setDeletingId(id);
    startTransition(async () => {
      try {
        const r = await deleteAttachment(id);
        if (!r.success) toastRefused(r, "Couldn’t delete that file.");
      } catch {
        toastRejected("Couldn’t delete that file.");
      } finally {
        setDeletingId(null);
      }
    });
  }

  const inputId = `upload-${tripId ?? globeId}-${targetType}-${targetId ?? "root"}`;
  const uploading = tray.uploading;
  const busy = uploading || tray.preparing;

  const dropTarget = {
    "data-dragging": dragging ? "true" : undefined,
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      void tray.addFiles(Array.from(e.dataTransfer.files));
    },
  };

  const fileInput = (
    <input
      id={inputId}
      type="file"
      multiple
      accept={ATTACHMENT_MIMES.join(",")}
      className="sr-only"
      onChange={handleFileChange}
      disabled={uploading}
    />
  );

  // ── Compact: dense list for dialogs, popovers and cards (unchanged shape) ──
  if (compact) {
    return (
      <>
      {dialog}
      <div className="space-y-3">
        {attachments.length > 0 ? (
          <AnimatedList as="ul" className="divide-y divide-border rounded-xl border border-border bg-card">
            {attachments.map((att) => (
              <AnimatedItem key={att.id} as="li" className="flex items-center gap-3 px-4 py-2">
                <MimeIcon mime={att.mime} className="size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="min-w-0 font-semibold text-meta text-foreground" title={attachmentName(att)}><MiddleTruncate text={attachmentName(att)} /></p>
                  {att.title ? (
                    <p className="truncate text-caption text-muted-foreground">{att.filename}</p>
                  ) : null}
                  {att.owner ? (
                    <p className="mt-0.5 truncate text-meta font-semibold">
                      {att.owner.href ? (
                        <AppLink href={att.owner.href} className="text-foreground underline-offset-2 hover:underline">
                          {att.owner.label}
                        </AppLink>
                      ) : (
                        <span className="text-muted-foreground">{att.owner.label}</span>
                      )}
                    </p>
                  ) : null}
                  <div className="mt-0.5 flex items-center gap-2">
                    <Badge variant="outline" className="text-meta">
                      {mimeLabel(att.mime)}
                    </Badge>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {onRename && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className={cn("hover:bg-muted")}
                      aria-label={`Rename ${attachmentName(att)}`}
                      onClick={() => onRename(att)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                  {onMove && att.movable !== false && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className={cn("hover:bg-muted")}
                      aria-label={`Move ${attachmentName(att)}`}
                      onClick={() => onMove(att)}
                    >
                      <MoveRight className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                  <AttachmentLink
                    href={att.url}
                    mime={att.mime}
                    label={`View ${attachmentName(att)}`}
                    className="inline-flex size-9 items-center justify-center rounded-md hover:bg-accent hover:text-accent-foreground transition-colors"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </AttachmentLink>
                  {/* type="button": the entity edit dialogs render this list
                      inside their <form>; an untyped <button> would submit it
                      (save + close the dialog) instead of deleting (spec §K). */}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:bg-destructive/10"
                    aria-label={`Delete ${attachmentName(att)}`}
                    disabled={isPending && deletingId === att.id}
                    aria-busy={(isPending && deletingId === att.id) || undefined}
                    onClick={() => handleDelete(att)}
                  >
                    {isPending && deletingId === att.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Trash2 className="size-4 text-destructive" />
                    )}
                  </Button>
                </div>
              </AnimatedItem>
            ))}
          </AnimatedList>
        ) : null}

        {showUpload && (
          <div>
            {fileInput}
            <label
              htmlFor={inputId}
              {...dropTarget}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-4 py-2.5 text-body text-muted-foreground transition-colors hover:border-primary hover:text-primary",
                dragging && "border-primary bg-muted text-primary",
                uploading && "opacity-50",
              )}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              Add files
            </label>
            <StagedUploadTray tray={tray} compact />
          </div>
        )}
      </div>
      </>
    );
  }

  // ── Full: kit Files grid (together.jsx) — upload tile first, then cards ──
  if (attachments.length === 0 && !showUpload) return <>{dialog}</>;

  return (
    <>
    {dialog}
    <div className="flex flex-col gap-3">
      <StagedUploadTray tray={tray} compact={false} />
      <AnimatedList
        as="ul"
        data-slot="file-grid"
        className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
      >
        {showUpload && (
          <li key="upload" className="flex md:col-span-2 lg:col-span-3">
            {fileInput}
            <label
              htmlFor={inputId}
              {...dropTarget}
              className={cn(
                "flex min-h-[90px] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border-soft p-4 text-center transition-colors hover:border-border md:min-h-[90px]",
                "has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                dragging && "border-primary bg-muted",
                uploading && "opacity-50",
              )}
            >
              {busy ? (
                <Loader2 className="size-6 animate-spin" aria-hidden="true" />
              ) : (
                <Paperclip className="size-6" aria-hidden="true" />
              )}
              <span className="font-display text-body font-extrabold tracking-[-0.02em]">
                {uploading ? "Uploading…" : tray.preparing ? "Preparing…" : "Tap or drop files"}
              </span>
              <span className="text-meta font-semibold text-muted-foreground">
                PDF, photos or text, up to 4 MB each
              </span>
            </label>
          </li>
        )}
        {attachments.map((att) => (
          <AnimatedItem key={att.id} as="li" className="flex">
            <Card
              data-slot="file-card"
              // Phones: thumbnail beside the text, actions on a short row under it.
              // The sm–md band is one row; md and up stack with the actions pinned
              // top-right.
              className="relative flex w-full flex-row flex-wrap items-start gap-3 p-3.5 sm:flex-nowrap sm:items-center md:flex-col md:items-start"
            >
              <span
                data-slot="file-tile"
                aria-hidden="true"
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-sm border-2 border-border text-caption font-extrabold md:size-12",
                  TILE_TONE[att.place?.targetType ?? targetType],
                )}
              >
                {tileLabel(att.mime)}
              </span>

              <div className="min-w-0 flex-1 md:w-full md:flex-none md:pr-24">
                {cardLink && att.owner ? (
                  <>
                    <p className="min-w-0 truncate text-body font-extrabold text-foreground" title={att.owner.label}>
                      {att.owner.href ? (
                        <AppLink href={att.owner.href} className="relative z-10 underline-offset-2 hover:underline">
                          {att.owner.label}
                        </AppLink>
                      ) : (
                        att.owner.label
                      )}
                    </p>
                    <p className="mt-0.5 min-w-0 text-meta font-semibold text-muted-foreground" title={att.filename}>
                      <AttachmentLink
                        href={att.url}
                        mime={att.mime}
                        label={`View ${attachmentName(att)}`}
                        className="block underline-offset-2 hover:underline focus-visible:underline after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-[3px] focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
                      >
                        <MiddleTruncate text={att.filename} />
                      </AttachmentLink>
                    </p>
                    <p className="mt-0.5 break-words text-meta font-semibold text-muted-foreground">
                      {att.title ? `${att.title} · ` : ""}
                      {formatBytes(att.size)}
                      {" · added "}
                      {formatAddedDate(att.createdAt)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="min-w-0 text-body font-extrabold text-foreground" title={attachmentName(att)}>
                      {cardLink ? (
                        <AttachmentLink
                          href={att.url}
                          mime={att.mime}
                          label={`View ${attachmentName(att)}`}
                          className="block underline-offset-2 hover:underline focus-visible:underline after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-[3px] focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
                        >
                          <MiddleTruncate text={attachmentName(att)} />
                        </AttachmentLink>
                      ) : (
                        <MiddleTruncate text={attachmentName(att)} />
                      )}
                    </p>
                    <p className="mt-0.5 break-words text-meta font-semibold text-muted-foreground">
                      {att.title ? `${att.filename} · ` : ""}
                      {formatBytes(att.size)}
                      {" · added "}
                      {formatAddedDate(att.createdAt)}
                    </p>
                    {att.owner ? (
                      <p className="mt-0.5 truncate text-meta font-semibold" title={att.owner.label}>
                        {att.owner.href ? (
                          <AppLink href={att.owner.href} className="text-foreground underline-offset-2 hover:underline">
                            {att.owner.label}
                          </AppLink>
                        ) : (
                          <span className="text-muted-foreground">{att.owner.label}</span>
                        )}
                      </p>
                    ) : null}
                  </>
                )}
              </div>

              <div className="z-10 flex shrink-0 basis-full items-center justify-end sm:basis-auto md:absolute md:right-2 md:top-2">
                {onRename && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={cn(CARD_ACTION, "hover:bg-muted")}
                    aria-label={`Rename ${attachmentName(att)}`}
                    onClick={() => onRename(att)}
                  >
                    <Pencil className="size-[18px]" aria-hidden="true" />
                  </Button>
                )}
                {onMove && att.movable !== false && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={cn(CARD_ACTION, "hover:bg-muted")}
                    aria-label={`Move ${attachmentName(att)}`}
                    onClick={() => onMove(att)}
                  >
                    <MoveRight className="size-[18px]" aria-hidden="true" />
                  </Button>
                )}
                {!cardLink && (
                  <AttachmentLink
                    href={att.url}
                    mime={att.mime}
                    label={`View ${attachmentName(att)}`}
                    className={cn(CARD_ACTION, "hover:bg-muted")}
                  >
                    <ExternalLink className="size-[18px]" aria-hidden="true" />
                  </AttachmentLink>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(CARD_ACTION, "text-destructive hover:bg-destructive/10")}
                  aria-label={`Delete ${attachmentName(att)}`}
                  disabled={isPending && deletingId === att.id}
                  aria-busy={(isPending && deletingId === att.id) || undefined}
                  onClick={() => handleDelete(att)}
                >
                  {isPending && deletingId === att.id ? (
                    <Loader2 className="size-[18px] animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="size-[18px]" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </Card>
          </AnimatedItem>
        ))}
      </AnimatedList>
    </div>
    </>
  );
}
