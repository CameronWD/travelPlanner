"use client";

import * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ResponsiveMenu, ResponsiveMenuContent, ResponsiveMenuItem, ResponsiveMenuTrigger } from "@/components/ui/responsive-menu";
import { FormError } from "@/components/ui/form-error";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { NOTHING_CHANGED, formError, toastRejected } from "@/components/ui/action-failure";
import { SnackPhotoPlaceholder, photoFrame } from "@/components/snacks/snack-photo-placeholder";
import { ScoreChip, VerdictChip } from "@/components/snacks/score-chip";
import { SnackFormSheet } from "@/components/snacks/snack-form-sheet";
import { NOT_KEPT_ON_PHONE, snackOfflineMessage } from "@/components/snacks/snack-offline";
import { useOutbox } from "@/components/outbox/outbox-context";
import { OutboxChip } from "@/components/outbox/outbox-chip";
import { VerdictButtons, VerdictComment, pickOf, scoreOf, type VerdictPick } from "@/components/snacks/verdict-buttons";
import { SM_HIT } from "@/components/ui/touch-target";
import { cn } from "@/lib/cn";
import type { FieldErrors } from "@/lib/action-result";
import { verdictItemId, waitingVerdict } from "@/lib/outbox/merge";
import type { OutboxItem, OutboxStatus } from "@/lib/outbox/types";
import type { SnackPerson, SnackStopRef, SnackView, VerdictView } from "@/lib/snacks";
import { deleteVerdict } from "@/server/actions/snacks";

type SnackItem = Extract<OutboxItem, { kind: "snack" }>;
type VerdictItem = Extract<OutboxItem, { kind: "verdict" }>;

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
    <article data-snack className="flex min-w-0 flex-col gap-3 rounded-md border-2 border-border bg-card p-3">
      <div className={cn("flex min-w-0 gap-3", tile ? "flex-col" : "items-start")}>
        <SnackPhoto name={snack.name} photo={snack.photo} tile={tile} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-start gap-2">
            <h3 className="min-w-0 flex-1 break-words pt-1 font-display text-title font-extrabold leading-tight tracking-[-0.02em] text-foreground">
              {snack.name}
            </h3>
            {snack.combined !== null ? <ScoreChip score={snack.combined} /> : null}
            <ResponsiveMenu>
              <ResponsiveMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`More for ${snack.name}`}
                  className="-mr-1.5 -mt-1 shrink-0"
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
            <p data-snack-meta className="min-w-0 break-words text-meta font-semibold text-muted-foreground">
              {meta}
            </p>
          ) : null}
        </div>
      </div>
      <VerdictArea tripId={tripId} snackId={snack.id} verdicts={snack.verdicts} myVerdict={snack.myVerdict} />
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
  const frame = photoFrame(tile);
  if (!photo) return <SnackPhotoPlaceholder tile={tile} />;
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

