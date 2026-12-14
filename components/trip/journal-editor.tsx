"use client";

import * as React from "react";
import { Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-error";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, useDialogDirty } from "@/components/ui/dialog";
import { AttachmentLink } from "@/components/trip/attachment-link";
import { OutboxChip } from "@/components/outbox/outbox-chip";
import { useObjectUrl } from "@/components/outbox/blob-image";
import { useOutbox } from "@/components/outbox/outbox-context";
import { cn } from "@/lib/cn";
import { formatLongDate } from "@/lib/dates";
import { saveJournalEntry, deleteJournalEntry, setJournalShareHidden } from "@/server/actions/journal";
import { compressImage, compressJournalSmall, oversizeUploadMessage } from "@/lib/image-compress";
import { JOURNAL_NOTE_MAX, journalBodyExceedsLimit } from "@/lib/journal-window";
import { newClientId } from "@/lib/outbox/client-id";
import { waitingJournal, type JournalOutboxItem } from "@/lib/outbox/merge-journal";
import { PhotoNotKeptError } from "@/lib/outbox/store";
import { photoUnreadable, type OutboxPhoto } from "@/lib/outbox/types";
import { PHOTO_NOT_KEPT } from "@/components/snacks/snack-offline";
import type { AttachmentView } from "@/components/trip/attachment-list";
import { JournalPolaroid } from "@/components/trip/journal-polaroid";
import { toastRejected } from "@/components/ui/action-failure";
import { failureMessage } from "@/components/ui/failure-message";
import { smallPhotoUrl } from "@/lib/attachment-url";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface JournalEditorProps {
  tripId: string;
  date: string; // YYYY-MM-DD
  entryId: string | null;
  initialBody: string;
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
  onPosted?: () => void;
}

type Tilt = "left" | "right";

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function EntryLayout({
  dateLabel,
  status,
  photo,
  children,
}: {
  dateLabel: string;
  status?: React.ReactNode;
  photo: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-display text-body font-extrabold tracking-[-0.02em] text-foreground">{dateLabel}</span>
        {status}
      </div>
      <div className="@container min-w-0">
        <div className="flex min-w-0 flex-col items-center gap-3 @[480px]:flex-row">
          <div className={cn("min-w-0 max-w-full", children && "shrink-0 @[480px]:max-w-[55%]")}>{photo}</div>
          {children ? <div className="w-full min-w-0 flex-1 space-y-3">{children}</div> : null}
        </div>
      </div>
    </div>
  );
}

function CaptionStatus({ label, length }: { label?: string; length: number }) {
  return (
    <p role="status" aria-live="polite" className="text-caption font-semibold text-teal-text">
      {label ? `${label} · ` : null}
      <span className={length > JOURNAL_NOTE_MAX ? "text-destructive" : undefined}>
        {length} / {JOURNAL_NOTE_MAX}
      </span>
    </p>
  );
}

function CaptionField({
  value,
  onChange,
  disabled,
  inputRef,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  inputRef?: React.Ref<HTMLTextAreaElement>;
}) {
  return (
    <Textarea
      ref={inputRef}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Say something about it (optional)"
      rows={3}
      autoGrow
      aria-label="Caption"
    />
  );
}

function HiddenSwitch({
  id,
  checked,
  onCheckedChange,
  error,
  disabled,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  error?: string | null;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-meta font-semibold text-muted-foreground">
          Keep off share links
        </label>
        <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
      </div>
      <FormError>{error ?? undefined}</FormError>
    </div>
  );
}

const NOT_KEPT_MESSAGE = "Couldn’t keep that on this phone. Try again.";

async function readyPhoto(file: File): Promise<OutboxPhoto | string> {
  let compressed: File;
  let small: File | null;
  try {
    [compressed, small] = await Promise.all([compressImage(file), compressJournalSmall(file)]);
  } catch {
    return "Couldn’t get that photo ready. Try again.";
  }
  const oversize = oversizeUploadMessage(compressed);
  if (oversize) return oversize;
  return {
    id: newClientId(),
    file: compressed,
    small: small && !oversizeUploadMessage(compressed, small) ? small : null,
    name: compressed.name,
    type: compressed.type,
  };
}

// ---------------------------------------------------------------------------
// A posted entry — on the server; its photo opens to remove it (ADR 0081)
// ---------------------------------------------------------------------------

function PostedPhoto({
  photo,
  tilt,
  cap,
  onRemove,
  isRemoving,
}: {
  photo: AttachmentView;
  tilt: Tilt;
  cap: number;
  onRemove: () => Promise<boolean>;
  isRemoving: boolean;
}) {
  const [photoOpen, setPhotoOpen] = React.useState(false);

  async function handleRemove() {
    if (await onRemove()) setPhotoOpen(false);
  }

  return (
    <>
      <JournalPolaroid
        src={smallPhotoUrl(photo.url)}
        alt={photo.filename}
        href={photo.url}
        mime={photo.mime}
        linkLabel={`View photo ${photo.filename}`}
        cap={cap}
        tilt={tilt}
        strip={<span>You</span>}
        onPhotoClick={() => setPhotoOpen(true)}
      />
      <Dialog open={photoOpen} onOpenChange={setPhotoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Your photo</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={photo.filename} className="max-h-[70vh] w-auto max-w-full rounded-sm border-2 border-border" />
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button variant="destructive" loading={isRemoving} onClick={handleRemove}>
                Remove photo
              </Button>
              <AttachmentLink
                href={photo.url}
                mime={photo.mime}
                className="rounded-sm text-body font-semibold text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                Open full size
              </AttachmentLink>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PostedEntry({
  tripId,
  date,
  dateLabel,
  initialBody,
  photo,
  initialHiddenFromShares,
  carried,
  tilt,
  cap,
}: {
  tripId: string;
  date: string;
  dateLabel: string;
  initialBody: string;
  photo: AttachmentView;
  initialHiddenFromShares: boolean;
  carried: WaitingEdit | null;
  tilt: Tilt;
  cap: number;
}) {
  const [body, setBody] = React.useState(carried?.caption ?? initialBody);
  const [pendingHidden, setPendingHidden] = React.useState<boolean | null>(
    carried && carried.hidden !== initialHiddenFromShares ? carried.hidden : null,
  );
  // The body last known to be persisted, advanced on every successful save or delete.
  const [baseline, setBaseline] = React.useState(initialBody);
  const [isSaving, startTransition] = React.useTransition();
  const [isDeleting, startDeleteTransition] = React.useTransition();
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [hiddenFromShares, setHiddenFromShares] = React.useState(initialHiddenFromShares);
  const [hiddenError, setHiddenError] = React.useState<string | null>(null);
  const [, startHiddenTransition] = React.useTransition();
  const [editing, setEditing] = React.useState(
    carried !== null && (carried.caption !== initialBody || carried.hidden !== initialHiddenFromShares),
  );
  const [announcement, setAnnouncement] = React.useState("");
  const { confirm, dialog } = useConfirm();
  const bodyRef = React.useRef(body);
  const captionRef = React.useRef<HTMLTextAreaElement>(null);
  const editButtonRef = React.useRef<HTMLButtonElement>(null);
  const focusNext = React.useRef<"caption" | "edit" | null>(null);

  React.useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === "caption") captionRef.current?.focus();
    if (target === "edit") editButtonRef.current?.focus();
  }, [editing]);

  // A delete waits for a Save still in flight, so the save can't land after
  // the entry is gone and report "Add your photo first.".
  const pendingSaveRef = React.useRef<Promise<void> | null>(null);

  // Spec K: a legacy entry already over the cap stays exempt while resaved
  // unchanged — `overLimit` blocks Save; `overCap` (length alone) drives the
  // "shorten to edit" note.
  const overCap = body.length > JOURNAL_NOTE_MAX;
  const overLimit = journalBodyExceedsLimit(body, baseline);
  const hasChanges = body !== baseline || pendingHidden !== null;
  const boxOpen = editing;
  useDialogDirty(hasChanges ? { body, pendingHidden } : null);
  const hiddenId = React.useId();

  function handleSave() {
    const sent = body;
    const sentHidden = pendingHidden;
    setSaveError(null);

    let markDone: () => void;
    const done = new Promise<void>((resolve) => {
      markDone = resolve;
    });
    pendingSaveRef.current = done;

    startTransition(async () => {
      try {
        const result = await saveJournalEntry(tripId, date, sent);
        if (!result.success) {
          const firstError = Object.values(result.errors)[0]?.[0];
          setSaveError(firstError ?? "Couldn’t save that. Try again.");
        } else {
          setBaseline(sent);
          setAnnouncement("Saved");
          if (bodyRef.current === sent) {
            focusNext.current = "edit";
            setEditing(false);
          }
          if (sentHidden !== null) {
            setPendingHidden(null);
            handleHiddenChange(sentHidden);
          }
        }
      } catch {
        setSaveError(failureMessage("Couldn’t save that. Try again."));
      } finally {
        markDone();
        if (pendingSaveRef.current === done) {
          pendingSaveRef.current = null;
        }
      }
    });
  }

  // Removing an entry is a separate, explicit, confirmed action — blanking
  // the caption and saving must never delete (ARCH-DAT-6).
  async function handleDelete(): Promise<boolean> {
    const confirmed = await confirm({
      title: "Remove your entry for this day?",
      description: "Your photo and caption go.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return false;

    if (pendingSaveRef.current) {
      await pendingSaveRef.current;
    }

    return new Promise<boolean>((resolve) => {
      startDeleteTransition(async () => {
        let removed = false;
        try {
          const result = await deleteJournalEntry(tripId, date);
          if (result.success) {
            bodyRef.current = "";
            setBody("");
            setBaseline("");
            setEditing(false);
            setPendingHidden(null);
            setSaveError(null);
            setHiddenFromShares(false);
            setHiddenError(null);
            removed = true;
          }
        } catch {
          toastRejected("Couldn’t remove that entry.");
        } finally {
          resolve(removed);
        }
      });
    });
  }

  function handleHiddenChange(next: boolean) {
    // Optimistic, rolled back if the save fails.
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

  function handleBodyChange(next: string) {
    bodyRef.current = next;
    setBody(next);
    setEditing(true);
  }

  function handleCancel() {
    bodyRef.current = baseline;
    setBody(baseline);
    setPendingHidden(null);
    setSaveError(null);
    focusNext.current = "edit";
    setEditing(false);
  }

  function handleEdit() {
    setAnnouncement("");
    focusNext.current = "caption";
    setEditing(true);
  }

  const savedLabel = isSaving ? "Saving…" : hasChanges ? "Unsaved changes" : "Saved";

  return (
    <>
      {dialog}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <EntryLayout
        dateLabel={dateLabel}
        status={boxOpen ? <CaptionStatus label={savedLabel} length={body.length} /> : null}
        photo={<PostedPhoto photo={photo} tilt={tilt} cap={cap} onRemove={handleDelete} isRemoving={isDeleting} />}
      >
        {boxOpen ? (
          <>
            <CaptionField value={body} onChange={handleBodyChange} inputRef={captionRef} />

            {overCap ? (
              <p className="text-meta font-semibold text-destructive">Shorten to under {JOURNAL_NOTE_MAX} to edit</p>
            ) : null}

            <FormError>{saveError ?? undefined}</FormError>

            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={handleCancel} disabled={isSaving}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSave}
                loading={isSaving}
                disabled={!hasChanges || isSaving || isDeleting || overLimit}
              >
                <Save className="size-4" />
                Save
              </Button>
            </div>
          </>
        ) : (
          <>
            {baseline ? (
              <p className="whitespace-pre-wrap break-words text-body font-semibold leading-relaxed text-foreground text-pretty">
                {baseline}
              </p>
            ) : null}
            <div className="flex justify-end">
              <Button ref={editButtonRef} variant="ghost" size="sm" onClick={handleEdit}>
                {baseline ? "Edit" : "Add a caption"}
              </Button>
            </div>
          </>
        )}

        {/* Keep off Share links (spec L / ADR 0051 amendment) */}
        <HiddenSwitch
          id={hiddenId}
          checked={pendingHidden ?? hiddenFromShares}
          onCheckedChange={(next) => {
            setPendingHidden(null);
            handleHiddenChange(next);
          }}
          error={hiddenError}
        />
      </EntryLayout>
    </>
  );
}

// ---------------------------------------------------------------------------
// A draft — nothing leaves the phone until Post puts it in the Outbox (spec C1)
// ---------------------------------------------------------------------------

function DraftEntry({
  tripId,
  date,
  dateLabel,
  tilt,
  cap,
  onPosted,
}: {
  tripId: string;
  date: string;
  dateLabel: string;
  tilt: Tilt;
  cap: number;
  onPosted?: () => void;
}) {
  const outbox = useOutbox();
  const { confirm, dialog } = useConfirm();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const previewRef = React.useRef<string | null>(null);
  const [caption, setCaption] = React.useState("");
  const [hidden, setHidden] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [posting, setPosting] = React.useState(false);
  // Unique per mount: Trip home renders the phone and desktop trees together, so a
  // date-based id would point this label at the other tree's hidden input.
  const inputId = React.useId();
  const hiddenId = React.useId();
  useDialogDirty({ file: file?.name ?? null, caption, posting });

  React.useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  function showPreview(next: File | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = next ? URL.createObjectURL(next) : null;
    setPreview(previewRef.current);
    setFile(next);
  }

  function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setError(null);
    showPreview(picked);
  }

  function reset() {
    showPreview(null);
    setCaption("");
    setHidden(false);
    setError(null);
  }

  async function handleCancel() {
    if (caption.trim() !== "") {
      const confirmed = await confirm({
        title: "Throw away this entry?",
        description: "Your photo and caption haven’t been posted.",
        confirmLabel: "Discard",
        cancelLabel: "Keep",
        destructive: true,
      });
      if (!confirmed) return;
    }
    reset();
  }

  async function handlePost() {
    if (!file) return;
    setError(null);
    setPosting(true);
    const photo = await readyPhoto(file);
    if (typeof photo === "string") {
      setError(photo);
      setPosting(false);
      return;
    }
    try {
      await outbox.enqueue({
        kind: "journal",
        id: newClientId(),
        userId: outbox.userId,
        tripId,
        createdAt: Date.now(),
        status: "waiting",
        error: null,
        attempts: 0,
        nextAttemptAt: 0,
        date,
        caption,
        hiddenFromShares: hidden,
        photo,
      });
      reset();
      onPosted?.();
    } catch (e) {
      setError(e instanceof PhotoNotKeptError ? PHOTO_NOT_KEPT : NOT_KEPT_MESSAGE);
    } finally {
      setPosting(false);
    }
  }

  const picker = (
    <input
      ref={inputRef}
      id={inputId}
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif"
      className="sr-only"
      onChange={handlePick}
      disabled={posting}
    />
  );

  if (!file) {
    return (
      <EntryLayout
        dateLabel={dateLabel}
        photo={
          <div>
            {picker}
            <label
              htmlFor={inputId}
              className="inline-flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-soft px-4 text-body font-semibold text-muted-foreground transition-colors hover:border-border hover:text-foreground"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add your photo of the day</span>
            </label>
          </div>
        }
      />
    );
  }

  return (
    <>
      {dialog}
      <EntryLayout
        dateLabel={dateLabel}
        status={<CaptionStatus length={caption.length} />}
        photo={
          <>
            {picker}
            {preview ? (
              <JournalPolaroid
                src={preview}
                alt="Your photo"
                href={preview}
                mime={file.type}
                linkLabel="Change photo"
                cap={cap}
                tilt={tilt}
                strip={<span>You</span>}
                onPhotoClick={() => inputRef.current?.click()}
              />
            ) : null}
          </>
        }
      >
        <CaptionField value={caption} onChange={setCaption} disabled={posting} />
        <HiddenSwitch
          id={hiddenId}
          checked={hidden}
          onCheckedChange={setHidden}
          disabled={posting}
        />
        <FormError>{error ?? undefined}</FormError>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={handleCancel} disabled={posting}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={handlePost} loading={posting} disabled={caption.length > JOURNAL_NOTE_MAX}>
            Post
          </Button>
        </div>
      </EntryLayout>
    </>
  );
}

// ---------------------------------------------------------------------------
// A waiting entry — in the Outbox, shown from the phone's copy
// ---------------------------------------------------------------------------

interface WaitingEdit {
  itemId: string;
  caption: string;
  hidden: boolean;
}

function WaitingEntry({
  item,
  edit,
  onEditChange,
  dateLabel,
  tilt,
  cap,
}: {
  item: JournalOutboxItem;
  edit: WaitingEdit | null;
  onEditChange: (next: WaitingEdit | null) => void;
  dateLabel: string;
  tilt: Tilt;
  cap: number;
}) {
  const outbox = useOutbox();
  const { confirm, dialog } = useConfirm();
  // The stored Blob comes back as a new object on every Outbox reload, and IndexedDB may drop its type;
  // the photo only changes with a re-pick, which gives it a new id and so remounts this component.
  const [blob] = React.useState(() =>
    item.photo.small
      ? new Blob([item.photo.small], { type: "image/webp" })
      : new Blob([item.photo.file], { type: item.photo.type }),
  );
  const src = useObjectUrl(blob);
  const unreadable = photoUnreadable(item);
  const pickId = React.useId();
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const locked = item.status === "sending" || item.status === "sent";
  const hiddenId = React.useId();
  useDialogDirty(edit && (edit.caption !== item.caption || edit.hidden !== item.hiddenFromShares) ? edit : null);

  function handleEdit() {
    if (locked) return;
    setError(null);
    onEditChange({ itemId: item.id, caption: item.caption, hidden: item.hiddenFromShares });
  }

  async function handleSave() {
    if (!edit) return;
    setBusy(true);
    setError(null);
    try {
      await outbox.update({ ...item, caption: edit.caption, hiddenFromShares: edit.hidden });
      onEditChange(null);
    } catch {
      setError("Couldn’t save that change. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetry() {
    try {
      await outbox.retry(item.id);
    } catch {
      setError("Couldn’t try again just now. Try again.");
    }
  }

  async function handleRepick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await readyPhoto(picked);
      if (typeof photo === "string") return setError(photo);
      await outbox.update({ ...item, photo });
      if (item.status === "failed") await outbox.retry(item.id);
    } catch (err) {
      setError(err instanceof PhotoNotKeptError ? PHOTO_NOT_KEPT : NOT_KEPT_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscard() {
    const confirmed = await confirm({
      title: "Discard this entry?",
      description: "It hasn’t been sent, so it only leaves this phone.",
      confirmLabel: "Discard",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await outbox.discard(item.id);
      onEditChange(null);
    } catch {
      setError("Couldn’t discard that. Try again.");
    }
  }

  return (
    <>
      {dialog}
      <EntryLayout
        dateLabel={dateLabel}
        status={edit ? <CaptionStatus length={edit.caption.length} /> : null}
        photo={
          src && !unreadable ? (
            <JournalPolaroid
              src={src}
              alt="Your photo"
              href={src}
              mime={item.photo.type}
              linkLabel="Edit your waiting entry"
              cap={cap}
              tilt={tilt}
              strip={
                <>
                  <span>You</span>
                  <OutboxChip item={item} />
                </>
              }
              onPhotoClick={handleEdit}
            />
          ) : null
        }
      >
        {unreadable ? (
          <>
            {item.caption ? (
              <p className="whitespace-pre-wrap break-words text-body font-semibold leading-relaxed text-foreground text-pretty">
                {item.caption}
              </p>
            ) : null}
            <FormError>{item.error ?? undefined}</FormError>
            <FormError>{error ?? undefined}</FormError>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={pickId}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="peer sr-only"
                onChange={handleRepick}
                disabled={busy || locked}
              />
              <label
                htmlFor={pickId}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-soft px-4 text-body font-semibold text-muted-foreground transition-colors hover:border-border hover:text-foreground peer-focus-visible:outline-[3px] peer-focus-visible:outline-ring peer-disabled:pointer-events-none peer-disabled:opacity-45"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Choose the photo again</span>
              </label>
              <Button variant="ghost" size="sm" onClick={handleDiscard} disabled={busy || locked}>
                Discard
              </Button>
            </div>
          </>
        ) : edit ? (
          <>
            <CaptionField value={edit.caption} onChange={(caption) => onEditChange({ ...edit, caption })} />
            <HiddenSwitch
              id={hiddenId}
              checked={edit.hidden}
              onCheckedChange={(hidden) => onEditChange({ ...edit, hidden })}
            />
            {locked ? (
              <p className="text-meta font-semibold text-muted-foreground">
                Sending now. You can save your change once it’s posted.
              </p>
            ) : null}
            <FormError>{error ?? undefined}</FormError>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={handleDiscard} disabled={busy || locked}>
                Discard
              </Button>
              <Button variant="outline" size="sm" onClick={() => onEditChange(null)} disabled={busy}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSave}
                loading={busy}
                disabled={locked || edit.caption.length > JOURNAL_NOTE_MAX}
              >
                Save
              </Button>
            </div>
          </>
        ) : (
          <>
            {item.caption ? (
              <p className="whitespace-pre-wrap break-words text-body font-semibold leading-relaxed text-foreground text-pretty">
                {item.caption}
              </p>
            ) : null}
            {item.status === "failed" ? (
              <div className="flex flex-wrap items-center gap-2">
                <FormError>{item.error ?? undefined}</FormError>
                <Button variant="secondary" size="sm" onClick={handleRetry}>
                  Try again
                </Button>
              </div>
            ) : null}
            <FormError>{error ?? undefined}</FormError>
          </>
        )}
      </EntryLayout>
    </>
  );
}

// ---------------------------------------------------------------------------
// Main editor — the server's entry, else my waiting one, else a draft
// ---------------------------------------------------------------------------

export function JournalEditor({
  tripId,
  date,
  entryId,
  initialBody,
  photo,
  hiddenFromShares = false,
  framed = true,
  tilt = "right",
  cap = 360,
  onPosted,
}: JournalEditorProps) {
  const { items, pruneSeen } = useOutbox();
  const waiting = photo ? null : waitingJournal(items, date, entryId ? [entryId] : []);
  // Held here, not in WaitingEntry, so an edit still open when the Outbox sends the entry
  // carries over to the server's entry as an unsaved change instead of vanishing.
  const [waitingEdit, setWaitingEdit] = React.useState<WaitingEdit | null>(null);
  const carried = waitingEdit && waitingEdit.itemId === entryId ? waitingEdit : null;

  React.useEffect(() => {
    if (entryId) pruneSeen([entryId]);
  }, [entryId, items, pruneSeen]);

  const dateLabel = React.useMemo(() => {
    try {
      return formatLongDate(date);
    } catch {
      return date;
    }
  }, [date]);

  const content = photo ? (
    <PostedEntry
      tripId={tripId}
      date={date}
      dateLabel={dateLabel}
      initialBody={initialBody}
      photo={photo}
      initialHiddenFromShares={hiddenFromShares}
      carried={carried}
      tilt={tilt}
      cap={cap}
    />
  ) : waiting ? (
    <WaitingEntry
      key={`${waiting.id}:${waiting.photo.id}`}
      item={waiting}
      edit={waitingEdit?.itemId === waiting.id ? waitingEdit : null}
      onEditChange={setWaitingEdit}
      dateLabel={dateLabel}
      tilt={tilt}
      cap={cap}
    />
  ) : (
    <DraftEntry tripId={tripId} date={date} dateLabel={dateLabel} tilt={tilt} cap={cap} onPosted={onPosted} />
  );

  return framed ? <Card className="p-4">{content}</Card> : content;
}
