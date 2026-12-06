"use client";

import * as React from "react";
import { Cookie, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ResponsiveMenu, ResponsiveMenuContent, ResponsiveMenuItem, ResponsiveMenuTrigger } from "@/components/ui/responsive-menu";
import { FormError } from "@/components/ui/form-error";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { NOTHING_CHANGED, formError, toastRejected } from "@/components/ui/action-failure";
import { ScoreChip } from "@/components/snacks/score-chip";
import { SnackFormSheet } from "@/components/snacks/snack-form-sheet";
import { snackOfflineMessage } from "@/components/snacks/snack-offline";
import { VerdictButtons, VerdictComment } from "@/components/snacks/verdict-buttons";
import { SM_HIT } from "@/components/ui/touch-target";
import { cn } from "@/lib/cn";
import type { FieldErrors } from "@/lib/action-result";
import type { SnackStopRef, SnackView, VerdictView } from "@/lib/snacks";
import { deleteVerdict, saveVerdict } from "@/server/actions/snacks";

export interface SnackCardProps {
  tripId: string;
  snack: SnackView;
  dates: readonly string[];
  stopOptionsByDate: Record<string, SnackStopRef[]>;
  layout?: "row" | "tile";
}

export function SnackCard({ tripId, snack, dates, stopOptionsByDate, layout = "row" }: SnackCardProps) {
  const [editOpen, setEditOpen] = React.useState(false);
  const meta = [snack.where, snack.stop?.name].filter(Boolean).join(" · ");
  const tile = layout === "tile";

  return (
    <article data-snack className="flex min-w-0 flex-col gap-3 rounded-[14px] border-2 border-border bg-card p-3">
      <div className={cn("flex min-w-0 gap-3", tile ? "flex-col" : "items-start")}>
        <SnackPhoto name={snack.name} photo={snack.photo} tile={tile} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-start gap-2">
            <h3 className="min-w-0 flex-1 break-words pt-1 font-display text-[17px] font-extrabold leading-tight tracking-[-0.02em] text-foreground">
              {snack.name}
            </h3>
            {snack.combined !== null ? <ScoreChip score={snack.combined} /> : null}
            <ResponsiveMenu>
              <ResponsiveMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`More for ${snack.name}`}
                  className="-mr-1.5 -mt-1 size-10 shrink-0"
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </ResponsiveMenuTrigger>
              <ResponsiveMenuContent align="end" title={snack.name}>
                <ResponsiveMenuItem onSelect={() => setEditOpen(true)}>Edit</ResponsiveMenuItem>
              </ResponsiveMenuContent>
            </ResponsiveMenu>
          </div>
          {meta ? (
            <p data-snack-meta className="min-w-0 break-words text-[13px] font-semibold text-muted-foreground">
              {meta}
            </p>
          ) : null}
        </div>
      </div>
      <VerdictArea tripId={tripId} snack={snack} />
      <SnackFormSheet
        tripId={tripId}
        open={editOpen}
        onOpenChange={setEditOpen}
        date={snack.date}
        dates={dates}
        stopOptionsByDate={stopOptionsByDate}
        snack={snack}
      />
    </article>
  );
}

