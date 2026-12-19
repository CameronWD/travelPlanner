"use client";

import { AppLink } from "@/components/navigation/app-link";
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { groupHomeSteps, type HomeNextSteps, type HomeStepRow } from "@/lib/home-next-steps";
import { Card } from "@/components/ui/card";
import { CountBadge } from "@/components/ui/count-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ROW_NAME_CLASS } from "@/components/ui/row-text";
import { useUndoableAction } from "@/components/ui/use-undoable-action";
import { ReminderNotes } from "@/components/trip/reminder-notes";
import { MarkFineButton } from "@/components/trip/marked-fine";
import { ICONS, TONES } from "@/components/trip/home/desktop/sort-row-style";
import { updateReminder } from "@/server/actions/reminders";
import { recordUsageAction } from "@/lib/usage/client";

// Home renders a phone and a desktop copy of this list on one page (CSS
// hides one), so a Reminder dismissed in one must leave both. An id is
// forgotten once the server's list no longer has it, so a Reminder brought
// back elsewhere shows again.
const EMPTY: ReadonlySet<string> = new Set();
const dismissedByTrip = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setDismissed(tripId: string, reminderId: string, dismissed: boolean) {
  const prev = dismissedByTrip.get(tripId) ?? EMPTY;
  if (prev.has(reminderId) === dismissed) return;
  const next = new Set(prev);
  if (dismissed) next.add(reminderId);
  else next.delete(reminderId);
  dismissedByTrip.set(tripId, next);
  for (const l of listeners) l();
}

function useDismissed(tripId: string): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribe,
    () => dismissedByTrip.get(tripId) ?? EMPTY,
    () => EMPTY,
  );
}


function RowBody({ row }: { row: HomeStepRow }) {
  const Icon = ICONS[row.icon];
  return (
    <>
      <span
        aria-hidden="true"
        className={cn("island grid size-10 shrink-0 place-items-center rounded-sm border-2 border-border", TONES[row.tone])}
      >
        <Icon className="size-5" strokeWidth={2.5} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span title={row.title} className={cn(ROW_NAME_CLASS, "text-body font-bold leading-snug")}>{row.title}</span>
        {row.subtitle ? <span className="line-clamp-2 text-meta leading-snug text-muted-foreground">{row.subtitle}</span> : null}
      </span>
      <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
    </>
  );
}

const ROW_CLASS = "flex min-h-11 min-w-0 flex-1 items-center gap-3.5 rounded-md py-2.5 hover:bg-muted/40";

function StepRow({
  tripId,
  row,
  onGotIt,
  onOpenGroup,
}: {
  tripId: string;
  row: HomeStepRow;
  onGotIt: (row: HomeStepRow) => void;
  onOpenGroup: (row: HomeStepRow) => void;
}) {
  return (
    <li className="border-t-2 border-border-soft first:border-t-0">
      <div className="flex items-center gap-2">
        {row.members ? (
          <button type="button" className={ROW_CLASS} onClick={() => onOpenGroup(row)}>
            <RowBody row={row} />
          </button>
        ) : row.href ? (
          <AppLink href={row.href} className={ROW_CLASS}>
            <RowBody row={row} />
          </AppLink>
        ) : null}
        {row.reminderId ? (
          <Button variant="outline" size="sm" className="shrink-0" onClick={() => onGotIt(row)}>
            Got it
            <span className="sr-only">: {row.title}</span>
          </Button>
        ) : null}
        {row.fine ? <MarkFineButton tripId={tripId} target={row.fine} /> : null}
      </div>
      {row.notes ? <div className="pb-2 pl-13.5"><ReminderNotes notes={row.notes} /></div> : null}
    </li>
  );
}

