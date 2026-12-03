"use client";

import * as React from "react";
import { Loader2, Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-error";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/cn";
import { formatLongDate } from "@/lib/dates";
import { saveJournalEntry, deleteJournalEntry, setJournalShareHidden } from "@/server/actions/journal";
import { uploadAttachment } from "@/server/actions/attachments";
import { compressImage, compressJournalSmall, oversizeUploadMessage } from "@/lib/image-compress";
import { JOURNAL_NOTE_MAX } from "@/lib/journal-window";
import { journalBodyExceedsLimit } from "@/lib/journal-window";
import type { AttachmentView } from "@/components/trip/attachment-list";
import { JournalPolaroid } from "@/components/trip/journal-polaroid";
import { firstErrorMessage, toastRejected } from "@/components/ui/action-failure";
import { failureMessage } from "@/components/ui/failure-message";
import { smallPhotoUrl } from "@/lib/attachment-url";
import { relativeTime } from "@/lib/relative-time";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface JournalEditorProps {
  tripId: string;
  date: string; // YYYY-MM-DD
  initialBody: string;
  updatedAt?: Date | null;
  /** This Traveller's entry photo for the day — `null` when there's no
   * entry yet (ADR 0081: an entry is its photo). */
  photo: AttachmentView | null;
  /** Initial value of the "Keep off Share links" switch (spec L). */
  hiddenFromShares?: boolean;
  /** Kit `Card` shell (default, day view). Pass `false` when the editor
   * already sits inside another kit Card (the Journal page's day Card,
   * Today's journal), so cards don't nest. */
  framed?: boolean;
  tilt?: "left" | "right";
  /** Tallest the photo may be, in px. */
  cap?: number;
}

// ---------------------------------------------------------------------------
// Photo slot sub-component — the entry's photo (ADR 0081)
// ---------------------------------------------------------------------------

function PhotoSlot({
  tripId,
  date,
  photo,
  savedAt,
  tilt,
  cap,
  onRemove,
  isRemoving,
}: {
  tripId: string;
  date: string;
  photo: AttachmentView | null;
  savedAt: Date | null;
  tilt: "left" | "right";
  cap: number;
  onRemove: () => void;
  isRemoving: boolean;
}) {
  const [isPending, startTransition] = React.useTransition();
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const { confirm, dialog } = useConfirm();

  function resetInput() {
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    startTransition(async () => {
      try {
        const [compressed, small] = await Promise.all([compressImage(file), compressJournalSmall(file)]);
        const oversize = oversizeUploadMessage(compressed);
        if (oversize) {
          setUploadError(oversize);
          return;
        }

        if (photo) {
          const confirmed = await confirm({
            title: "Replace your photo for this day?",
            description: "This swaps out your existing photo for this day. It can’t be undone.",
            confirmLabel: "Replace",
            destructive: true,
          });
          if (!confirmed) return;
        }

        const fd = new FormData();
        fd.set("tripId", tripId);
        fd.set("targetType", "JOURNAL");
        fd.set("targetId", date);
        fd.set("file", compressed);
        if (small && !oversizeUploadMessage(compressed, small)) fd.set("small", small);
        if (photo) fd.set("replace", "1");
        const result = await uploadAttachment(fd);
        if (!result.success) {
          setUploadError(firstErrorMessage(result, "Couldn’t upload that photo."));
        }
      } catch {
        setUploadError(failureMessage("Couldn’t upload that photo. Try again."));
      } finally {
        resetInput();
      }
    });
  }

  return (
    <div className="space-y-3">
      {dialog}

      {photo ? (
        <JournalPolaroid
          src={smallPhotoUrl(photo.url)}
          alt={photo.filename}
          href={photo.url}
          mime={photo.mime}
          linkLabel={`View photo ${photo.filename}`}
          cap={cap}
          tilt={tilt}
          className="group"
          strip={
            <span>
              You
              {savedAt ? (
                <>
                  {" · saved "}
                  <time dateTime={savedAt.toISOString()} title={savedAt.toLocaleString()}>
                    {relativeTime(savedAt)}
                  </time>
                </>
              ) : null}
            </span>
          }
          corner={
            <button
              type="button"
              aria-label="Remove entry"
              disabled={isRemoving}
              aria-busy={isRemoving || undefined}
              onClick={onRemove}
              className={cn(
                "relative flex size-7 items-center justify-center rounded-full border-2 border-border bg-card text-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-['']",
                isRemoving && "opacity-100",
              )}
            >
              {isRemoving ? <Loader2 className="size-3 animate-spin" /> : <span aria-hidden className="text-xs leading-none">×</span>}
            </button>
          }
        />
      ) : null}

      <FormError>{uploadError ?? undefined}</FormError>

      <div>
        <input
          ref={inputRef}
          id={`journal-photo-${tripId}-${date}`}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="sr-only"
          onChange={handleFileChange}
          disabled={isPending}
          aria-busy={isPending || undefined}
        />
        <label
          htmlFor={`journal-photo-${tripId}-${date}`}
          className={cn(
            "inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-soft text-muted-foreground transition-colors hover:border-border hover:text-foreground",
            photo ? "size-14" : "min-h-14 px-4 text-sm font-semibold",
            isPending && "pointer-events-none opacity-50",
          )}
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" aria-hidden="true" />}
          {photo ? <span className="sr-only">Replace photo</span> : <span>Add your photo of the day</span>}
        </label>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main editor
// ---------------------------------------------------------------------------

export function JournalEditor({
  tripId,
  date,
  initialBody,
  updatedAt,
  photo,
  hiddenFromShares: initialHiddenFromShares = false,
  framed = true,
  tilt = "right",
  cap = 360,
}: JournalEditorProps) {
  const [body, setBody] = React.useState(initialBody);
  // The body last known to be persisted — diffed against `body` to decide
  // whether there are unsaved changes. Starts at `initialBody` (what the
  // server loaded) and is advanced on every successful save or delete, since
  // `initialBody` itself (a prop) never changes for the life of this
  // component instance.
  const [baseline, setBaseline] = React.useState(initialBody);
  const [isSaving, startTransition] = React.useTransition();
  const [isDeleting, startDeleteTransition] = React.useTransition();
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [lastSaved, setLastSaved] = React.useState<Date | null>(
    updatedAt ?? null,
  );
  const [saveStatus, setSaveStatus] = React.useState<"saving" | "saved" | null>(null);
  const [hiddenFromShares, setHiddenFromShares] = React.useState(initialHiddenFromShares);
  const [hiddenError, setHiddenError] = React.useState<string | null>(null);
  const [, startHiddenTransition] = React.useTransition();
  const saveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const { confirm, dialog } = useConfirm();

  // Clicking Remove blurs the caption, which autosaves; the delete waits for
  // that save so it doesn't land after the entry is gone and report
  // "Add your photo first.".
  const pendingSaveRef = React.useRef<Promise<void> | null>(null);

  // Spec K: new/changed text over JOURNAL_NOTE_MAX is refused server-side —
  // mirrored client-side against `baseline` (not the original `initialBody`
  // prop) so it stays correct as saves advance the baseline. A legacy entry
  // already over the cap stays exempt for as long as it's resaved unchanged
  // — `overLimit` drives Save-disabling/autosave-blocking, while `overCap`
  // (length alone) drives the always-visible "shorten to edit" note, since
  // a legacy note sitting unchanged at 600 chars still needs that reminder
  // even though there's nothing un-saved to block yet.
  const overCap = body.length > JOURNAL_NOTE_MAX;
  const overLimit = journalBodyExceedsLimit(body, baseline);

  function handleSave() {
    // Cancel any pending timer before starting a new save
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    setSaveError(null);
    setSaveStatus("saving");

    let markDone: () => void;
    const done = new Promise<void>((resolve) => {
      markDone = resolve;
    });
    pendingSaveRef.current = done;

    startTransition(async () => {
      try {
        const result = await saveJournalEntry(tripId, date, body);
        if (!result.success) {
          const firstError = Object.values(result.errors)[0]?.[0];
          setSaveError(firstError ?? "Couldn’t save that. Try again.");
          setSaveStatus(null);
        } else {
          setBaseline(body);
          setLastSaved(new Date());
          setSaveStatus("saved");
          saveTimerRef.current = setTimeout(() => setSaveStatus(null), 2000);
        }
      } catch {
        setSaveError(failureMessage("Couldn’t save that. Try again."));
        setSaveStatus(null);
      } finally {
        markDone();
        if (pendingSaveRef.current === done) {
          pendingSaveRef.current = null;
        }
      }
    });
  }

  // Cleanup: cancel timer on unmount
  React.useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  function handleBlur() {
    // Autosave on blur if body changed from the last-known-persisted value,
    // and it isn't refused for length (over the cap and actually changed).
    if (body !== baseline && !overLimit) {
      handleSave();
    }
  }

  // Removing an entry is a separate, explicit, confirmed action — blanking
  // the caption and letting it autosave must never delete (ARCH-DAT-6).
  async function handleDelete() {
    const confirmed = await confirm({
      title: "Remove your entry for this day?",
      description: "Your photo and caption go.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return;

    if (pendingSaveRef.current) {
      await pendingSaveRef.current;
    }

    startDeleteTransition(async () => {
      try {
        const result = await deleteJournalEntry(tripId, date);
        if (result.success) {
          setBody("");
          setBaseline("");
          setLastSaved(null);
          setSaveStatus(null);
          setSaveError(null);
          setHiddenFromShares(false);
          setHiddenError(null);
        }
      } catch {
        toastRejected("Couldn’t remove that entry.");
      }
    });
  }

  function handleHiddenChange(next: boolean) {
    // Optimistic — the switch "applies immediately" — but rolled back if the
    // save actually fails (fix round 1, Finding 4: this previously ignored
    // the result entirely, so a refused/erroring save left the switch
    // showing a state that was never persisted).
    const previous = hiddenFromShares;
    setHiddenFromShares(next);
    setHiddenError(null);
    startHiddenTransition(async () => {
      try {
        const result = await setJournalShareHidden(tripId, date, next);
        if (!result.success) {
          setHiddenFromShares(previous);
          const firstError = Object.values(result.errors)[0]?.[0];
          setHiddenError(firstError ?? "Couldn’t update that. Try again.");
        }
      } catch {
        setHiddenFromShares(previous);
        setHiddenError(failureMessage("Couldn’t update that. Try again."));
      }
    });
  }

  const hasChanges = body !== baseline;

  // Format date label for header (YYYY-MM-DD → e.g. "Mon 1 Jun 2026")
  const dateLabel = React.useMemo(() => {
    try {
      return formatLongDate(date);
    } catch {
      return date;
    }
  }, [date]);

  const hiddenSwitchId = `journal-hidden-${tripId}-${date}`;

  const savedLabel = saveStatus === "saving" ? "Saving…" : saveStatus === "saved" || lastSaved ? "Saved" : null;

  const content = (
    <div className="space-y-3">
      {/* Header row: date label + combined save status / char count */}
      <div className="flex items-center justify-between">
        <span className="font-display text-base font-extrabold tracking-[-0.02em] text-foreground">
          {dateLabel}
        </span>
        {photo ? (
          <p role="status" aria-live="polite" className="text-[11px] font-medium text-teal-text">
            {savedLabel ? `${savedLabel} · ` : null}
            <span className={overCap ? "text-destructive" : undefined}>
              {body.length} / {JOURNAL_NOTE_MAX}
            </span>
          </p>
        ) : null}
      </div>

      <div className="@container min-w-0">
        <div className="flex min-w-0 flex-col items-start gap-3 @[480px]:flex-row">
          <div className="min-w-0 max-w-full shrink-0 @[480px]:max-w-[55%]">
            <PhotoSlot
              tripId={tripId}
              date={date}
              photo={photo}
              savedAt={lastSaved}
              tilt={tilt}
              cap={cap}
              onRemove={handleDelete}
              isRemoving={isDeleting}
            />
          </div>

          {photo ? (
            <div className="w-full min-w-0 flex-1 space-y-3">
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onBlur={handleBlur}
                placeholder="Say something about it (optional)"
                rows={6}
                className="resize-none"
                aria-label="Caption"
                disabled={isSaving}
              />

              {overCap ? (
                <p className="text-xs font-semibold text-destructive">
                  Shorten to under {JOURNAL_NOTE_MAX} to edit
                </p>
              ) : null}

              <FormError>{saveError ?? undefined}</FormError>

              {hasChanges ? (
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleSave}
                    loading={isSaving}
                    disabled={isSaving || isDeleting || overLimit}
                  >
                    <Save className="size-4" />
                    Save
                  </Button>
            </div>
          ) : null}

          {/* Keep off Share links (spec L / ADR 0051 amendment) */}
          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex items-center gap-2">
              <label htmlFor={hiddenSwitchId} className="text-xs font-semibold text-muted-foreground">
                Keep off share links
              </label>
              <Switch id={hiddenSwitchId} checked={hiddenFromShares} onCheckedChange={handleHiddenChange} />
            </div>
            <FormError>{hiddenError ?? undefined}</FormError>
          </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {dialog}
      {framed ? <Card className="p-4">{content}</Card> : content}
    </>
  );
}