export function VerdictArea({
  tripId,
  snackId,
  verdicts,
  myVerdict,
  own,
}: {
  tripId: string;
  snackId: string;
  verdicts: readonly VerdictView[];
  myVerdict: SnackView["myVerdict"];
  own?: SnackItem;
}) {
  const outbox = useOutbox();
  const ownLive = own ? ((outbox.items.find((item) => item.id === own.id) as SnackItem | undefined) ?? own) : undefined;
  const carrier = ownLive && ownLive.status !== "sent" ? ownLive : undefined;
  const verdictItem = outbox.items.find((item): item is VerdictItem => item.id === verdictItemId(outbox.userId, snackId) && item.kind === "verdict");
  const pending = waitingVerdict(outbox.items, snackId);
  const mine = pending ?? myVerdict;
  const target = carrier ?? verdictItem;
  const locked = target?.status === "sending";
  const [editing, setEditing] = React.useState(false);
  const [pick, setPick] = React.useState<VerdictPick | null>(pickOf(mine));
  const [comment, setComment] = React.useState(mine?.comment ?? "");
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [notice, setNotice] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  const [removing, startRemoving] = React.useTransition();
  const busy = saving || removing || locked;
  const fieldKeyed = Boolean(errors.score?.length || errors.comment?.length);
  const formLevel = notice ?? formError(errors) ?? (Object.keys(errors).length > 0 && !fieldKeyed ? NOTHING_CHANGED : undefined);

  function startChange() {
    setPick(pickOf(mine));
    setComment(mine?.comment ?? "");
    setErrors({});
    setNotice(null);
    setEditing(true);
  }

  function give() {
    if (pick === null) return;
    const score = scoreOf(pick);
    setErrors({});
    setNotice(null);
    startSaving(async () => {
      try {
        if (carrier) await outbox.update({ ...carrier, verdict: { score, comment } });
        else if (verdictItem && verdictItem.status !== "sent") await outbox.update({ ...verdictItem, score, comment });
        else {
          await outbox.enqueue({
            kind: "verdict",
            id: verdictItemId(outbox.userId, snackId),
            userId: outbox.userId,
            tripId,
            createdAt: Date.now(),
            status: "waiting",
            error: null,
            attempts: 0,
            nextAttemptAt: 0,
            snackId,
            score,
            comment,
          });
        }
        if (target?.status === "failed") await outbox.retry(target.id);
        setEditing(false);
      } catch {
        setNotice(NOT_KEPT_ON_PHONE);
      }
    });
  }

  function remove() {
    setErrors({});
    const onServer = !carrier && (myVerdict !== null || verdictItem?.status === "sent");
    const offline = onServer ? snackOfflineMessage("removeVerdict") : null;
    setNotice(offline);
    if (offline) return;
    startRemoving(async () => {
      try {
        if (carrier) {
          await outbox.update({ ...carrier, verdict: null });
        } else {
          // Discarded first, so a drain can't send the change again after the server delete.
          if (verdictItem) await outbox.discard(verdictItem.id);
          if (onServer) {
            const result = await deleteVerdict(tripId, snackId);
            if (!result.success) return setErrors(result.errors);
          }
        }
        setEditing(false);
        setPick(null);
        setComment("");
      } catch {
        toastRejected();
      }
    });
  }

  if (mine && !editing) {
    return (
      <div className="min-w-0 border-t-2 border-muted pt-3">
        <ul aria-label="Verdicts" className="grid grid-cols-2 gap-2">
          {pending ? (
            <>
              <VerdictTile
                mine
                name="You"
                author={verdicts.find((v) => v.mine)?.author}
                score={pending.score}
                comment={pending.comment}
                status={verdictItem ? pending.status : undefined}
                onChange={locked ? undefined : startChange}
              />
              {verdicts.map((v) => (v.mine ? null : <OtherVerdict key={v.author.id} verdict={v} />))}
            </>
          ) : (
            verdicts.map((v) => (v.hidden ? null : <OtherVerdict key={v.author.id} verdict={v} onChange={startChange} />))
          )}
        </ul>
      </div>
    );
  }

  const hidden = verdicts.filter((v) => v.hidden);
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t-2 border-muted pt-3">
      {hidden.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {hidden.map((v) => (
            <li key={v.author.id} className="flex min-w-0 items-center gap-2 text-meta font-semibold text-muted-foreground">
              <TravellerAvatar traveller={v.author} size={24} />
              <span className="min-w-0 break-words">{v.author.name} has scored this</span>
            </li>
          ))}
        </ul>
      ) : null}
      <VerdictButtons value={pick} onChange={setPick} disabled={busy} />
      <FormError>{errors.score?.[0]}</FormError>
      <VerdictComment value={comment} onChange={setComment} disabled={busy} />
      <FormError>{errors.comment?.[0]}</FormError>
      <FormError>{formLevel}</FormError>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" onClick={give} loading={saving} disabled={busy || pick === null}>
          {editing ? "Update verdict" : "Give verdict"}
        </Button>
        {editing ? (
          <>
            <Button type="button" variant="ghost" onClick={remove} loading={removing} disabled={busy} className="text-destructive">
              Remove my verdict
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)} disabled={saving || removing}>
              Cancel
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function OtherVerdict({ verdict, onChange }: { verdict: VerdictView; onChange?: () => void }) {
  if (verdict.hidden) {
    return (
      <li className="flex min-w-0 items-center gap-2 rounded-md bg-muted/60 p-2.5 text-meta font-semibold text-muted-foreground">
        <TravellerAvatar traveller={verdict.author} size={24} />
        <span className="min-w-0 break-words">{verdict.author.name} has scored this</span>
      </li>
    );
  }
  return (
    <VerdictTile
      mine={verdict.mine}
      name={verdict.mine ? "You" : verdict.author.name}
      author={verdict.author}
      score={verdict.score}
      comment={verdict.comment}
      onChange={onChange}
    />
  );
}

function VerdictTile({
  mine,
  name,
  author,
  score,
  comment,
  status,
  onChange,
}: {
  mine: boolean;
  name: string;
  author?: SnackPerson;
  score: number | null;
  comment: string;
  status?: OutboxStatus;
  onChange?: () => void;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-1.5 rounded-md bg-muted/60 p-2.5">
      <div className={cn("grid min-w-0 items-center gap-x-2 gap-y-1.5", author ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-1")}>
        {author ? <TravellerAvatar traveller={author} size={24} className="shrink-0" /> : null}
        <span className="min-w-0 truncate text-meta font-extrabold text-foreground">{name}</span>
        <div className={cn("flex min-h-9 min-w-0 items-center gap-2", author && "col-start-2")}>
          <VerdictChip score={score} size="sm" />
          {mine && onChange ? (
            <Button type="button" variant="ghost" size="sm" onClick={onChange} className={cn("shrink-0 px-1", SM_HIT)}>
              Change
            </Button>
          ) : null}
        </div>
      </div>
      {status ? <OutboxChip status={status} className="self-start" /> : null}
      {comment ? <p className="min-w-0 whitespace-pre-line break-words text-body font-semibold text-foreground">{comment}</p> : null}
    </li>
  );
}