export function NextStepsList({ tripId, steps, reviewLine }: { tripId: string; steps: HomeNextSteps; reviewLine?: ReactNode }) {
  const headingId = useId();
  const gone = useDismissed(tripId);
  const [seeAll, setSeeAll] = useState(false);
  const [groupRank, setGroupRank] = useState<number | null>(null);

  useEffect(() => {
    const present = new Set(steps.all.flatMap((r) => (r.reminderId ? [r.reminderId] : [])));
    for (const id of gone) if (!present.has(id)) setDismissed(tripId, id, false);
  }, [steps, gone, tripId]);

  const gotIt = useUndoableAction<{ reminderId: string; title: string }>({
    apply: (r) => setDismissed(tripId, r.reminderId, true),
    persist: (r) => updateReminder(r.reminderId, { dismissed: true }),
    revert: (r) => setDismissed(tripId, r.reminderId, false),
    undo: (r) => updateReminder(r.reminderId, { dismissed: false }),
    applyUndo: (r) => setDismissed(tripId, r.reminderId, false),
    revertUndo: (r) => setDismissed(tripId, r.reminderId, true),
    done: (r) => ({ title: "Dismissed", description: r.title }),
    failure: "Couldn’t dismiss that reminder.",
  });

  const all = steps.all.filter((r) => !r.reminderId || !gone.has(r.reminderId));
  const rows = groupHomeSteps(all);
  const total = steps.total - (steps.all.length - all.length);
  const more = steps.more ?? [];
  if (steps.all.length === 0 && more.length === 0) return reviewLine ?? null;

  const onGotIt = (row: HomeStepRow) => {
    recordUsageAction("reminder-got-it");
    void gotIt.run({ reminderId: row.reminderId!, title: row.title });
  };
  const onOpenGroup = (row: HomeStepRow) => setGroupRank(row.rank);
  const group = rows.find((r) => r.members && r.rank === groupRank) ?? null;
  const reachable = rows.reduce((n, r) => n + (r.members?.length ?? 1), 0);
  const hasMore = reachable < all.length;

  return (
    <Card className="flex min-h-0 flex-col p-4 lg:p-5" aria-labelledby={headingId} data-testid="next-steps">
      <div className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="font-display text-title font-extrabold leading-tight tracking-[-0.03em] text-foreground lg:text-section">
          Next steps
          {total > 0 ? <span className="sr-only">, {total}</span> : null}
        </h2>
        {total > 0 ? <CountBadge key={total} count={total} /> : null}
      </div>
      {rows.length > 0 ? (
        <ul className="mt-1.5 flex min-h-0 flex-col overflow-y-auto">
          {rows.map((row) => (
            <StepRow key={row.id} tripId={tripId} row={row} onGotIt={onGotIt} onOpenGroup={onOpenGroup} />
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-body text-muted-foreground">Nothing to sort out right now.</p>
      )}
      {hasMore || more.length > 0 ? (
        <button
          type="button"
          onClick={() => setSeeAll(true)}
          className="mt-1 inline-flex min-h-11 items-center gap-1 self-start text-body font-bold text-foreground hover:underline"
        >
          See all
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
      {reviewLine ? <div className="mt-3">{reviewLine}</div> : null}
      <Dialog open={seeAll} onOpenChange={setSeeAll}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Next steps</DialogTitle>
          </DialogHeader>
          <ul className="flex flex-col">
            {all.map((row) => (
              <StepRow key={row.id} tripId={tripId} row={row} onGotIt={onGotIt} onOpenGroup={onOpenGroup} />
            ))}
          </ul>
          {more.length > 0 ? (
            <>
              <h3 className="mt-3 text-body font-bold text-foreground">Also flagged</h3>
              <ul className="flex flex-col">
                {more.map((row) => (
                  <StepRow key={row.id} tripId={tripId} row={row} onGotIt={onGotIt} onOpenGroup={onOpenGroup} />
                ))}
              </ul>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={group != null} onOpenChange={(open) => (open ? null : setGroupRank(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{group?.title}</DialogTitle>
          </DialogHeader>
          <ul className="flex flex-col">
            {group?.members?.map((row) => (
              <StepRow key={row.id} tripId={tripId} row={row} onGotIt={onGotIt} onOpenGroup={onOpenGroup} />
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
