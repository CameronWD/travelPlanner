"use client";

import * as React from "react";
import { useTransition } from "react";
import {
  Check,
  Plus,
  ChevronUp,
  ChevronDown,
  CalendarClock,
  AlertTriangle,
  Clock3,
  ShoppingBasket,
  ArrowRightLeft,
  Ellipsis,
  Pencil,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { todayISO, todayLocalISO } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea, submitOnEnter } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  useDialogDirty,
} from "@/components/ui/dialog";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { Card, cardVariants } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ProgressBar } from "@/components/ui/progress-bar";
import { RowActions } from "@/components/ui/row-actions";
import { Sheet, SheetTitle } from "@/components/ui/sheet";
import { DragSheetContent } from "@/components/plan/drag-sheet-content";
import { useMediaQuery } from "@/components/ui/use-media-query";
import { useReturnFocusAfterPick } from "@/components/ui/use-return-focus";
import {
  ResponsiveMenu,
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuTrigger,
} from "@/components/ui/responsive-menu";
import {
  addChecklistItem,
  updateChecklistItem,
  toggleChecklistItem,
  deleteChecklistItem,
  reorderChecklistItem,
  setBuyState,
  movePackingItem,
} from "@/server/actions/checklists";
import type { ChecklistKind } from "@/lib/enum-values";
import { toOwnerId, type PackingOwnerRef } from "@/lib/packing-access";
import { travellerName, type TravellerLike } from "@/lib/traveller";
import { AnimatedList, AnimatedItem } from "@/components/ui/animated-list";
import { useDeleteWithConfirm } from "@/components/ui/use-delete-with-confirm";
import { toastRefused, toastRejected } from "@/components/ui/action-failure";
import { failureMessage } from "@/components/ui/failure-message";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ChecklistMember {
  id: string;
  name: string | null;
  image: string | null;
  displayName?: string | null;
  photoKey?: string | null;
  photoUpdatedAt?: Date | null;
}

export interface ChecklistItemRow {
  id: string;
  kind: ChecklistKind;
  text: string;
  done: boolean;
  dueDate?: string | null;
  sortOrder: number;
  assignedTo?: ChecklistMember | null;
  /** A PACKING item's shopping state (spec 2026-10-02 §G): null | "NEEDED" | "BOUGHT". */
  buy: string | null;
  ownerId?: string | null;
  packedBy?: TravellerLike | null;
}

type AssigneeFilter = "all" | "anyone" | string;

type OptimisticChange =
  | { kind: "done"; id: string; done: boolean }
  | { kind: "buy"; id: string }
  | { kind: "move"; id: string; direction: "up" | "down" };

export type ChecklistMoveTarget = { to: PackingOwnerRef; label: string };

interface ChecklistProps {
  tripId: string;
  kind: ChecklistKind;
  items: ChecklistItemRow[];
  members?: ChecklistMember[];
  /** Show due-date column (default: true for PRETRIP) */
  showDueDate?: boolean;
  /** Show assignee column (default: true for PRETRIP) */
  showAssignee?: boolean;
  addOwner?: PackingOwnerRef;
  addLabel?: string;
  readOnly?: boolean;
  showPackedBy?: boolean;
  moveTargets?: ChecklistMoveTarget[];
  // null shows only the add row; undefined keeps the default empty state.
  emptyState?: React.ReactNode;
}

// ---------------------------------------------------------------------------
// "Today" — SSR-safe client-local calendar day.
//
// Mirrors the CalendarViews view-toggle pattern (components/trip/calendar-views.tsx):
// useSyncExternalStore gives the server (and pre-hydration client) a stable
// snapshot — the UTC day — so both sides agree and hydration never mismatches.
// After hydration the device-local day (todayLocalISO) takes over. No
// setState-in-an-effect involved.
// ---------------------------------------------------------------------------

function subscribeToday(): () => void {
  // The device-local day doesn't need live updates within a mounted session
  // (a day boundary crossing mid-session re-resolves on the next render
  // anyway) — a no-op subscribe is the correct shape here, same as any
  // useSyncExternalStore source that only needs to resolve once on the client.
  return () => {};
}

