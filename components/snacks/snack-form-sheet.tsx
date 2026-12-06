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
import { VerdictButtons, VerdictComment } from "@/components/snacks/verdict-buttons";
import { SM_HIT } from "@/components/ui/touch-target";
import { cn } from "@/lib/cn";
import { formatLongDate } from "@/lib/dates";
import { compressImage, compressJournalSmall, oversizeUploadMessage } from "@/lib/image-compress";
import type { FieldErrors } from "@/lib/action-result";
import type { SnackStopOption, SnackView } from "@/lib/snacks";
import { snackOfflineMessage } from "@/components/snacks/snack-offline";
import { SNACK_NAME_MAX, SNACK_WHERE_MAX } from "@/lib/snack-limits";
import { createSnack, deleteSnack, saveVerdict, updateSnack } from "@/server/actions/snacks";
import { deleteAttachment, uploadAttachment } from "@/server/actions/attachments";

const PHOTO_FAILED = "Snack added, but the photo didn't upload. Open it to try again.";
const PHOTO_NOT_CHANGED = "Snack saved, but the photo didn't change. Open it to try again.";
const VERDICT_FAILED = "Snack added, but your verdict didn't save. Give it on the snack.";

export interface SnackFormSheetProps {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  dates: readonly string[];
  stopOptionsByDate: Record<string, SnackStopOption[]>;
  snack?: SnackView;
}

export function SnackFormSheet({ open, onOpenChange, snack, ...rest }: SnackFormSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="font-display text-[26px]">{snack ? "Edit snack" : "Add a snack"}</DialogTitle>
        </DialogHeader>
        {/* DialogContent mounts this only while open, so each opening starts from the props. */}
        <SnackForm {...rest} snack={snack} onDone={() => onOpenChange(false)} />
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

function SnackForm({
  tripId,
  date,
  dates,
  stopOptionsByDate,
  snack,
  onDone,
}: Omit<SnackFormSheetProps, "open" | "onOpenChange"> & { onDone: () => void }) {
  const [name, setName] = React.useState(snack?.name ?? "");
  const [where, setWhere] = React.useState(snack?.where ?? "");
  const [day, setDay] = React.useState(snack?.date ?? date);
  const stopOptions = stopOptionsByDate[day] ?? [];
  const [stopId, setStopId] = React.useState<string | null>(() =>
    snack?.stop && stopOptions.some((s) => s.id === snack.stop?.id) ? snack.stop.id : null,
  );
  const [file, setFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = React.useState(false);
  const [score, setScore] = React.useState<number | null>(null);
  const [comment, setComment] = React.useState("");
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [notice, setNotice] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  const [deleting, startDeleting] = React.useTransition();
  const { confirm, dialog } = useConfirm();
  const ids = React.useId();
  const busy = saving || deleting;
  useDialogDirty({ name, where, day, stopId, file: file?.name ?? null, removePhoto, score, comment });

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
    const offline = snackOfflineMessage(snack ? "edit" : "add");
    if (offline) {
      setNotice(offline);
      return;
    }
    setNotice(null);
    // An untouched Stop on the same day stays as stored: a Surprise may hide it from this form.
    const untouchedStop = snack !== undefined && day === snack.date && stopId === null;
    const input = { date: day, name, where, stopId: untouchedStop ? undefined : stopId };
    startSaving(async () => {
      let snackId: string;
      try {
        if (snack) {
          const result = await updateSnack(tripId, snack.id, input);
          if (!result.success) return setErrors(result.errors);
          snackId = snack.id;
        } else {
          const result = await createSnack(tripId, input);
          if (!result.success) return setErrors(result.errors);
          snackId = result.id;
        }
      } catch {
        toastRejected();
        return;
      }

      let photoOk = true;
      if (file) {
        photoOk = await uploadSnackPhoto(tripId, snackId, file);
      } else if (snack?.photo && removePhoto) {
        photoOk = await deleteAttachment(snack.photo.id).then((r) => r.success, () => false);
      }
      let verdictOk = true;
      if (!snack && score !== null) {
        verdictOk = await saveVerdict(tripId, snackId, { score, comment }).then((r) => r.success, () => false);
      }

      onDone();
      if (!photoOk) toast({ title: snack ? PHOTO_NOT_CHANGED : PHOTO_FAILED });
      if (!verdictOk) toast({ title: VERDICT_FAILED });
    });
  }

  async function remove() {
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

  const shownPhoto = previewUrl ?? (snack?.photo && !removePhoto ? snack.photo.smallUrl : null);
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
            <img src={shownPhoto} alt="" className="size-[88px] shrink-0 rounded-md border-2 border-border object-cover" />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <PhotoPicker capture label="Take a photo" icon={<Camera aria-hidden="true" />} onChange={pickPhoto} disabled={busy} compact={Boolean(shownPhoto)} />
              <PhotoPicker label="Choose a photo" icon={<ImagePlus aria-hidden="true" />} onChange={pickPhoto} disabled={busy} compact={Boolean(shownPhoto)} />
            </div>
            {shownPhoto ? (
              <Button type="button" variant="ghost" size="sm" onClick={clearPhoto} disabled={busy} className={cn("self-start text-destructive", SM_HIT)}>
                <Trash2 aria-hidden="true" />
                Remove photo
              </Button>
            ) : null}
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
        <fieldset className="flex min-w-0 flex-col gap-3 rounded-[14px] border-2 border-border bg-card p-3.5">
          <legend className="px-1 font-display text-base font-extrabold tracking-[-0.02em]">Your verdict (optional)</legend>
          <VerdictButtons value={score} onChange={setScore} disabled={busy} />
          <VerdictComment value={comment} onChange={setComment} disabled={busy} />
        </fieldset>
      )}

      <DialogFooter>
        {snack ? (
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
          {snack ? "Save" : "Add snack"}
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
          "flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-soft px-3 text-[13px] font-extrabold text-muted-foreground transition-colors hover:border-border hover:text-foreground",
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
        className="h-12 w-full appearance-none rounded-md border-2 border-input bg-card pl-3 pr-9 text-base font-semibold text-foreground sm:text-[15px] focus-visible:border-border focus-visible:outline-[3px] focus-visible:outline-offset-0 focus-visible:outline-ring"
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