function SnackPhoto({ name, photo, tile }: { name: string; photo: SnackView["photo"]; tile: boolean }) {
  const frame = cn("shrink-0 overflow-hidden rounded-md border-2 border-border", tile ? "aspect-[4/3] w-full" : "size-16");
  if (!photo) {
    return (
      <div aria-hidden="true" className={cn(frame, "grid place-items-center bg-sun/25 text-sun-text")}>
        <Cookie className={tile ? "size-8" : "size-6"} />
      </div>
    );
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={`View ${name} photo`} className={cn(frame, "tap-target")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- member-gated dynamic blob, not statically optimisable */}
          <img src={photo.smallUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        </button>
      </DialogTrigger>
      <DialogContent bare aria-describedby={undefined} className="sm:max-w-lg">
        <DialogTitle className="sr-only">{name}</DialogTitle>
        {/* eslint-disable-next-line @next/next/no-img-element -- member-gated dynamic blob, not statically optimisable */}
        <img src={photo.url} alt={name} className="max-h-[85vh] w-full rounded-lg object-contain" />
      </DialogContent>
    </Dialog>
  );
}

function VerdictArea({ tripId, snack }: { tripId: string; snack: SnackView }) {
  const mine = snack.myVerdict;
  const [editing, setEditing] = React.useState(false);
  const [score, setScore] = React.useState<number | null>(mine?.score ?? null);
  const [comment, setComment] = React.useState(mine?.comment ?? "");
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [notice, setNotice] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  const [removing, startRemoving] = React.useTransition();
  const busy = saving || removing;
  const fieldKeyed = Boolean(errors.score?.length || errors.comment?.length);
  const formLevel = notice ?? formError(errors) ?? (Object.keys(errors).length > 0 && !fieldKeyed ? NOTHING_CHANGED : undefined);

  function startChange() {
    setScore(mine?.score ?? null);
    setComment(mine?.comment ?? "");
    setErrors({});
    setNotice(null);
    setEditing(true);
  }

  function give() {
    if (score === null) return;
    setErrors({});
    const offline = snackOfflineMessage("verdict");
    setNotice(offline);
    if (offline) return;
    startSaving(async () => {
      try {
        const result = await saveVerdict(tripId, snack.id, { score, comment });
        if (result.success) setEditing(false);
        else setErrors(result.errors);
      } catch {
        toastRejected();
      }
    });
  }

  function remove() {
    setErrors({});
    const offline = snackOfflineMessage("removeVerdict");
    setNotice(offline);
    if (offline) return;
    startRemoving(async () => {
      try {
        const result = await deleteVerdict(tripId, snack.id);
        if (result.success) {
          setEditing(false);
          setScore(null);
          setComment("");
        } else setErrors(result.errors);
      } catch {
        toastRejected();
      }
    });
  }

  if (mine && !editing) {
    return (
      <div className="min-w-0 border-t-2 border-muted pt-3">
        <ul aria-label="Verdicts" className="grid grid-cols-2 gap-2">
          {snack.verdicts.map((v) => (v.hidden ? null : <VerdictTile key={v.author.id} verdict={v} onChange={startChange} />))}
        </ul>
      </div>
    );
  }

  const hidden = snack.verdicts.filter((v) => v.hidden);
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t-2 border-muted pt-3">
      {hidden.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {hidden.map((v) => (
            <li key={v.author.id} className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-muted-foreground">
              <TravellerAvatar traveller={v.author} size={24} />
              <span className="min-w-0 break-words">{v.author.name} has scored this</span>
            </li>
          ))}
        </ul>
      ) : null}
      <VerdictButtons value={score} onChange={setScore} disabled={busy} />
      <FormError>{errors.score?.[0]}</FormError>
      <VerdictComment value={comment} onChange={setComment} disabled={busy} />
      <FormError>{errors.comment?.[0]}</FormError>
      <FormError>{formLevel}</FormError>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={give} loading={saving} disabled={busy || score === null}>
          {editing ? "Update verdict" : "Give verdict"}
        </Button>
        {editing ? (
          <>
            <Button type="button" variant="ghost" onClick={remove} loading={removing} disabled={busy} className="text-destructive">
              Remove my verdict
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function VerdictTile({ verdict, onChange }: { verdict: Extract<VerdictView, { hidden: false }>; onChange: () => void }) {
  return (
    <li className="flex min-w-0 flex-col gap-1.5 rounded-md bg-muted/60 p-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <TravellerAvatar traveller={verdict.author} size={24} />
        <span className="min-w-0 flex-1 text-[13px] font-extrabold text-foreground">{verdict.mine ? "You" : verdict.author.name}</span>
        <ScoreChip score={verdict.score} size="sm" />
      </div>
      {verdict.comment ? <p className="min-w-0 whitespace-pre-line break-words text-sm font-medium text-foreground">{verdict.comment}</p> : null}
      {verdict.mine ? (
        <Button type="button" variant="ghost" size="sm" onClick={onChange} className={cn("-ml-2 self-start", SM_HIT)}>
          Change
        </Button>
      ) : null}
    </li>
  );
}