function getTodaySnapshot(): string {
  return todayLocalISO();
}

function getTodayServerSnapshot(): string {
  return todayISO();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Format a YYYY-MM-DD string as a short human-readable date (e.g. "1 Jul").
 * Parses as UTC midnight to match how dueDateStatus compares dates.
 */
function formatShortDueDate(dueDate: string): string {
  return new Date(`${dueDate}T00:00:00Z`).toLocaleDateString("en-AU", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Returns a due-date status hint for display. Returns null if no dueDate.
 * `today` is the caller-resolved "today" (see subscribeToday/getTodaySnapshot
 * above) — SSR-safe (UTC day) until hydration, device-local day after.
 */
function dueDateStatus(
  dueDate: string | null | undefined,
  done: boolean,
  today: string,
): { label: string; variant: "overdue" | "soon" | "normal" } | null {
  if (!dueDate || done) return null;
  const formatted = formatShortDueDate(dueDate);
  if (dueDate < today)
    return { label: `Overdue · ${formatted}`, variant: "overdue" };
  // "due soon" = within 7 days
  const diff =
    (new Date(`${dueDate}T00:00:00Z`).getTime() -
      new Date(`${today}T00:00:00Z`).getTime()) /
    86_400_000;
  if (diff <= 7) return { label: `Due soon · ${formatted}`, variant: "soon" };
  return { label: `Due · ${formatted}`, variant: "normal" };
}

// ---------------------------------------------------------------------------
// AddItemForm — inline form at the bottom of the list
// ---------------------------------------------------------------------------

function AddItemForm({
  tripId,
  kind,
  members,
  showDueDate,
  showAssignee,
  defaultAssigneeId,
  owner,
  addLabel,
}: {
  tripId: string;
  kind: ChecklistKind;
  members?: ChecklistMember[];
  showDueDate?: boolean;
  showAssignee?: boolean;
  defaultAssigneeId?: string;
  owner?: PackingOwnerRef;
  addLabel?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [text, setText] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [assignedToId, setAssignedToId] = React.useState(defaultAssigneeId ?? "");
  const [error, setError] = React.useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError("Text is required");
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await addChecklistItem(tripId, {
          kind,
          text: text.trim(),
          dueDate: dueDate || undefined,
          assignedToId: assignedToId || undefined,
          ...(owner && { owner }),
        });
        if (result.success) {
          setText("");
          setDueDate("");
          setAssignedToId(defaultAssigneeId ?? "");
        } else {
          const firstError = Object.values(result.errors)[0]?.[0];
          setError(firstError ?? "Couldn’t add that item. Try again.");
        }
      } catch {
        setError(failureMessage("Couldn’t add that item. Try again."));
      }
    });
  }

  return (
    // `@container`: this form now also renders inside a Checklists grid card
    // (LA-017), which is always narrower than the ~700px this row layout
    // needs, regardless of viewport — a viewport-based `sm:` broke
    // (input/date/assignee/button overlapped) whenever the form's own
    // rendered width, not the viewport, was the narrow one. Querying the
    // form's own box from this wrapper side-steps that (a container can't
    // query itself, so the `@min-[700px]:` variants below live one level
    // down): it stays stacked in a grid card at any desktop width, and still
    // rows up in the full-width tab panel once there's actually room.
    <div className="@container">
      <form
        onSubmit={handleSubmit}
        aria-label={addLabel ?? (kind === "PRETRIP" ? "Add a pre-trip task" : "Add a packing item")}
        className={cn(
          cardVariants({ dashed: true }),
          "flex flex-col gap-3 p-3.5 @min-[700px]:flex-row @min-[700px]:items-end @min-[700px]:p-gutter",
        )}
      >
        <div className="flex-1 min-w-0">
          <Field label="New item" error={error}>
            <Input
              placeholder={
                addLabel ?? (kind === "PRETRIP" ? "e.g. Book airport taxi" : "e.g. Sunscreen")
              }
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={pending}
            />
          </Field>
        </div>

        {showDueDate && (
          <div className="w-full @min-[700px]:w-40 shrink-0">
            <Field label="Due date (optional)">
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={pending}
              />
            </Field>
          </div>
        )}

        {showAssignee && members && members.length > 0 && (
          <div className="w-full @min-[700px]:w-44 shrink-0">
            <Field label="Assignee (optional)">
              <Select
                value={assignedToId}
                onValueChange={setAssignedToId}
                disabled={pending}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Anyone" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Anyone</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name ?? "Unknown"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          loading={pending}
          className="shrink-0 self-end @min-[700px]:self-auto"
        >
          <Plus aria-hidden="true" />
          Add item
        </Button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// EditItemDialog
// ---------------------------------------------------------------------------

/**
 * Inner form — mounted fresh each time the dialog opens (via `key` in the
 * outer shell), so state is always in sync with `item` without a useEffect reset.
 */
function EditItemForm({
  item,
  members,
  showDueDate,
  showAssignee,
  onClose,
}: {
  item: ChecklistItemRow;
  members?: ChecklistMember[];
  showDueDate?: boolean;
  showAssignee?: boolean;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [text, setText] = React.useState(item.text);
  const [dueDate, setDueDate] = React.useState(item.dueDate ?? "");
  const [assignedToId, setAssignedToId] = React.useState(
    item.assignedTo?.id ?? "",
  );
  const [error, setError] = React.useState("");
  useDialogDirty({ text, dueDate, assignedToId });

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError("Text is required");
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await updateChecklistItem(item.id, {
          text: text.trim(),
          // Pass the raw value: "" is an explicit clear, the schema maps it to null.
          dueDate,
          assignedToId,
        });
        if (result.success) {
          onClose();
        } else {
          const firstError = Object.values(result.errors)[0]?.[0];
          setError(firstError ?? "Couldn’t save that item. Try again.");
        }
      } catch {
        setError(failureMessage("Couldn’t save that item. Try again."));
      }
    });
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <Field label="Text" required error={error}>
        <Textarea
          autoGrow
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={submitOnEnter}
          disabled={pending}
          autoFocus
        />
      </Field>

      {showDueDate && (
        <Field label="Due date (optional)">
          <Input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            disabled={pending}
          />
        </Field>
      )}

      {showAssignee && members && members.length > 0 && (
        <Field label="Assignee (optional)">
          <Select
            value={assignedToId}
            onValueChange={setAssignedToId}
            disabled={pending}
          >
            <SelectTrigger>
              <SelectValue placeholder="Anyone" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">Anyone</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name ?? "Unknown"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Dialog shell — uses a `key` on the inner form to remount it when opened,
 * ensuring form state is always fresh without needing a useEffect reset.
 */
function EditItemDialog({
  item,
  members,
  showDueDate,
  showAssignee,
  open,
  onOpenChange,
}: {
  item: ChecklistItemRow;
  members?: ChecklistMember[];
  showDueDate?: boolean;
  showAssignee?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent keyboardOnOpen>
        <DialogHeader>
          <DialogTitle>Edit Item</DialogTitle>
        </DialogHeader>
        {/* key forces remount on every open → state always fresh */}
        <EditItemForm
          key={open ? item.id : `${item.id}-closed`}
          item={item}
          members={members}
          showDueDate={showDueDate}
          showAssignee={showAssignee}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// ChecklistItemRow — single row
// ---------------------------------------------------------------------------

function ChecklistRow({
  item,
  isFirst,
  isLast,
  members,
  showDueDate,
  showAssignee,
  today,
  onToggle,
  onNeedToBuy,
  onMove,
  canReorder = true,
  readOnly,
  showPackedBy,
  moveTargets,
}: {
  item: ChecklistItemRow;
  isFirst: boolean;
  isLast: boolean;
  members?: ChecklistMember[];
  showDueDate?: boolean;
  showAssignee?: boolean;
  today: string;
  onToggle: () => void;
  onNeedToBuy: () => void;
  onMove: (direction: "up" | "down") => void;
  canReorder?: boolean;
  readOnly?: boolean;
  showPackedBy?: boolean;
  moveTargets?: ChecklistMoveTarget[];
}) {
  const [pending, startTransition] = useTransition();
  const [editOpen, setEditOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const morePicked = React.useRef(false);
  const { target: moreButton, arm: armMoreReturn } = useReturnFocusAfterPick<HTMLButtonElement>();
  const coarsePhone = useMediaQuery(COARSE_PHONE) === true;
  const { requestDelete, isPending: deleteIsPending, dialog: confirmDialog } = useDeleteWithConfirm({
    action: deleteChecklistItem,
    buildConfirm: () => ({
      title: `Delete “${item.text}”?`,
      description: "This item will be permanently removed from the checklist.",
      confirmLabel: "Delete",
      destructive: true,
    }),
  });

  const status = dueDateStatus(item.dueDate, item.done, today);

  function moveTo(to: PackingOwnerRef) {
    startTransition(async () => {
      try {
        const r = await movePackingItem(item.id, to);
        if (!r.success) toastRefused(r.errors, "Couldn’t move that item.");
      } catch {
        toastRejected("Couldn’t move that item.");
      }
    });
  }

  const targets = moveTargets?.filter((t) => toOwnerId(t.to) !== (item.ownerId ?? null)) ?? [];

  const label = (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="break-words">{item.text}</span>
        {/* Shopping badge (spec 2026-10-02 §G): "To buy" / "Bought" on
            a Packing item that's been flagged to buy. */}
        {item.kind === "PACKING" && item.buy && (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-border px-1.5 text-caption font-extrabold uppercase tracking-wide",
              item.buy === "BOUGHT" ? "bg-teal text-on-accent" : "bg-card text-foreground",
            )}
          >
            <ShoppingBasket className="size-3" aria-hidden="true" />
            {item.buy === "BOUGHT" ? "Bought" : "To buy"}
          </span>
        )}
      </span>
      {showPackedBy && item.done && item.packedBy && (
        <span className="text-meta font-semibold text-muted-foreground">
          packed by {travellerName(item.packedBy)}
        </span>
      )}
      {/* Due date hint (never shown on a done item) */}
      {showDueDate && status && (
        <span
          className={cn(
            "inline-flex items-center gap-1 text-meta font-semibold",
            status.variant === "overdue" && "text-destructive",
            status.variant === "soon" && "text-sun-text",
            status.variant === "normal" && "text-muted-foreground",
          )}
        >
          {status.variant === "overdue" ? (
            <AlertTriangle className="size-3" aria-hidden="true" />
          ) : status.variant === "soon" ? (
            <Clock3 className="size-3" aria-hidden="true" />
          ) : (
            <CalendarClock className="size-3" aria-hidden="true" />
          )}
          {status.label}
        </span>
      )}
    </span>
  );

  return (
    <>
      {confirmDialog}
      <EditItemDialog
        item={item}
        members={members}
        showDueDate={showDueDate}
        showAssignee={showAssignee}
        open={editOpen}
        onOpenChange={setEditOpen}
      />

      <AnimatedItem
        as="li"
        className={cn(
          "group relative flex flex-wrap items-center gap-x-2 border-t border-border-soft first:border-t-0",
          (pending || deleteIsPending) && "opacity-60",
        )}
      >
        {readOnly ? (
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-1 text-body font-semibold leading-snug">
            <span
              aria-hidden="true"
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-sm border-2 border-input",
                item.done ? "bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {item.done && <Check className="size-4" strokeWidth={3.5} />}
            </span>
            <span className="sr-only">{item.done ? "Packed" : "Not packed"}</span>
            <span className={cn(item.done && "text-muted-foreground line-through")}>{label}</span>
          </div>
        ) : (
          // Checkbox primitive: native input, named by the item text; the
          // whole ≥44px label row toggles.
          <Checkbox
            checked={item.done}
            onChange={onToggle}
            disabled={pending}
            className="min-w-0 flex-1 py-1 text-body font-semibold leading-snug"
            label={label}
          />
        )}

        {/* Assignee avatar (kit: 24px) */}
        {showAssignee && item.assignedTo && (
          <TravellerAvatar traveller={item.assignedTo} size={24} className="shrink-0" />
        )}

        {/* Actions (ours; not in the kit). Mouse: overlaid on the row's right
            edge on hover/focus, so the label keeps the full width. Touch (no
            hover): always visible; on phones they end the row's first line. */}
        {!readOnly && (
          <div
            className={cn(
              "flex shrink-0 items-center gap-1 pointer-coarse:max-sm:gap-2",
              "pointer-fine:absolute pointer-fine:inset-y-0 pointer-fine:right-0 pointer-fine:bg-card pointer-fine:pl-2",
              "pointer-fine:opacity-0 pointer-fine:transition-opacity pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100",
              "pointer-coarse:max-sm:self-start",
            )}
          >
            {item.kind === "PACKING" && !item.buy && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={ROW_ICON_BUTTON}
                onClick={onNeedToBuy}
                disabled={pending}
                aria-label="Need to buy"
                title="Need to buy"
              >
                <ShoppingBasket className="size-4" aria-hidden="true" />
              </Button>
            )}
            {!coarsePhone && canReorder && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={ROW_ICON_BUTTON}
                  onClick={() => onMove("up")}
                  disabled={pending || isFirst}
                  aria-label="Move up"
                >
                  <ChevronUp className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={ROW_ICON_BUTTON}
                  onClick={() => onMove("down")}
                  disabled={pending || isLast}
                  aria-label="Move down"
                >
                  <ChevronDown className="size-4" aria-hidden="true" />
                </Button>
              </>
            )}
            {targets.length > 0 && (
              <ResponsiveMenu>
                <ResponsiveMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={ROW_ICON_BUTTON}
                    disabled={pending}
                    loading={pending}
                    aria-label={`Move ${item.text}`}
                    title="Move to another list"
                  >
                    <ArrowRightLeft className="size-4" aria-hidden="true" />
                  </Button>
                </ResponsiveMenuTrigger>
                <ResponsiveMenuContent align="end" title="Move to list">
                  {targets.map((t) => (
                    <ResponsiveMenuItem key={t.to} onSelect={() => moveTo(t.to)}>
                      {t.label}
                    </ResponsiveMenuItem>
                  ))}
                </ResponsiveMenuContent>
              </ResponsiveMenu>
            )}
            {coarsePhone ? (
              <>
                <Button
                  ref={moreButton}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={ROW_ICON_BUTTON}
                  onClick={() => {
                    morePicked.current = false;
                    setMoreOpen(true);
                  }}
                  aria-label="More"
                >
                  <Ellipsis className="size-4" aria-hidden="true" />
                </Button>
                <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
                  <DragSheetContent
                    hideCloseIcon
                    onDismiss={() => setMoreOpen(false)}
                    onCloseAutoFocus={(e) => {
                      e.preventDefault();
                      if (!morePicked.current) moreButton.current?.focus();
                    }}
                  >
                    <SheetTitle className="font-display text-section leading-tight">{item.text}</SheetTitle>
                    <div className="flex flex-col divide-y-2 divide-muted overflow-hidden rounded-md border-2 border-border bg-card">
                      {[
                        ...(canReorder
                          ? [
                              { label: "Move up", icon: ChevronUp, disabled: pending || isFirst, run: () => onMove("up") },
                              { label: "Move down", icon: ChevronDown, disabled: pending || isLast, run: () => onMove("down") },
                            ]
                          : []),
                        { label: "Edit", icon: Pencil, disabled: pending, run: () => setEditOpen(true) },
                        { label: "Delete", icon: Trash2, disabled: pending, run: () => requestDelete(item.id), destructive: true },
                      ].map(({ label: rowLabel, icon: Icon, disabled, run, destructive }) => (
                        <button
                          key={rowLabel}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            morePicked.current = true;
                            setMoreOpen(false);
                            armMoreReturn();
                            run();
                          }}
                          className={cn(
                            "flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-body font-bold disabled:opacity-45",
                            destructive && "text-coral-text",
                          )}
                        >
                          <Icon className="size-4" aria-hidden="true" />
                          {rowLabel}
                        </button>
                      ))}
                    </div>
                  </DragSheetContent>
                </Sheet>
              </>
            ) : (
              <RowActions
                className="pointer-coarse:max-sm:gap-2 [&_button]:pointer-coarse:max-sm:size-11"
                onEdit={() => setEditOpen(true)}
                onDelete={() => requestDelete(item.id)}
                editLabel="Edit Item"
                deleteLabel="Delete Item"
                disabled={pending || undefined}
                loading={deleteIsPending}
              />
            )}
          </div>
        )}
      </AnimatedItem>
    </>
  );
}

const COARSE_PHONE = "(pointer: coarse) and (max-width: 639px)";

/** 32px ghost icon button with a 44px touch hit area — same shape as RowActions. */
const ROW_ICON_BUTTON =
  "relative pointer-coarse:max-sm:size-11";

// ---------------------------------------------------------------------------
// Progress — kit "N of M done" + teal ProgressBar
// ---------------------------------------------------------------------------

function ChecklistProgress({ done, total }: { done: number; total: number }) {
  const label = `${done} of ${total} done`;
  return (
    <div className="flex flex-col gap-2">
      <p className="self-end text-meta font-semibold text-muted-foreground">{label}</p>
      <ProgressBar value={total === 0 ? 0 : (done / total) * 100} label={label} fill="bg-teal" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Checklist — main component
// ---------------------------------------------------------------------------

export function Checklist({
  tripId,
  kind,
  items,
  members,
  showDueDate = true,
  showAssignee = true,
  addOwner,
  addLabel,
  readOnly,
  showPackedBy,
  moveTargets,
  emptyState,
}: ChecklistProps) {
  // Resolved once here (not per-row) and threaded down to ChecklistRow —
  // SSR-safe via useSyncExternalStore, see subscribeToday/getTodaySnapshot above.
  const today = React.useSyncExternalStore(
    subscribeToday,
    getTodaySnapshot,
    getTodayServerSnapshot,
  );

  // Spec 2026-10-06 §W: a tick shows at once (and moves the progress bar);
  // it reverts to the server's answer when the action settles.
  const [shown, applyOptimistic] = React.useOptimistic(items, (state, u: OptimisticChange) => {
    if (u.kind === "done") return state.map((i) => (i.id === u.id ? { ...i, done: u.done } : i));
    if (u.kind === "buy") return state.map((i) => (i.id === u.id ? { ...i, buy: "NEEDED" } : i));
    const from = state.findIndex((i) => i.id === u.id);
    const to = u.direction === "up" ? from - 1 : from + 1;
    if (from === -1 || to < 0 || to >= state.length) return state;
    const next = [...state];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
  });
  const [assigneeFilter, setAssigneeFilter] = React.useState<AssigneeFilter>("all");
  const showFilter =
    kind === "PRETRIP" && showAssignee && (members?.length ?? 0) >= 2 && items.some((i) => i.assignedTo);
  const activeFilter = showFilter ? assigneeFilter : "all";
  const filtered =
    activeFilter === "all"
      ? shown
      : shown.filter((i) => (activeFilter === "anyone" ? !i.assignedTo : i.assignedTo?.id === activeFilter));
  const doneCount = filtered.filter((i) => i.done).length;
  const filterMember = members?.find((m) => m.id === activeFilter);

  function toggleItem(item: ChecklistItemRow) {
    React.startTransition(async () => {
      applyOptimistic({ kind: "done", id: item.id, done: !item.done });
      try {
        const r = await toggleChecklistItem(item.id, !item.done);
        if (!r.success) toastRefused(r.errors, "Couldn’t update that item.");
      } catch {
        toastRejected("Couldn’t update that item.");
      }
    });
  }

  function needToBuy(item: ChecklistItemRow) {
    React.startTransition(async () => {
      applyOptimistic({ kind: "buy", id: item.id });
      try {
        const r = await setBuyState(item.id, "NEEDED");
        if (!r.success) toastRefused(r.errors, "Couldn’t update that item.");
      } catch {
        toastRejected("Couldn’t update that item.");
      }
    });
  }

  function moveItem(item: ChecklistItemRow, direction: "up" | "down") {
    React.startTransition(async () => {
      applyOptimistic({ kind: "move", id: item.id, direction });
      try {
        const r = await reorderChecklistItem(item.id, direction);
        if (!r.success) toastRefused(r.errors, "Couldn’t move that item.");
      } catch {
        toastRejected("Couldn’t move that item.");
      }
    });
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {emptyState === undefined ? (
          <EmptyState
            icon={Check}
            tone="teal"
            className="border-0 px-0 py-4"
            title={kind === "PRETRIP" ? "No pre-trip tasks yet" : "No packing items yet"}
            description={
              kind === "PRETRIP"
                ? "Add tasks like booking confirmations, paperwork, and anything to sort before you leave."
                : "Add what you need to pack, or apply a saved template to get started quickly."
            }
          />
        ) : (
          emptyState
        )}
        <AddItemForm
          tripId={tripId}
          kind={kind}
          members={members}
          showDueDate={showDueDate}
          showAssignee={showAssignee}
          owner={addOwner}
          addLabel={addLabel}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {showFilter && (
        <div role="group" aria-label="Filter by who it's assigned to" className="flex flex-wrap gap-2">
          {[
            { value: "all", label: "All" },
            ...(members ?? []).map((m) => ({ value: m.id, label: travellerName(m) })),
            { value: "anyone", label: "Anyone" },
          ].map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={activeFilter === value}
              onClick={() => setAssigneeFilter(value)}
              className={cn(
                "inline-flex min-h-8 items-center rounded-full border-2 border-border px-3 text-meta font-extrabold transition-colors duration-fast pointer-coarse:min-h-11",
                activeFilter === value ? "bg-teal text-on-accent" : "bg-card text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="text-body font-semibold text-muted-foreground">
          {filterMember ? `Nothing assigned to ${travellerName(filterMember)}` : "Nothing for Anyone"}
        </p>
      ) : (
        <>
          {/* Progress */}
          <ChecklistProgress done={doneCount} total={filtered.length} />

          {/* Items — one kit Card (the kit groups items into several cards;
              we have no groups, see the phase-3 gaps log). */}
          <Card data-slot="checklist-card" className="p-3.5 sm:p-gutter">
          <AnimatedList as="ul" className="flex flex-col">
            {filtered.map((item, idx) => (
              <ChecklistRow
                key={item.id}
                item={item}
                isFirst={idx === 0}
                isLast={idx === filtered.length - 1}
                canReorder={activeFilter === "all"}
                onToggle={() => toggleItem(item)}
                onNeedToBuy={() => needToBuy(item)}
                onMove={(direction) => moveItem(item, direction)}
                members={members}
                showDueDate={showDueDate}
                showAssignee={showAssignee}
                today={today}
                readOnly={readOnly}
                showPackedBy={showPackedBy}
                moveTargets={moveTargets}
              />
            ))}
          </AnimatedList>
          </Card>
        </>
      )}

      {/* Add form */}
      <AddItemForm
        key={filterMember?.id ?? ""}
        defaultAssigneeId={filterMember?.id}
        tripId={tripId}
        kind={kind}
        members={members}
        showDueDate={showDueDate}
        showAssignee={showAssignee}
        owner={addOwner}
        addLabel={addLabel}
      />
    </div>
  );
}

