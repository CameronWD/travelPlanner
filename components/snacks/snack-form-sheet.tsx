"use client";

import * as React from "react";
import { Camera, ChevronDown, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, useDialogDirty } from "@/components/ui/dialog";
import { Field, useFieldControl } from "@/components/ui/field";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented, SegmentedItem } from "@/components/ui/segmented";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { formError, toastRejected } from "@/components/ui/action-failure";
import { toast } from "@/components/ui/use-toast";
import { useOutbox } from "@/components/outbox/outbox-context";
import { BlobImage } from "@/components/outbox/blob-image";
import { VerdictButtons, VerdictComment, pickOf, scoreOf, type VerdictPick } from "@/components/snacks/verdict-buttons";
import { SM_HIT } from "@/components/ui/touch-target";
import { cn } from "@/lib/cn";
import { formatLongDate } from "@/lib/dates";
import { compressImage, compressJournalSmall, oversizeUploadMessage } from "@/lib/image-compress";
import type { FieldErrors } from "@/lib/action-result";
import type { SnackStopOption, SnackView } from "@/lib/snacks";
import { NOT_KEPT_ON_PHONE, PHOTO_NOT_KEPT, snackOfflineMessage } from "@/components/snacks/snack-offline";
import { SNACK_NAME_MAX, SNACK_WHERE_MAX } from "@/lib/snack-limits";
import { newClientId } from "@/lib/outbox/client-id";
import { photoUnreadable, UNREADABLE_PHOTO, type OutboxItem, type OutboxPhoto } from "@/lib/outbox/types";
import { PhotoNotKeptError } from "@/lib/outbox/store";
import { deleteSnack, updateSnack } from "@/server/actions/snacks";
import { deleteAttachment, uploadAttachment } from "@/server/actions/attachments";

const PREVIEW_CLASS = "size-[88px] shrink-0 rounded-md border-2 border-border object-cover";
const PHOTO_NOT_CHANGED = "Snack saved, but the photo didn't change. Open it to try again.";

type SnackItem = Extract<OutboxItem, { kind: "snack" }>;

export interface SnackFormSheetProps {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  dates: readonly string[];
  stopOptionsByDate: Record<string, SnackStopOption[]>;
  snack?: SnackView;
  pending?: SnackItem;
}

