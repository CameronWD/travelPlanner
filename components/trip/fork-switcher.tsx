"use client";

import type { Route } from "next";
import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { GitBranch, Plus, Pencil, Trash2, BarChart2, Check, ChevronDown, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createFork, renameFork, discardFork } from "@/server/actions/forks";
import { MAX_FORKS } from "@/lib/fork-plan";
import type { TripPhase } from "@/lib/trip-phase";
import { useTripHref } from "@/components/trip/use-trip-href";
import { firstErrorMessage } from "@/components/ui/action-failure";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ForkItem {
  id: string;
  name: string;
}

export interface ForkSwitcherProps {
  tripId: string;
  forks: ForkItem[];
  /** Current trip phase — controls whether fork management controls are shown. */
  phase: TripPhase;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** The phases where forking is allowed. */
function canFork(phase: TripPhase): boolean {
  return phase !== "travelling" && phase !== "past";
}

// ---------------------------------------------------------------------------
// Rename dialog
// ---------------------------------------------------------------------------

interface RenameDialogProps {
  forkId: string;
  currentName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenamed: () => void;
}

function RenameDialogForm({
  forkId,
  currentName,
  onClose,
  onRenamed,
}: {
  forkId: string;
  currentName: string;
  onClose: () => void;
  onRenamed: () => void;
}) {
  const [name, setName] = React.useState(currentName);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await renameFork(forkId, name);
      if (result.success) {
        onRenamed();
        onClose();
      } else {
        setError(firstErrorMessage(result, "Couldn’t rename that plan."));
      }
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="py-4">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="What-if plan name"
          aria-label="What-if plan name"
          disabled={isPending}
        />
        {error && (
          <p className="mt-2 text-body text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline" type="button">
            Cancel
          </Button>
        </DialogClose>
        <Button variant="primary" type="submit" disabled={isPending || !name.trim()} loading={isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

function RenameDialog({ forkId, currentName, open, onOpenChange, onRenamed }: RenameDialogProps) {
  // Use a key to remount the form on each open/forkId change — avoids setState-in-effect.
  const formKey = open ? `${forkId}-${String(open)}` : "closed";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename what-if plan</DialogTitle>
        </DialogHeader>
        <RenameDialogForm
          key={formKey}
          forkId={forkId}
          currentName={currentName}
          onClose={() => onOpenChange(false)}
          onRenamed={onRenamed}
        />
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Create / Duplicate variant dialog
// ---------------------------------------------------------------------------

function CreateVariantForm({
  tripId, defaultName, sourceForkId, onClose, onCreated,
}: {
  tripId: string; defaultName: string; sourceForkId?: string;
  onClose: () => void; onCreated: (forkId: string) => void;
}) {
  const [name, setName] = React.useState(defaultName);
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createFork(tripId, name.trim() || undefined, sourceForkId);
      if (result.success) { onCreated(result.forkId); onClose(); }
      else setError(firstErrorMessage(result, "Couldn’t create that plan."));
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="py-4">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="What-if plan name"
          aria-label="What-if plan name"
          disabled={isPending}
        />
        {error && <p className="mt-2 text-body text-destructive" role="alert">{error}</p>}
      </div>
      <DialogFooter>
        <DialogClose asChild><Button variant="outline" type="button">Cancel</Button></DialogClose>
        <Button variant="primary" type="submit" disabled={isPending} loading={isPending}>Create</Button>
      </DialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Discard confirm dialog
// ---------------------------------------------------------------------------

interface DiscardDialogProps {
  forkName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
}

function DiscardDialog({ forkName, open, onOpenChange, onConfirm, isPending }: DiscardDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Discard &ldquo;{forkName}&rdquo;?</DialogTitle>
        </DialogHeader>
        <p className="text-body text-muted-foreground py-2">
          This will permanently delete this what-if plan and all its plan data. This cannot be undone.
        </p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" type="button" disabled={isPending}>
              Cancel
            </Button>
          </DialogClose>
          <Button variant="destructive" onClick={onConfirm} loading={isPending}>
            Discard what-if plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

/**
 * Fork switcher — lives in the trip layout header.
 *
 * Shows the active plan name with a dropdown to:
 * - Switch between the real plan and fork variants
 * - Create a new variant (up to MAX_FORKS cap)
 * - Rename or discard an existing fork
 * - Navigate to the Compare page
 *
 * Hidden entirely when the trip phase is travelling or past (forking not allowed).
 */
export function ForkSwitcher({ tripId, forks, phase }: ForkSwitcherProps) {
  const router = useAppRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tripHref = useTripHref(tripId);

  // Derive the active fork from the current ?plan= search param
  const activeForkId = searchParams.get("plan") ?? null;

  const [discardPending, startDiscardTransition] = React.useTransition();

  const [renameTarget, setRenameTarget] = React.useState<ForkItem | null>(null);
  const [discardTarget, setDiscardTarget] = React.useState<ForkItem | null>(null);
  // { mode: "new" } → blank create; { mode: "duplicate", source } → duplicate an existing fork.
  const [createTarget, setCreateTarget] = React.useState<
    { mode: "new" } | { mode: "duplicate"; source: ForkItem } | null
  >(null);

  // Hidden for past/travelling trips — no forking allowed
  if (!canFork(phase)) return null;

  const atCap = forks.length >= MAX_FORKS;
  const activeFork = forks.find((f) => f.id === activeForkId) ?? null;
  const activeLabel = activeFork ? activeFork.name : "Real plan";

  /** Navigate to a plan by setting or clearing the ?plan= search param. */
  function navigateToPlan(forkId: string | null) {
    if (forkId) {
      router.push(tripHref(`/plan?plan=${forkId}`));
      return;
    }
    // Real plan — clear the param on the current page.
    const params = new URLSearchParams(searchParams.toString());
    params.delete("plan");
    const qs = params.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}` as Route);
  }

  function handleDiscard() {
    if (!discardTarget) return;
    const targetId = discardTarget.id;
    startDiscardTransition(async () => {
      const result = await discardFork(targetId);
      if (result.success) {
        // If discarding the active fork, navigate back to real plan
        if (activeForkId === targetId) {
          navigateToPlan(null);
        }
        setDiscardTarget(null);
      }
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 font-semibold"
            aria-label={`Active plan: ${activeLabel}. Open plan switcher`}
          >
            <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-32 truncate" title={activeLabel}>{activeLabel}</span>
            <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-2rem)]">
          {/* Real plan option */}
          <DropdownMenuItem
            onSelect={() => navigateToPlan(null)}
            aria-current={activeForkId === null ? "true" : undefined}
          >
            {activeForkId === null && (
              <Check className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span className={activeForkId === null ? "pl-0 font-semibold" : "pl-6"}>
              Real plan
            </span>
          </DropdownMenuItem>

          {/* Fork entries */}
          {forks.map((fork) => (
            <DropdownMenuItem
              key={fork.id}
              onSelect={() => navigateToPlan(fork.id)}
              aria-current={activeForkId === fork.id ? "true" : undefined}
            >
              {activeForkId === fork.id && (
                <Check className="size-4 shrink-0" aria-hidden="true" />
              )}
              <span className={activeForkId === fork.id ? "font-semibold min-w-0 flex-1 break-words" : "min-w-0 flex-1 break-words pl-6"}>
                {fork.name}
              </span>
              {/* Rename + duplicate + discard actions for this fork */}
              <span
                className="ml-auto flex items-center gap-0.5"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="tap-target "
                  aria-label={`Rename ${fork.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenameTarget(fork);
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="tap-target "
                  aria-label={`Duplicate ${fork.name}`}
                  disabled={atCap}
                  onClick={(e) => { e.stopPropagation(); setCreateTarget({ mode: "duplicate", source: fork }); }}
                >
                  <Copy className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="tap-target text-destructive hover:bg-destructive/10"
                  aria-label={`Discard ${fork.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDiscardTarget(fork);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </span>
            </DropdownMenuItem>
          ))}

          <DropdownMenuSeparator />

          {/* New variant */}
          <DropdownMenuItem
            disabled={atCap}
            onSelect={atCap ? undefined : () => setCreateTarget({ mode: "new" })}
          >
            <Plus className="size-4 shrink-0" aria-hidden="true" />
            {atCap ? (
              <span className="text-muted-foreground">Discard a what-if plan first</span>
            ) : (
              <span>New what-if plan</span>
            )}
          </DropdownMenuItem>

          {/* Compare link */}
          <DropdownMenuItem
            onSelect={() => router.push(tripHref("/compare"))}
          >
            <BarChart2 className="size-4 shrink-0" aria-hidden="true" />
            Compare plans
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Rename dialog — rendered outside the dropdown */}
      {renameTarget && (
        <RenameDialog
          forkId={renameTarget.id}
          currentName={renameTarget.name}
          open={renameTarget !== null}
          onOpenChange={(open) => {
            if (!open) setRenameTarget(null);
          }}
          onRenamed={() => setRenameTarget(null)}
        />
      )}

      {/* Discard confirm dialog */}
      {discardTarget && (
        <DiscardDialog
          forkName={discardTarget.name}
          open={discardTarget !== null}
          onOpenChange={(open) => {
            if (!open) setDiscardTarget(null);
          }}
          onConfirm={handleDiscard}
          isPending={discardPending}
        />
      )}

      {/* Create / Duplicate variant dialog */}
      {createTarget && (
        <Dialog open onOpenChange={(open) => { if (!open) setCreateTarget(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{createTarget.mode === "duplicate" ? "Duplicate what-if plan" : "New what-if plan"}</DialogTitle>
            </DialogHeader>
            <CreateVariantForm
              tripId={tripId}
              defaultName={createTarget.mode === "duplicate" ? `Copy of ${createTarget.source.name}` : `What-if plan ${forks.length + 1}`}
              sourceForkId={createTarget.mode === "duplicate" ? createTarget.source.id : undefined}
              onClose={() => setCreateTarget(null)}
              onCreated={(forkId) => navigateToPlan(forkId)}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
