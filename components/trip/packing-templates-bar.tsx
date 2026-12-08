"use client";

import { toastRejected } from "@/components/ui/action-failure";
import { failureMessage } from "@/components/ui/failure-message";
import * as React from "react";
import { useTransition } from "react";
import { BookmarkPlus, FolderOpen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  useDialogDirty,
} from "@/components/ui/dialog";
import {
  ResponsiveMenu,
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuLabel,
  ResponsiveMenuSeparator,
  ResponsiveMenuTrigger,
} from "@/components/ui/responsive-menu";
import {
  saveAsTemplate,
  applyTemplate,
  deleteTemplate,
} from "@/server/actions/checklists";
import type { TemplateListItem } from "@/server/actions/checklists";

// ---------------------------------------------------------------------------
// Save-as-template dialog
// ---------------------------------------------------------------------------

/**
 * Inner form for saving a template — mounted fresh on each open via `key`.
 */
function SaveTemplateForm({
  tripId,
  onClose,
}: {
  tripId: string;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState("");
  useDialogDirty(name);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await saveAsTemplate(tripId, name.trim());
        if (result.success) {
          onClose();
        } else {
          const firstError = Object.values(result.errors)[0]?.[0];
          setError(firstError ?? "Couldn’t save that template. Try again.");
        }
      } catch {
        setError(failureMessage("Couldn’t save that template. Try again."));
      }
    });
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <p className="text-body text-muted-foreground">
        Saves your packing items and the Shared ones as a reusable template you
        can apply to future trips.
      </p>
      <Field label="Template name" required error={error}>
        <Input
          placeholder="e.g. Weekend city break"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={pending}
          autoFocus
          maxLength={80}
        />
      </Field>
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
          Save template
        </Button>
      </DialogFooter>
    </form>
  );
}

function SaveTemplateDialog({
  tripId,
  open,
  onOpenChange,
}: {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save as Template</DialogTitle>
        </DialogHeader>
        {/* key forces remount when opened → always fresh state */}
        <SaveTemplateForm
          key={open ? "open" : "closed"}
          tripId={tripId}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Delete confirmation dialog
// ---------------------------------------------------------------------------

function DeleteTemplateDialog({
  template,
  open,
  onOpenChange,
}: {
  template: TemplateListItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();

  function handleDelete() {
    if (!template) return;
    startTransition(async () => {
      try {
        await deleteTemplate(template.id);
        onOpenChange(false);
      } catch {
        toastRejected("Couldn’t delete that template.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Template</DialogTitle>
        </DialogHeader>
        <p className="text-body text-muted-foreground">
          Are you sure you want to delete{" "}
          <strong className="text-foreground">{template?.name}</strong>? This
          cannot be undone.
        </p>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDelete} loading={pending}>
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// PackingTemplatesBar
// ---------------------------------------------------------------------------

export interface PackingTemplatesBarProps {
  tripId: string;
  templates: TemplateListItem[];
}

export function PackingTemplatesBar({
  tripId,
  templates,
}: PackingTemplatesBarProps) {
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<TemplateListItem | null>(
    null,
  );
  const [applyPending, startApplyTransition] = useTransition();

  function handleApply(templateId: string) {
    startApplyTransition(async () => {
      await applyTemplate(tripId, templateId);
    });
  }

  return (
    <>
      <SaveTemplateDialog
        tripId={tripId}
        open={saveOpen}
        onOpenChange={setSaveOpen}
      />
      <DeleteTemplateDialog
        template={deleteTarget}
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      />

      <div
        className={cn(
          cardVariants({ dashed: true }),
          "flex flex-wrap items-center gap-2 p-3.5 sm:p-gutter",
        )}
      >
        <span className="text-label mr-1 w-full text-muted-foreground sm:w-auto">
          Templates
        </span>

        {/* Apply template dropdown */}
        {templates.length > 0 && (
          <ResponsiveMenu>
            <ResponsiveMenuTrigger asChild>
              <Button
                variant="secondary"
                loading={applyPending}
                disabled={applyPending}
              >
                <FolderOpen className="size-4" aria-hidden="true" />
                Apply Template
              </Button>
            </ResponsiveMenuTrigger>
            <ResponsiveMenuContent align="start" className="min-w-56" title="Packing templates">
              <ResponsiveMenuLabel>Your templates</ResponsiveMenuLabel>
              <ResponsiveMenuSeparator />
              {templates.map((t) => (
                <div key={t.id} className="flex items-center gap-1 pr-1">
                  <ResponsiveMenuItem
                    className="flex-1"
                    onSelect={() => handleApply(t.id)}
                  >
                    <span className="flex-1 truncate">{t.name}</span>
                    <span className="ml-2 shrink-0 text-meta text-muted-foreground">
                      {t.itemCount} item{t.itemCount !== 1 ? "s" : ""}
                    </span>
                  </ResponsiveMenuItem>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(t)}
                    aria-label={`Delete Template ${t.name}`}
                    className="relative grid size-8 max-md:size-11 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5 pointer-coarse:after:content-['']"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </ResponsiveMenuContent>
          </ResponsiveMenu>
        )}

        {/* Save current as template */}
        <Button
          variant="secondary"
          onClick={() => setSaveOpen(true)}
        >
          <BookmarkPlus className="size-4" aria-hidden="true" />
          Save as template
        </Button>

        {templates.length === 0 && (
          <span className="text-meta font-semibold text-muted-foreground">
            No templates yet. Save your packing list to reuse it on future trips.
          </span>
        )}
      </div>
    </>
  );
}