export function SnackFormSheet({ open, onOpenChange, snack, pending, ...rest }: SnackFormSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="font-display text-page">{snack || pending ? "Edit snack" : "Add a snack"}</DialogTitle>
        </DialogHeader>
        {/* DialogContent mounts this only while open, so each opening starts from the props. */}
        <SnackForm {...rest} snack={snack} pending={pending} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

async function uploadSnackPhoto(tripId: string, snackId: string, file: File): Promise<boolean> {
  try {
    const [compressed, small] = await Promise.all([compressImage(file), compressJournalSmall(file)]);
    if (oversizeUploadMessage(compressed)) return false;
    const fd = new FormData();
    fd.set("tripId", tripId);
    fd.set("targetType", "SNACK");
    fd.set("targetId", snackId);
    fd.set("file", compressed);
    if (small && !oversizeUploadMessage(compressed, small)) fd.set("small", small);
    return (await uploadAttachment(fd)).success;
  } catch {
    return false;
  }
}

async function outboxPhoto(file: File): Promise<OutboxPhoto | string> {
  const [compressed, small] = await Promise.all([compressImage(file), compressJournalSmall(file)]);
  const tooBig = oversizeUploadMessage(compressed);
  if (tooBig) return tooBig;
  return {
    id: newClientId(),
    file: compressed,
    small: small && !oversizeUploadMessage(compressed, small) ? small : null,
    name: compressed.name,
    type: compressed.type,
  };
}

function SnackForm({
  tripId,
  date,
  dates,
  stopOptionsByDate,
  snack,
  pending,
  onDone,
}: Omit<SnackFormSheetProps, "open" | "onOpenChange"> & { onDone: () => void }) {
  const outbox = useOutbox();
  const live = pending ? ((outbox.items.find((item) => item.id === pending.id) as SnackItem | undefined) ?? pending) : undefined;
  const locked = live?.status === "sending" || live?.status === "sent";
  const [name, setName] = React.useState(snack?.name ?? pending?.snack.name ?? "");
  const [where, setWhere] = React.useState(snack?.where ?? pending?.snack.where ?? "");
  const [day, setDay] = React.useState(snack?.date ?? pending?.snack.date ?? date);
  const stopOptions = stopOptionsByDate[day] ?? [];
  const [stopId, setStopId] = React.useState<string | null>(() => {
    const stored = snack ? snack.stop?.id : pending?.snack.stopId;
    return stored && stopOptions.some((s) => s.id === stored) ? stored : null;
  });
  const [file, setFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = React.useState(false);
  const [pick, setPick] = React.useState<VerdictPick | null>(pickOf(pending?.verdict));
  const [comment, setComment] = React.useState(pending?.verdict?.comment ?? "");
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [notice, setNotice] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  const [deleting, startDeleting] = React.useTransition();
  const { confirm, dialog } = useConfirm();
  const ids = React.useId();
  const busy = saving || deleting || locked;
  useDialogDirty({ name, where, day, stopId, file: file?.name ?? null, removePhoto, pick, comment });

  const previewRef = React.useRef<string | null>(null);
  React.useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(picked);
    setFile(picked);
    setPreviewUrl(previewRef.current);
    setRemovePhoto(false);
  }

  function clearPhoto() {
    if (file) {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
      setFile(null);
      setPreviewUrl(null);
    } else {
      setRemovePhoto(true);
    }
  }

  function changeDay(next: string) {
    setDay(next);
    if (!(stopOptionsByDate[next] ?? []).some((s) => s.id === stopId)) setStopId(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    if (!snack) return keep();
    const offline = snackOfflineMessage("edit");
    if (offline) {
      setNotice(offline);
      return;
    }
    setNotice(null);
    // An untouched Stop on the same day stays as stored: a Surprise may hide it from this form.
    const untouchedStop = day === snack.date && stopId === null;
    const input = { date: day, name, where, stopId: untouchedStop ? undefined : stopId };
    startSaving(async () => {
      try {
        const result = await updateSnack(tripId, snack.id, input);
        if (!result.success) return setErrors(result.errors);
      } catch {
        toastRejected();
        return;
      }

      let photoOk = true;
      if (file) {
        photoOk = await uploadSnackPhoto(tripId, snack.id, file);
      } else if (snack.photo && removePhoto) {
        photoOk = await deleteAttachment(snack.photo.id).then((r) => r.success, () => false);
      }

      onDone();
      if (!photoOk) toast({ title: PHOTO_NOT_CHANGED });
    });
  }

  function keep() {
    setNotice(null);
    startSaving(async () => {
      let photo = removePhoto ? null : (live?.photo ?? null);
      if (file) {
        const made = await outboxPhoto(file);
        if (typeof made === "string") return setNotice(made);
        photo = made;
      }
      const fields = {
        snack: { date: day, name, where, stopId },
        photo,
        verdict: pick === null ? null : { score: scoreOf(pick), comment },
      };
      try {
        if (live) {
          await outbox.update({ ...live, ...fields });
          if (live.status === "failed") await outbox.retry(live.id);
        } else {
          await outbox.enqueue({
            kind: "snack",
            id: newClientId(),
            userId: outbox.userId,
            tripId,
            createdAt: Date.now(),
            status: "waiting",
            error: null,
            attempts: 0,
            nextAttemptAt: 0,
            ...fields,
          });
        }
      } catch (e) {
        return setNotice(e instanceof PhotoNotKeptError ? PHOTO_NOT_KEPT : NOT_KEPT_ON_PHONE);
      }
      onDone();
    });
  }

  async function remove() {
    if (live) return discardWaiting(live);
    if (!snack) return;
    const offline = snackOfflineMessage("delete");
    setNotice(offline);
    if (offline) return;
    const yes = await confirm({
      title: "Delete this snack?",
      description: "Its verdicts and photo go with it.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!yes) return;
    startDeleting(async () => {
      try {
        const result = await deleteSnack(tripId, snack.id);
        if (result.success) onDone();
        else setErrors(result.errors);
      } catch {
        toastRejected();
      }
    });
  }

  async function discardWaiting(item: SnackItem) {
    const yes = await confirm({
      title: "Delete this snack?",
      description: "Its verdicts and photo go with it.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!yes) return;
    startDeleting(async () => {
      try {
        await outbox.discard(item.id);
        onDone();
      } catch {
        toastRejected();
      }
    });
  }

  const shownPhoto = previewUrl ?? (snack?.photo && !removePhoto ? snack.photo.smallUrl : null);
  const waitingPhoto = !previewUrl && !removePhoto && live?.photo && !photoUnreadable(live) ? (live.photo.small ?? live.photo.file) : null;
  const unreadablePhoto = !previewUrl && !removePhoto && live !== undefined && photoUnreadable(live);
  const hasPhoto = Boolean(shownPhoto || waitingPhoto || unreadablePhoto);
  const shownStop = stopId ?? stopOptions.find((s) => s.isDefault)?.id ?? "";
  const fieldError = (key: string) => errors[key]?.[0];
  const top = formError(errors) ?? notice;

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {dialog}
      <FormError>{top ?? undefined}</FormError>

      <section aria-labelledby={`${ids}-photo`} className="flex flex-col gap-2.5">
        <Label id={`${ids}-photo`} asChild>
          <h3>Photo (optional)</h3>
        </Label>
        <div className="flex items-center gap-3">
          {shownPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- member-gated blob or a local preview
            <img src={shownPhoto} alt="" className={PREVIEW_CLASS} />
          ) : waitingPhoto ? (
            <BlobImage blob={waitingPhoto} className={PREVIEW_CLASS} />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <PhotoPicker capture label="Take a photo" icon={<Camera aria-hidden="true" />} onChange={pickPhoto} disabled={busy} compact={hasPhoto} />
              <PhotoPicker label="Choose a photo" icon={<ImagePlus aria-hidden="true" />} onChange={pickPhoto} disabled={busy} compact={hasPhoto} />
            </div>
            {hasPhoto ? (
              <Button type="button" variant="ghost" size="sm" onClick={clearPhoto} disabled={busy} className={cn("self-start text-destructive", SM_HIT)}>
                <Trash2 aria-hidden="true" />
                Remove photo
              </Button>
            ) : null}
            {unreadablePhoto ? <p className="text-meta font-semibold text-muted-foreground">{UNREADABLE_PHOTO}</p> : null}
          </div>
        </div>
      </section>

      <Field label="Name" error={fieldError("name")}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={SNACK_NAME_MAX} autoComplete="off" placeholder="Glühwein" />
      </Field>
      <Field label="Where (optional)" error={fieldError("where")}>
        <Input value={where} onChange={(e) => setWhere(e.target.value)} maxLength={SNACK_WHERE_MAX} autoComplete="off" placeholder="Christmas market stall" />
      </Field>

      {dates.length > 1 ? (
        <Field label="Day" error={fieldError("date")}>
          <DaySelect value={day} dates={snack && !dates.includes(snack.date) ? [snack.date, ...dates] : dates} onChange={changeDay} />
        </Field>
      ) : (
        <FormError>{fieldError("date")}</FormError>
      )}

      {stopOptions.length > 1 ? (
        <div className="flex flex-col gap-2.5">
          <Label id={`${ids}-stop`}>Stop</Label>
          <Segmented
            type="single"
            tone="ink"
            value={shownStop}
            onValueChange={(v) => v && setStopId(v)}
            aria-labelledby={`${ids}-stop`}
            className="grid w-full grid-flow-col auto-cols-fr"
          >
            {stopOptions.map((s) => (
              <SegmentedItem key={s.id} value={s.id} className="min-w-0 h-10">
                <span className="truncate">{s.name}</span>
              </SegmentedItem>
            ))}
          </Segmented>
          <FormError>{fieldError("stopId")}</FormError>
        </div>
      ) : null}

      {snack ? null : (
        <fieldset className="flex min-w-0 flex-col gap-3 rounded-md border-2 border-border bg-card p-3.5">
          <legend className="px-1 font-display text-body font-extrabold tracking-[-0.02em]">Your verdict (optional)</legend>
          <VerdictButtons value={pick} onChange={setPick} disabled={busy} />
          <VerdictComment value={comment} onChange={setComment} disabled={busy} />
        </fieldset>
      )}

      <DialogFooter>
        {snack || pending ? (
          <Button type="button" variant="outline" onClick={remove} loading={deleting} disabled={busy} className="text-destructive">
            Delete snack
          </Button>
        ) : (
          <DialogClose asChild>
            <Button type="button" variant="outline" className="max-sm:hidden">
              Cancel
            </Button>
          </DialogClose>
        )}
        <Button type="submit" variant="primary" size="lg" loading={saving} disabled={busy || !name.trim()}>
          {snack || pending ? "Save" : "Add snack"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function PhotoPicker({
  label,
  icon,
  capture = false,
  compact,
  disabled,
  onChange,
}: {
  label: string;
  icon: React.ReactNode;
  capture?: boolean;
  compact: boolean;
  disabled: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const id = React.useId();
  return (
    <div className="min-w-0">
      <input
        id={id}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        capture={capture ? "environment" : undefined}
        className="peer sr-only"
        onChange={onChange}
        disabled={disabled}
      />
      <label
        htmlFor={id}
        className={cn(
          "flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-soft px-3 text-meta font-extrabold text-muted-foreground transition-colors hover:border-border hover:text-foreground",
          "peer-focus-visible:outline-[3px] peer-focus-visible:outline-ring peer-disabled:pointer-events-none peer-disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
          compact ? "min-h-11" : "min-h-20 flex-col",
        )}
      >
        {icon}
        <span className="text-center">{label}</span>
      </label>
    </div>
  );
}

function DaySelect({ value, dates, onChange }: { value: string; dates: readonly string[]; onChange: (date: string) => void }) {
  const field = useFieldControl();
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full appearance-none rounded-md border-2 border-input bg-card pl-3 pr-9 text-body font-semibold text-foreground focus-visible:border-border focus-visible:outline-[3px] focus-visible:outline-offset-0 focus-visible:outline-ring"
        {...field}
      >
        {dates.map((d) => (
          <option key={d} value={d}>
            {formatLongDate(d)}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 opacity-60" aria-hidden="true" />
    </div>
  );
}
